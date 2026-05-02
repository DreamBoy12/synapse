import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

import type { ClipOptions, IScraperAdapter, ScraperResult } from "./base"

export class ChatGPTAdapter implements IScraperAdapter {
  private turndown: TurndownService
  private readonly noiseSelector = [
    "button",
    "svg",
    "script",
    "style",
    "textarea",
    "[aria-hidden='true']",
    "[data-testid='copy-turn-action-button']",
    "[data-testid='good-response-turn-action-button']",
    "[data-testid='bad-response-turn-action-button']"
  ].join(",")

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
      const turnMarkdown = this.extractTurnMarkdown(turn, role)
      if (!turnMarkdown) continue

      const roleLabel = role === "user" ? "🤔 用户" : "🤖 回答"
      md += `# ${roleLabel}\n\n`
      md += `${this.demoteHeadings(turnMarkdown)}\n\n---\n\n`
    }

    return {
      markdown: md.trim(),
      title: document.title,
      url: window.location.href,
      extractedAt: Date.now()
    }
  }

  private extractTurnMarkdown(turn: Element, role: string | null): string {
    const selectors =
      role === "user"
        ? [
            "[data-testid='user-message']",
            ".whitespace-pre-wrap",
            "[class*='whitespace-pre-wrap']",
            "[dir='auto']"
          ]
        : [".markdown", ".prose", "[data-testid='assistant-message']"]

    const contentElement = this.findBestContentElement(turn, selectors)
    if (contentElement) {
      const clone = this.cloneWithoutNoise(contentElement)
      return this.cleanMarkdown(this.turndown.turndown(clone.innerHTML))
    }

    return this.cleanMarkdown(this.cleanText(turn.textContent ?? ""))
  }

  private findBestContentElement(
    root: Element,
    selectors: string[]
  ): HTMLElement | null {
    const candidates = selectors.flatMap((selector) =>
      Array.from(root.querySelectorAll<HTMLElement>(selector))
    )

    if (candidates.length === 0) return null

    return candidates
      .filter((candidate) => this.cleanText(candidate.innerText).length > 0)
      .sort(
        (a, b) =>
          this.cleanText(b.innerText).length -
          this.cleanText(a.innerText).length
      )[0]
  }

  private cloneWithoutNoise(element: HTMLElement): HTMLElement {
    const clone = element.cloneNode(true) as HTMLElement
    clone.querySelectorAll(this.noiseSelector).forEach((node) => node.remove())
    return clone
  }

  private cleanMarkdown(markdown: string): string {
    return markdown
      .replace(/^\s*Thought for .+$/gim, "")
      .replace(/^\s*(来源|来源|Sources?|OpenAI Help Cen.+)$/gim, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  }

  private cleanText(text: string): string {
    return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()
  }

  private demoteHeadings(markdown: string): string {
    return markdown.replace(/^(#{1,5})\s+/gm, "#$1 ")
  }
}
