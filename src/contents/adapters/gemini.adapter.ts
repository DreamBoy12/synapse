import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

import type { ClipOptions, IScraperAdapter, ScraperResult } from "./base"

export class GeminiAdapter implements IScraperAdapter {
  private turndown: TurndownService

  constructor() {
    this.turndown = new TurndownService({ codeBlockStyle: "fenced" })
    this.turndown.use(gfm)
  }

  match(url: string): boolean {
    return url.includes("gemini.google.com")
  }

  async extract(
    options: ClipOptions = { mode: "full" }
  ): Promise<ScraperResult> {
    // Gemini 使用 message-content 容器
    const turns = document.querySelectorAll("message-content")

    if (turns.length === 0) {
      throw new Error("GEMINI_NO_CONTENT")
    }

    const targetTurns =
      options.mode === "latest"
        ? Array.from(turns).slice(-2)
        : Array.from(turns)

    let md = ""

    for (const turn of targetTurns) {
      const isModel = turn.closest("model-response") !== null
      const roleLabel = isModel ? "**🤖 Gemini**" : "**👤 User**"
      md += `### ${roleLabel}\n\n`
      md += this.turndown.turndown(turn.innerHTML) + "\n\n---\n\n"
    }

    return {
      markdown: md.trim(),
      title: document.title,
      url: window.location.href,
      extractedAt: Date.now()
    }
  }
}
