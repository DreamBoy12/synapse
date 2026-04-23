import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

import type { ClipOptions, IScraperAdapter, ScraperResult } from "./base"

export class ChatGPTAdapter implements IScraperAdapter {
  private turndown: TurndownService

  constructor() {
    this.turndown = new TurndownService({ codeBlockStyle: "fenced" })
    this.turndown.use(gfm)
  }

  match(url: string): boolean {
    return url.includes("chatgpt.com") || url.includes("chat.openai.com")
  }

  async extract(
    options: ClipOptions = { mode: "full" }
  ): Promise<ScraperResult> {
    const turns = document.querySelectorAll("[data-message-author-role]")

    if (turns.length === 0) {
      throw new Error("CHATGPT_NO_CONTENT")
    }

    const targetTurns =
      options.mode === "latest"
        ? Array.from(turns).slice(-2)
        : Array.from(turns)

    let md = ""

    for (const turn of targetTurns) {
      const role = turn.getAttribute("data-message-author-role")
      const proseContainer = turn.querySelector(".prose")
      if (!proseContainer) continue

      const roleLabel = role === "user" ? "**👤 User**" : "**🤖 Assistant**"
      md += `### ${roleLabel}\n\n`
      md += this.turndown.turndown(proseContainer.innerHTML) + "\n\n---\n\n"
    }

    return {
      markdown: md.trim(),
      title: document.title,
      url: window.location.href,
      extractedAt: Date.now()
    }
  }
}
