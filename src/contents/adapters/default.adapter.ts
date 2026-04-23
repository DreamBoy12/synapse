import { Readability } from "@mozilla/readability"
import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

import type { IScraperAdapter, ScraperResult } from "./base"

export class DefaultAdapter implements IScraperAdapter {
  private turndown: TurndownService

  constructor() {
    this.turndown = new TurndownService({
      headingStyle: "atx",
      codeBlockStyle: "fenced"
    })
    this.turndown.use(gfm)
  }

  match(_url: string): boolean {
    return true
  }

  async extract(): Promise<ScraperResult> {
    const docClone = document.cloneNode(true) as Document
    const reader = new Readability(docClone)
    const article = reader.parse()

    if (!article || !article.content) {
      throw new Error("READABILITY_FAILED")
    }

    const markdown = this.turndown.turndown(article.content)

    return {
      markdown,
      title: article.title || document.title,
      url: window.location.href,
      extractedAt: Date.now()
    }
  }
}
