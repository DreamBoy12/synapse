import { LLM_TIMEOUT } from "~lib/constants"
import type { AppConfig } from "~types/config"
import type { ContentInsight } from "~types/content-insight"

export interface RoutingResult {
  title: string
  folderName: string
  folderToken: string
}

export interface RoutingWithInsightResult extends RoutingResult {
  insight: ContentInsight
}

export class LLMRouter {
  private config: AppConfig

  private readonly URL_RULES: Array<{ pattern: RegExp; folderName: string }> = [
    { pattern: /github\.com/, folderName: "GitHub" },
    { pattern: /arxiv\.org/, folderName: "论文" },
    { pattern: /stackoverflow\.com/, folderName: "技术问答" }
  ]

  constructor(config: AppConfig) {
    this.config = config
  }

  async route(
    markdown: string,
    pageUrl: string,
    pageTitle = ""
  ): Promise<RoutingResult> {
    const folders = this.config.feishu.targetFolders
    const routeInput = this.buildRouteInput(markdown, pageUrl, pageTitle)

    // Layer 1: URL 精准规则
    const urlMatch = this.URL_RULES.find((rule) => rule.pattern.test(pageUrl))
    const urlMatchedFolder = urlMatch
      ? folders.find((f) => f.name === urlMatch.folderName)
      : null

    // Layer 2: LLM 意图判定（并行处理命名和分类）
    const [title, folderName] = await Promise.all([
      this.generateTitle(routeInput).catch(() => pageTitle || "未命名文档"),
      urlMatchedFolder
        ? Promise.resolve(urlMatchedFolder.name)
        : this.classifyFolder(
            routeInput,
            folders.map((f) => f.name)
          ).catch(() => "Inbox")
    ])

    // Layer 3: 兜底
    const targetFolder = this.resolveTargetFolder(folderName, folders) ??
      this.matchFolderByContent(routeInput, folders) ?? {
        name: "Inbox",
        folderToken: this.config.feishu.defaultInboxToken
      }

    return {
      title: this.sanitizeTitle(title, pageTitle),
      folderName: targetFolder.name,
      folderToken: targetFolder.folderToken
    }
  }

  async routeAndAnalyze(
    markdown: string,
    pageUrl: string,
    pageTitle = ""
  ): Promise<RoutingWithInsightResult> {
    const folders = this.config.feishu.targetFolders
    const routeInput = this.buildRouteInput(markdown, pageUrl, pageTitle)

    const urlMatch = this.URL_RULES.find((rule) => rule.pattern.test(pageUrl))
    const urlMatchedFolder = urlMatch
      ? folders.find((f) => f.name === urlMatch.folderName)
      : null

    const [insight, folderName] = await Promise.all([
      this.generateInsight(routeInput, pageTitle).catch(() =>
        this.buildFallbackInsight(markdown, pageTitle)
      ),
      urlMatchedFolder
        ? Promise.resolve(urlMatchedFolder.name)
        : this.classifyFolder(
            routeInput,
            folders.map((f) => f.name)
          ).catch(() => "Inbox")
    ])

    const targetFolder = this.resolveTargetFolder(folderName, folders) ??
      this.matchFolderByContent(routeInput, folders) ?? {
        name: "Inbox",
        folderToken: this.config.feishu.defaultInboxToken
      }

    const title = this.sanitizeTitle(insight.title, pageTitle)

    return {
      title,
      folderName: targetFolder.name,
      folderToken: targetFolder.folderToken,
      insight: {
        ...insight,
        title
      }
    }
  }

  async analyze(
    markdown: string,
    pageUrl: string,
    pageTitle = ""
  ): Promise<ContentInsight> {
    const routeInput = this.buildRouteInput(markdown, pageUrl, pageTitle)
    return this.generateInsight(routeInput, pageTitle).catch(() =>
      this.buildFallbackInsight(markdown, pageTitle)
    )
  }

  private async generateTitle(markdown: string): Promise<string> {
    const preview = this.truncateTokens(markdown, 800)
    const response = await this.callLLM([
      {
        role: "system",
        content:
          "你是一个文档命名助手。请为以下内容生成一个简洁的中文标题，长度严格控制在20个字以内，不要输出任何标点符号以外的额外内容，不要用引号包裹。"
      },
      { role: "user", content: preview }
    ])
    return response
  }

  private async generateInsight(
    content: string,
    pageTitle: string
  ): Promise<ContentInsight> {
    const preview = this.truncateTokens(content, 2400)
    const response = await this.callLLM(
      [
        {
          role: "system",
          content: this.buildInsightSystemPrompt()
        },
        {
          role: "user",
          content: this.buildInsightUserPrompt(preview, pageTitle)
        }
      ],
      650
    )

    return this.normalizeInsight(response, content, pageTitle)
  }

  private async classifyFolder(
    markdown: string,
    folderNames: string[]
  ): Promise<string> {
    if (folderNames.length === 0) return "Inbox"

    const preview = this.truncateTokens(markdown, 1000)
    const folderList = folderNames
      .map((name, index) => `${index + 1}. ${name}`)
      .join("\n")
    const response = await this.callLLM([
      {
        role: "system",
        content: `你是一个文档路由助手。请阅读内容，并从候选文件夹清单中选择最合适的一个。\n候选文件夹清单：\n${folderList}\n只输出候选清单里的一个文件夹名称，不要解释，不要输出编号。如果都不合适，请输出 Inbox。`
      },
      { role: "user", content: preview }
    ])
    return response.trim()
  }

  private async callLLM(
    messages: Array<{ role: string; content: string }>,
    maxTokens = 100
  ): Promise<string> {
    const { apiKey, baseUrl, model, temperature } = this.config.llm
    const endpoint = `${baseUrl}/chat/completions`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), LLM_TIMEOUT)

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens }),
        signal: controller.signal
      })

      if (!res.ok) throw new Error(`LLM_API_ERROR: ${res.status}`)

      const data = await res.json()
      return data.choices?.[0]?.message?.content ?? ""
    } finally {
      clearTimeout(timeout)
    }
  }

  private normalizeInsight(
    response: string,
    markdown: string,
    pageTitle: string
  ): ContentInsight {
    const fallback = this.buildFallbackInsight(markdown, pageTitle)
    const parsed = this.extractJsonObject(response)

    if (!parsed) return fallback

    const summary = this.sanitizeBriefText(
      typeof parsed.summary === "string" ? parsed.summary : fallback.summary,
      120
    )

    const keyPoints = this.normalizeStringArray(parsed.keyPoints ?? parsed.key_points)
      .map((item) => this.sanitizeKeyPoint(item))
      .filter(Boolean)
      .slice(0, 5)

    return {
      title: this.sanitizeTitle(
        typeof parsed.title === "string" ? parsed.title : fallback.title,
        fallback.title
      ),
      summary: summary || fallback.summary,
      keyPoints: keyPoints.length > 0 ? keyPoints : fallback.keyPoints
    }
  }

  private extractJsonObject(response: string): Record<string, unknown> | null {
    const trimmed = response
      .trim()
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim()

    const start = trimmed.indexOf("{")
    const end = trimmed.lastIndexOf("}")
    if (start < 0 || end <= start) return null

    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1))
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }

  private normalizeStringArray(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value
        .map((item) => (typeof item === "string" ? item : ""))
        .filter(Boolean)
    }

    if (typeof value === "string") {
      return value
        .split(/\n|[；;]/)
        .map((item) => item.replace(/^\s*[-*+、\d.)）]+\s*/, ""))
        .filter(Boolean)
    }

    return []
  }

  private buildFallbackInsight(
    markdown: string,
    pageTitle: string
  ): ContentInsight {
    const plainText = this.sanitizeBriefText(
      markdown
        .replace(/```[\s\S]*?```/g, "")
        .replace(/!\[[^\]]*]\([^)]+\)/g, "")
        .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
        .replace(/[#>*_`|~-]/g, " ")
        .replace(/\s+/g, " "),
      280
    )

    const title =
      pageTitle.trim().slice(0, 20) ||
      plainText.slice(0, 20) ||
      "未命名文档"
    const summary = plainText || "已保存原文内容，暂未生成摘要。"
    const keyPoints = this.extractFallbackKeyPoints(summary)

    return {
      title,
      summary,
      keyPoints
    }
  }

  private sanitizeBriefText(text: string, maxLength: number): string {
    return text
      .replace(/\s+/g, " ")
      .replace(/^[\s"'`“”‘’「」『』【】\[\]()（）]+/, "")
      .replace(/[\s"'`“”‘’「」『』【】\[\]()（）]+$/g, "")
      .trim()
      .slice(0, maxLength)
  }

  private extractFallbackKeyPoints(text: string): string[] {
    const points = text
      .split(/[。！？!?]\s*/)
      .map((item) => this.sanitizeKeyPoint(item))
      .filter(Boolean)
      .slice(0, 5)

    return points.length > 0 ? points : [this.sanitizeKeyPoint(text)].filter(Boolean)
  }

  private sanitizeKeyPoint(text: string): string {
    return this.sanitizeBriefText(text, 54)
      .replace(/^[\s🤔🤖🎯•\-]+/, "")
      .replace(/^(用户|回答|重点)\s*[:：]?\s*/, "")
      .replace(/^方法\s*\d*\s*[:：]?\s*/, "")
      .replace(/\s+/g, " ")
      .trim()
  }

  private buildInsightSystemPrompt(): string {
    return [
      "你是一个中文知识库编辑，负责把网页或 AI 对话整理成飞书文档顶部的高亮重点。",
      "目标：生成可扫读、结论型、可执行的重点，而不是复述原文。",
      "",
      "处理原则：",
      "1. 如果内容是问答，只把用户问题当作背景，重点必须来自最终回答。",
      "2. 合并重复信息，保留真正能指导行动的结论、步骤、限制和注意事项。",
      "3. 不复制长句，不保留“用户/回答/🤔/🤖”等角色标签，不输出表情符号。",
      "4. 每条重点用“对象/动作：结论”的短句表达，例如“系统信息：Win+R 输入 msinfo32”。",
      "5. 如果原文有多个方法，按推荐度或操作路径拆成 2 到 4 条；不要把整段方法塞进一条。",
      "",
      "输出要求：",
      "只输出严格 JSON，不要 Markdown，不要代码块，不要解释。",
      "JSON 字段固定为：title、summary、keyPoints。",
      "title：中文标题，16 字以内。",
      "summary：一句话，40 字以内，概括文档解决什么问题。",
      "keyPoints：3 到 5 条中文重点，每条 12 到 28 个中文字符，不能和 summary 重复。",
      "",
      "示例输入：用户问 Windows 如何查看电脑型号，回答给出系统信息、设置、命令行三种方式。",
      '示例输出：{"title":"查看电脑型号方法","summary":"整理 Windows 查看电脑型号的常用入口。","keyPoints":["系统信息：Win+R 输入 msinfo32","设置路径：系统关于查看设备规格","命令行：wmic csproduct get name","优先使用系统信息，型号更完整"]}'
    ].join("\n")
  }

  private buildInsightUserPrompt(content: string, pageTitle: string): string {
    return [
      "请按上述规则整理下面内容。",
      "",
      "<metadata>",
      pageTitle ? `pageTitle: ${pageTitle}` : "pageTitle: 未提供",
      "</metadata>",
      "",
      "<content>",
      content,
      "</content>"
    ].join("\n")
  }

  private truncateTokens(text: string, maxTokens: number): string {
    const maxChars = Math.floor(maxTokens * 1.5)
    return text.length > maxChars ? text.slice(0, maxChars) + "..." : text
  }

  private buildRouteInput(
    markdown: string,
    pageUrl: string,
    pageTitle: string
  ): string {
    return [
      pageTitle ? `标题：${pageTitle}` : "",
      pageUrl ? `URL：${pageUrl}` : "",
      markdown
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  private resolveTargetFolder(
    folderName: string,
    folders: AppConfig["feishu"]["targetFolders"]
  ) {
    const response = this.normalizeFolderName(
      this.extractFolderName(folderName, folders.map((f) => f.name))
    )
    if (!response) return null

    return (
      folders.find((folder) => this.normalizeFolderName(folder.name) === response) ??
      folders.find((folder) =>
        response.includes(this.normalizeFolderName(folder.name))
      ) ??
      null
    )
  }

  private extractFolderName(response: string, folderNames: string[]): string {
    const trimmed = response.trim()

    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      const value = parsed.folderName ?? parsed.folder ?? parsed.name
      if (typeof value === "string") return value
    } catch {
      // LLM is asked for plain text; JSON support is just a defensive fallback.
    }

    return folderNames.find((name) => trimmed.includes(name)) ?? trimmed
  }

  private matchFolderByContent(
    content: string,
    folders: AppConfig["feishu"]["targetFolders"]
  ) {
    const normalizedContent = this.normalizeFolderName(content)
    return (
      folders.find((folder) =>
        normalizedContent.includes(this.normalizeFolderName(folder.name))
      ) ?? null
    )
  }

  private normalizeFolderName(value: string): string {
    return value
      .toLowerCase()
      .replace(/^[\s"'`“”‘’「」『』【】\[\]()（）]+/, "")
      .replace(/[\s"'`“”‘’「」『』【】\[\]()（）:：,，.。]+$/g, "")
      .replace(/\s+/g, "")
  }

  private sanitizeTitle(title: string, fallbackTitle = ""): string {
    const sanitized = title
      .replace(/[\\/:*?"<>|]/g, "")
      .trim()
      .slice(0, 20)
    return sanitized || fallbackTitle.trim().slice(0, 20) || "未命名文档"
  }
}
