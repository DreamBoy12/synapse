import type { AppConfig } from "./config"

export interface ScraperResult {
  markdown: string
  title: string
  url: string
  extractedAt: number
}

export interface ClipOptions {
  mode: "full" | "latest"
}

/** Popup → Background */
export type PopupMessage =
  | { type: "CLIP"; tabId: number; options: ClipOptions }
  | { type: "TEST_LLM_CONNECTION"; config: AppConfig }
  | { type: "TEST_FEISHU_CONNECTION"; config: AppConfig }
  | { type: "AUTH_FEISHU"; config: AppConfig }
  | { type: "DISCONNECT_FEISHU" }

/** Background → Content Script */
export type BackgroundToContentMessage = {
  type: "EXTRACT"
  options: ClipOptions
}

/** Background → Popup (status updates) */
export type OrchestratorStatus =
  | { stage: "extracting" }
  | { stage: "routing" }
  | { stage: "saving" }
  | { stage: "done"; url: string }
  | { stage: "error"; message: string }
