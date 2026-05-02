import type { AppConfig } from "./config"

export interface ScraperAttachment {
  type: "image"
  source: "screenshot"
  dataUrl: string
  mimeType: string
  fileName: string
  alt?: string
}

export interface ScraperResult {
  markdown: string
  title: string
  url: string
  extractedAt: number
  attachments?: ScraperAttachment[]
}

export interface ScraperErrorResult {
  ok: false
  error: string
  title?: string
  url?: string
  extractedAt?: number
}

export type ExtractResponse = ScraperResult | ScraperErrorResult

export interface ClipOptions {
  mode: "full" | "latest" | "selection"
  smartSave?: boolean
  manualTitle?: string
  manualFolderToken?: string
  manualFolderName?: string
}

/** Popup → Background */
export type PopupMessage =
  | { type: "CLIP"; tabId: number; options: ClipOptions }
  | { type: "CLIP_SELECTED_CONTENT"; scraperResult: ScraperResult; options: ClipOptions }
  | { type: "TEST_LLM_CONNECTION"; config: AppConfig }
  | { type: "TEST_FEISHU_CONNECTION"; config: AppConfig }
  | { type: "AUTH_FEISHU"; config: AppConfig }
  | { type: "DISCONNECT_FEISHU" }

/** Background → Content Script */
export type BackgroundToContentMessage =
  | {
      type: "EXTRACT"
      options: ClipOptions
    }
  | {
      type: "START_SELECTION"
      options: ClipOptions
    }
  | {
      type: "SAVE_STATUS"
      status: OrchestratorStatus
    }

/** Background → Popup (status updates) */
export type OrchestratorStatus =
  | { stage: "extracting" }
  | { stage: "routing" }
  | { stage: "saving" }
  | { stage: "done"; url: string }
  | { stage: "error"; message: string }
