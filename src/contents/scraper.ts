import type { PlasmoCSConfig } from "plasmo"

import { getAdapter } from "./adapters/factory"
import type { BackgroundToContentMessage, ScraperResult } from "~types/messages"

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  run_at: "document_idle"
}

// 监听来自 Background 的提取请求
chrome.runtime.onMessage.addListener(
  (
    message: BackgroundToContentMessage,
    _sender,
    sendResponse: (result: ScraperResult) => void
  ) => {
    if (message.type === "EXTRACT") {
      handleExtract(message.options)
        .then(sendResponse)
        .catch((err) => {
          sendResponse({
            markdown: "",
            title: document.title,
            url: window.location.href,
            extractedAt: Date.now()
          })
        })
      return true // 保持消息通道开启
    }
  }
)

async function handleExtract(
  options: { mode: "full" | "latest" }
): Promise<ScraperResult> {
  const url = window.location.href
  const adapter = getAdapter(url)
  return adapter.extract(options)
}
