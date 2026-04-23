import { LLM_TIMEOUT } from "~lib/constants"
import type { AppConfig } from "~types/config"

export interface RoutingResult {
  title: string
  folderName: string
  folderToken: string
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

  async route(markdown: string, pageUrl: string): Promise<RoutingResult> {
    const folders = this.config.feishu.targetFolders

    // Layer 1: URL 精准规则
    const urlMatch = this.URL_RULES.find((rule) => rule.pattern.test(pageUrl))
    const urlMatchedFolder = urlMatch
      ? folders.find((f) => f.name === urlMatch.folderName)
      : null

    // Layer 2: LLM 意图判定（并行处理命名和分类）
    const [title, folderName] = await Promise.all([
      this.generateTitle(markdown),
      urlMatchedFolder
        ? Promise.resolve(urlMatchedFolder.name)
        : this.classifyFolder(
            markdown,
            folders.map((f) => f.name)
          )
    ])

    // Layer 3: 兜底
    const targetFolder = folders.find((f) => f.name === folderName) ?? {
      name: "Inbox",
      folderToken: this.config.feishu.defaultInboxToken
    }

    return {
      title: this.sanitizeTitle(title),
      folderName: targetFolder.name,
      folderToken: targetFolder.folderToken
    }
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

  private async classifyFolder(
    markdown: string,
    folderNames: string[]
  ): Promise<string> {
    const preview = this.truncateTokens(markdown, 1000)
    const folderList = folderNames.join("、")
    const response = await this.callLLM([
      {
        role: "system",
        content: `你是一个文档路由助手。请阅读以下网页摘要，并从给定的候选文件夹清单中，选出最符合逻辑的一个文件夹名称。\n候选文件夹清单：[${folderList}]\n除了文件夹名称外，绝对不要输出任何其他字符。如果无法确定，请严格输出 "Inbox"。`
      },
      { role: "user", content: preview }
    ])
    return response.trim()
  }

  private async callLLM(
    messages: Array<{ role: string; content: string }>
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
        body: JSON.stringify({ model, messages, temperature, max_tokens: 100 }),
        signal: controller.signal
      })

      if (!res.ok) throw new Error(`LLM_API_ERROR: ${res.status}`)

      const data = await res.json()
      return data.choices?.[0]?.message?.content ?? ""
    } finally {
      clearTimeout(timeout)
    }
  }

  private truncateTokens(text: string, maxTokens: number): string {
    const maxChars = Math.floor(maxTokens * 1.5)
    return text.length > maxChars ? text.slice(0, maxChars) + "..." : text
  }

  private sanitizeTitle(title: string): string {
    return title
      .replace(/[\\/:*?"<>|]/g, "")
      .trim()
      .slice(0, 20)
  }
}
