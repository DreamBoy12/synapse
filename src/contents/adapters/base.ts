import type { ClipOptions, ScraperResult } from "~types/messages"

export interface IScraperAdapter {
  match(url: string): boolean
  extract(options?: ClipOptions): Promise<ScraperResult>
}

export type { ScraperResult, ClipOptions }
