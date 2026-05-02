import { FeishuClient } from "./feishu-client"
import {
  runClipWorkflow,
  runClipWorkflowFromResult,
  testLLMConnection
} from "./orchestrator"
import { clearFeishuAuth, getConfig } from "~lib/storage"
import type { AppConfig } from "~types/config"
import type {
  ClipOptions,
  OrchestratorStatus,
  ScraperResult
} from "~types/messages"

export {}

// 监听来自 Popup 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "CLIP") {
    handleClip(message.tabId, message.options)
    sendResponse({ ok: true })
  }

  if (message.type === "CLIP_SELECTED_CONTENT") {
    handleSelectedClip(message.scraperResult, message.options, sender.tab?.id)
    sendResponse({ ok: true })
  }

  if (message.type === "TEST_LLM_CONNECTION") {
    handleTestLLM(message.config).then(sendResponse)
    return true // 保持消息通道开启
  }

  if (message.type === "TEST_FEISHU_CONNECTION") {
    handleTestFeishu(message.config).then(sendResponse)
    return true
  }

  if (message.type === "AUTH_FEISHU") {
    handleAuthFeishu(message.config).then(sendResponse)
    return true
  }

  if (message.type === "DISCONNECT_FEISHU") {
    handleDisconnectFeishu().then(sendResponse)
    return true
  }
})

// Service Worker 保活
chrome.alarms.create("keepalive", { periodInMinutes: 4.9 })
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "keepalive") {
    // no-op, just keep the service worker alive
  }
})

async function handleClip(
  tabId: number,
  options: ClipOptions
) {
  const onStatus = createStatusCallback(tabId)

  try {
    await runClipWorkflow(tabId, options, onStatus)
  } catch (err) {
    onStatus({
      stage: "error",
      message: err instanceof Error ? err.message : "未知错误"
    })
  }
}

async function handleSelectedClip(
  scraperResult: ScraperResult,
  options: ClipOptions,
  tabId?: number
) {
  const resolvedTabId = tabId ?? -1
  const onStatus = createStatusCallback(tabId)

  try {
    await runClipWorkflowFromResult(
      resolvedTabId,
      options,
      scraperResult,
      onStatus
    )
  } catch (err) {
    onStatus({
      stage: "error",
      message: err instanceof Error ? err.message : "未知错误"
    })
  }
}

function createStatusCallback(tabId?: number) {
  return (status: OrchestratorStatus) => {
    chrome.runtime.sendMessage({ type: "STATUS", status }).catch(() => {
      // Popup 可能已关闭，忽略错误
    })

    if (typeof tabId === "number" && tabId >= 0) {
      chrome.tabs
        .sendMessage(tabId, { type: "SAVE_STATUS", status })
        .catch(() => {
          // 内容脚本可能不可用，忽略错误
        })
    }
  }
}

async function handleTestLLM(
  config?: AppConfig
): Promise<{ ok: boolean; message: string }> {
  return testLLMConnection(config ?? (await getConfig()))
}

async function handleTestFeishu(
  config?: AppConfig
): Promise<{ ok: boolean; message: string }> {
  const resolvedConfig = config ?? (await getConfig())
  const client = new FeishuClient(resolvedConfig.feishu)
  return client.testConnection()
}

async function handleAuthFeishu(config: AppConfig): Promise<{
  ok: boolean
  message: string
  user?: {
    name: string
    openId: string
    tenantKey: string
  }
}> {
  try {
    if (!config.feishu.appId.trim() || !config.feishu.appSecret.trim()) {
      return { ok: false, message: "请先填写飞书 App ID 和 App Secret" }
    }

    const redirectUri = chrome.identity.getRedirectURL("feishu")
    const state = crypto.randomUUID()
    const authUrl = FeishuClient.buildAuthUrl(
      config.feishu.appId,
      redirectUri,
      state
    )

    const callbackUrl = await chrome.identity.launchWebAuthFlow({
      url: authUrl,
      interactive: true
    })

    if (!callbackUrl) {
      return { ok: false, message: "飞书授权流程已取消" }
    }

    const callback = new URL(callbackUrl)
    const callbackState = callback.searchParams.get("state")
    if (callbackState !== state) {
      return { ok: false, message: "飞书授权状态校验失败，请重试" }
    }

    const code = callback.searchParams.get("code")
    if (!code) {
      const error = callback.searchParams.get("error")
      const description = callback.searchParams.get("error_description")
      return {
        ok: false,
        message: description || error || "飞书未返回授权 code"
      }
    }

    const client = new FeishuClient(config.feishu)
    const auth = await client.exchangeCodeForAuth(code)
    return {
      ok: true,
      message: `飞书账号已连接：${auth.user.name}`,
      user: auth.user
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "飞书授权失败"
    }
  }
}

async function handleDisconnectFeishu(): Promise<{
  ok: boolean
  message: string
}> {
  try {
    await clearFeishuAuth()
    return { ok: true, message: "飞书账号已断开" }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "断开飞书账号失败"
    }
  }
}
