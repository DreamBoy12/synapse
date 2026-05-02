import { MAX_RETRY } from "~lib/constants"
import {
  getConfig,
  getFeishuAuth,
  updateSaveHistoryRecord,
  upsertSaveHistoryRecord
} from "~lib/storage"
import type { AppConfig } from "~types/config"
import type { ContentInsight } from "~types/content-insight"
import type {
  ClipOptions,
  ExtractResponse,
  ScraperResult,
  OrchestratorStatus
} from "~types/messages"
import type {
  SaveHistoryConfigSnapshot,
  SaveHistoryRecord
} from "~types/history"

import { FeishuClient } from "./feishu-client"
import { LLMRouter } from "./llm-router"

export type StatusCallback = (status: OrchestratorStatus) => void

export async function runClipWorkflow(
  tabId: number,
  options: ClipOptions,
  onStatus: StatusCallback
): Promise<void> {
  return runClipWorkflowInternal(tabId, options, onStatus)
}

export async function runClipWorkflowFromResult(
  tabId: number,
  options: ClipOptions,
  selectedResult: ScraperResult,
  onStatus: StatusCallback
): Promise<void> {
  return runClipWorkflowInternal(tabId, options, onStatus, selectedResult)
}

async function runClipWorkflowInternal(
  tabId: number,
  options: ClipOptions,
  onStatus: StatusCallback,
  selectedResult?: ScraperResult
): Promise<void> {
  const config = await getConfig()
  const tab = await chrome.tabs.get(tabId).catch(() => undefined)
  const historyId = crypto.randomUUID()
  const startedAt = Date.now()
  const sourceUrl = selectedResult?.url || tab?.url || ""
  const sourceTitle = selectedResult?.title || tab?.title || ""

  await upsertSaveHistoryRecord({
    id: historyId,
    status: "running",
    sourceUrl,
    sourceTitle,
    options,
    config: createHistoryConfigSnapshot(config),
    logs: [
      {
        at: startedAt,
        stage: "start",
        message: `开始保存：${sourceTitle || sourceUrl || "当前页面"}`
      }
    ],
    startedAt,
    updatedAt: startedAt
  })

  const appendHistory = async (
    stage: string,
    message: string,
    patch: Partial<Omit<SaveHistoryRecord, "id" | "logs">> = {}
  ) => {
    await updateSaveHistoryRecord(
      historyId,
      {
        ...patch,
        updatedAt: Date.now()
      },
      { at: Date.now(), stage, message }
    )
  }

  const failWorkflow = async (message: string) => {
    onStatus({ stage: "error", message })
    await appendHistory("error", message, {
      status: "failed",
      errorMessage: message,
      completedAt: Date.now()
    })
  }

  if (!config.feishu.appId.trim() || !config.feishu.appSecret.trim()) {
    await failWorkflow("请先在设置页填写飞书 App ID 和 App Secret")
    return
  }

  const smartSave = options.smartSave !== false
  const manualFolderToken = options.manualFolderToken?.trim()
  if (!smartSave && !manualFolderToken) {
    await failWorkflow("请先选择保存文件夹")
    return
  }

  const feishuAuth = await getFeishuAuth()
  if (!feishuAuth) {
    await failWorkflow("请先在设置页连接飞书账号")
    return
  }

  // ——— 阶段 1：内容提取 ———
  onStatus({ stage: "extracting" })
  await appendHistory(
    "extracting",
    selectedResult ? "使用页面手动选择内容" : "开始提取页面内容"
  )
  let scraperResult: ScraperResult

  if (selectedResult) {
    scraperResult = selectedResult
    await appendHistory("extracted", "页面内容提取完成", {
      sourceUrl: scraperResult.url || sourceUrl,
      sourceTitle: scraperResult.title || sourceTitle
    })
  } else {
    try {
      const response = (await chrome.tabs.sendMessage(tabId, {
        type: "EXTRACT",
        options
      })) as ExtractResponse
      scraperResult = normalizeExtractResponse(response)
      assertScraperResultHasContent(scraperResult)
      await appendHistory("extracted", "页面内容提取完成", {
        sourceUrl: scraperResult.url || sourceUrl,
        sourceTitle: scraperResult.title || sourceTitle
      })
    } catch (err) {
      if (config.scraper.fallbackToImage) {
        await appendHistory(
          "fallback",
          err instanceof Error
            ? `内容提取失败，改用截图兜底：${err.message}`
            : "内容提取失败，改用截图兜底"
        )
        try {
          scraperResult = await captureScreenshot(tabId)
        } catch (fallbackErr) {
          await failWorkflow(
            fallbackErr instanceof Error
              ? `内容提取失败，截图兜底也失败：${fallbackErr.message}`
              : "内容提取失败，截图兜底也失败"
          )
          return
        }
        await appendHistory("extracted", "截图兜底内容已生成", {
          sourceUrl: scraperResult.url || sourceUrl,
          sourceTitle: scraperResult.title || sourceTitle
        })
      } else {
        await failWorkflow("内容提取失败")
        return
      }
    }
  }

  let routingResult: {
    title: string
    folderToken: string
    insight?: ContentInsight
  }

  if (!smartSave) {
    const title = sanitizeManualTitle(
      options.manualTitle || scraperResult.title || sourceTitle
    )
    routingResult = {
      title,
      folderToken: manualFolderToken ?? config.feishu.defaultInboxToken
    }
    await appendHistory("manual_save", "使用手动文件名和手动目录", {
      documentTitle: routingResult.title,
      folderToken: routingResult.folderToken
    })

    if (config.scraper.saveSummary) {
      onStatus({ stage: "routing" })
      await appendHistory("analyzing", "智能保存已关闭，仅生成摘要")
      const router = new LLMRouter(config)
      const insight = await router.analyze(
        scraperResult.markdown,
        scraperResult.url,
        scraperResult.title
      )
      routingResult = {
        ...routingResult,
        insight: {
          ...insight,
          title
        }
      }
      await appendHistory("analyzed", "摘要生成完成", {
        documentTitle: routingResult.title,
        folderToken: routingResult.folderToken
      })
    }
  } else {
    // ——— 阶段 2：AI 路由 ———
    onStatus({ stage: "routing" })
    await appendHistory("routing", "开始生成标题、摘要和目标目录")

    try {
      const router = new LLMRouter(config)
      if (config.scraper.saveSummary) {
        const result = await router.routeAndAnalyze(
          scraperResult.markdown,
          scraperResult.url,
          scraperResult.title
        )
        routingResult = {
          title: result.title,
          folderToken: result.folderToken,
          insight: result.insight
        }
      } else {
        const result = await router.route(
          scraperResult.markdown,
          scraperResult.url,
          scraperResult.title
        )
        routingResult = {
          title: result.title,
          folderToken: result.folderToken
        }
      }
      await appendHistory("routed", "AI 整理与路由完成", {
        documentTitle: routingResult.title,
        folderToken: routingResult.folderToken
      })
    } catch (err) {
      routingResult = {
        title: scraperResult.title.slice(0, 20) || "未命名文档",
        folderToken: config.feishu.defaultInboxToken
      }
      await appendHistory(
        "routing_fallback",
        err instanceof Error
          ? `AI 整理失败，已使用默认收件箱兜底：${err.message}`
          : "AI 整理失败，已使用默认收件箱兜底",
        {
          documentTitle: routingResult.title,
          folderToken: routingResult.folderToken
        }
      )
    }
  }

  // ——— 阶段 3：飞书写入 ———
  onStatus({ stage: "saving" })
  await appendHistory("saving", "开始创建飞书文档并写入内容")

  try {
    const feishu = new FeishuClient(config.feishu)
    const docUrl = await withRetry(
      () =>
        feishu.createDocument(
          routingResult.folderToken,
          routingResult.title,
          scraperResult.markdown,
          {
            insight: routingResult.insight,
            attachments: scraperResult.attachments,
            source: {
              url: scraperResult.url || sourceUrl,
              title: scraperResult.title || sourceTitle
            }
          }
        ),
      MAX_RETRY
    )
    onStatus({ stage: "done", url: docUrl })
    await appendHistory("done", "飞书文档保存成功", {
      status: "success",
      documentUrl: docUrl,
      documentTitle: routingResult.title,
      folderToken: routingResult.folderToken,
      completedAt: Date.now()
    })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "飞书写入失败，请稍后重试"
    onStatus({
      stage: "error",
      message
    })
    await appendHistory("error", message, {
      status: "failed",
      errorMessage: message,
      documentTitle: routingResult.title,
      folderToken: routingResult.folderToken,
      completedAt: Date.now()
    })
  }
}

function sanitizeManualTitle(title: string): string {
  return (
    title
      .replace(/[\\/:*?"<>|]/g, "")
      .trim()
      .slice(0, 60) || "未命名文档"
  )
}

function createHistoryConfigSnapshot(
  config: AppConfig
): SaveHistoryConfigSnapshot {
  return {
    llm: {
      provider: config.llm.provider,
      baseUrl: config.llm.baseUrl,
      model: config.llm.model,
      temperature: config.llm.temperature,
      hasApiKey: Boolean(config.llm.apiKey.trim())
    },
    feishu: {
      hasAppId: Boolean(config.feishu.appId.trim()),
      hasAppSecret: Boolean(config.feishu.appSecret.trim()),
      defaultInboxToken: config.feishu.defaultInboxToken,
      targetFolders: config.feishu.targetFolders
    },
    scraper: { ...config.scraper },
    ui: { ...config.ui }
  }
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      if (attempt < maxRetries) {
        const delay = Math.min(1000 * 2 ** attempt, 10000)
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
  throw lastError
}

async function captureScreenshot(tabId: number): Promise<ScraperResult> {
  const dataUrl = await chrome.tabs.captureVisibleTab()
  const tab = await chrome.tabs.get(tabId)
  const mimeType = getDataUrlMimeType(dataUrl)
  const extension = mimeType === "image/jpeg" ? "jpg" : "png"
  const fileName = `synapse-screenshot-${new Date()
    .toISOString()
    .replace(/[:.]/g, "-")}.${extension}`

  return {
    markdown: [
      "## 页面截图兜底",
      "正文解析失败，已保存当前可见区域截图。"
    ]
      .filter(Boolean)
      .join("\n\n"),
    title: tab.title ?? "未命名截图",
    url: tab.url ?? "",
    extractedAt: Date.now(),
    attachments: [
      {
        type: "image",
        source: "screenshot",
        dataUrl,
        mimeType,
        fileName,
        alt: "页面截图"
      }
    ]
  }
}

function normalizeExtractResponse(response: ExtractResponse): ScraperResult {
  if (!response || typeof response !== "object") {
    throw new Error("EXTRACT_EMPTY_RESPONSE")
  }

  if ("ok" in response && response.ok === false) {
    throw new Error(response.error || "CONTENT_EXTRACT_FAILED")
  }

  if (!("markdown" in response) || typeof response.markdown !== "string") {
    throw new Error("EXTRACT_INVALID_RESPONSE")
  }

  return response as ScraperResult
}

function assertScraperResultHasContent(result: ScraperResult): void {
  const contentWithoutImages = result.markdown.replace(
    /!\[[^\]]*]\([^)]+\)/g,
    ""
  )
  const visibleText = contentWithoutImages
    .replace(/[#>*_`~\-\s|:：]/g, "")
    .trim()

  if (!visibleText && !result.attachments?.length) {
    throw new Error("EXTRACT_EMPTY_MARKDOWN")
  }
}

function getDataUrlMimeType(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;,]+)/)
  return match?.[1] || "image/png"
}

/** 测试 LLM 连通性 */
export async function testLLMConnection(
  config: AppConfig
): Promise<{ ok: boolean; message: string }> {
  try {
    const router = new LLMRouter(config)
    const result = await router.route(
      "这是一段测试内容。",
      "https://test.com",
      "连接测试"
    )
    return { ok: true, message: `连接成功，测试标题：${result.title}` }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "LLM 连接失败"
    }
  }
}
