import type { AppConfig } from "./config"
import type { ClipOptions } from "./messages"

export type SaveHistoryStatus = "running" | "success" | "failed"

export interface SaveHistoryLog {
  at: number
  stage: string
  message: string
}

export interface SaveHistoryConfigSnapshot {
  llm: {
    provider: AppConfig["llm"]["provider"]
    baseUrl: string
    model: string
    temperature: number
    hasApiKey: boolean
  }
  feishu: {
    hasAppId: boolean
    hasAppSecret: boolean
    defaultInboxToken: string
    targetFolders: AppConfig["feishu"]["targetFolders"]
  }
  scraper: AppConfig["scraper"]
  ui: AppConfig["ui"]
}

export interface SaveHistoryRecord {
  id: string
  status: SaveHistoryStatus
  sourceUrl: string
  sourceTitle?: string
  documentUrl?: string
  documentTitle?: string
  folderToken?: string
  options: ClipOptions
  config: SaveHistoryConfigSnapshot
  logs: SaveHistoryLog[]
  errorMessage?: string
  startedAt: number
  updatedAt: number
  completedAt?: number
}
