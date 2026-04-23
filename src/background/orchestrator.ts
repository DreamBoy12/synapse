import { MAX_RETRY } from "~lib/constants"
import { getConfig } from "~lib/storage"
import type { AppConfig } from "~types/config"
import type { ScraperResult, OrchestratorStatus } from "~types/messages"

import { FeishuClient } from "./feishu-client"
import { LLMRouter } from "./llm-router"

export type StatusCallback = (status: OrchestratorStatus) => void

export async function runClipWorkflow(
  tabId: number,
  options: { mode: "full" | "latest" },
  onStatus: StatusCallback
): Promise<void> {
  const config = await getConfig()

  if (!config.feishu.appId.trim() || !config.feishu.appSecret.trim()) {
    onStatus({ stage: "error", message: "请先在设置页填写飞书 App ID 和 App Secret" })
    return
  }

  const feishuAuth = await import("~lib/storage").then((m) => m.getFeishuAuth())
  if (!feishuAuth) {
    onStatus({ stage: "error", message: "请先在设置页连接飞书账号" })
    return
  }

  // ——— 阶段 1：内容提取 ———
  onStatus({ stage: "extracting" })
  let scraperResult: ScraperResult

  try {
    scraperResult = await chrome.tabs.sendMessage(tabId, {
      type: "EXTRACT",
      options
    })
  } catch {
    if (config.scraper.fallbackToImage) {
      scraperResult = await captureScreenshot(tabId)
    } else {
      onStatus({ stage: "error", message: "内容提取失败" })
      return
    }
  }

  // ——— 阶段 2：AI 路由 ———
  onStatus({ stage: "routing" })
  let routingResult: { title: string; folderToken: string }

  try {
    const router = new LLMRouter(config)
    const result = await router.route(scraperResult.markdown, scraperResult.url)
    routingResult = { title: result.title, folderToken: result.folderToken }
  } catch {
    routingResult = {
      title: scraperResult.title.slice(0, 20) || "未命名文档",
      folderToken: config.feishu.defaultInboxToken
    }
  }

  // ——— 阶段 3：飞书写入 ———
  onStatus({ stage: "saving" })

  try {
    const feishu = new FeishuClient(config.feishu)
    const docUrl = await withRetry(
      () =>
        feishu.createDocument(
          routingResult.folderToken,
          routingResult.title,
          scraperResult.markdown
        ),
      MAX_RETRY
    )
    onStatus({ stage: "done", url: docUrl })
  } catch (err) {
    onStatus({
      stage: "error",
      message:
        err instanceof Error ? err.message : "飞书写入失败，请稍后重试"
    })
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
  return {
    markdown: `![截图](${dataUrl})`,
    title: tab.title ?? "未命名截图",
    url: tab.url ?? "",
    extractedAt: Date.now()
  }
}

/** 测试 LLM 连通性 */
export async function testLLMConnection(
  config: AppConfig
): Promise<{ ok: boolean; message: string }> {
  try {
    const router = new LLMRouter(config)
    const result = await router.route("这是一段测试内容。", "https://test.com")
    return { ok: true, message: `连接成功，测试标题：${result.title}` }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "LLM 连接失败"
    }
  }
}
