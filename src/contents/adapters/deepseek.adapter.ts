import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

import type { ClipOptions, IScraperAdapter, ScraperResult } from "./base"

export class DeepSeekAdapter implements IScraperAdapter {
  private turndown: TurndownService

  constructor() {
    this.turndown = new TurndownService({ codeBlockStyle: "fenced" })
    this.turndown.use(gfm)
  }

  match(url: string): boolean {
    return url.includes("deepseek.com")
  }

  async extract(
    options: ClipOptions = { mode: "full" }
  ): Promise<ScraperResult> {
    const blocks = document.querySelectorAll(".ds-markdown--block")

    if (blocks.length === 0) {
      throw new Error("DEEPSEEK_NO_CONTENT")
    }

    const targetBlocks =
      options.mode === "latest"
        ? [blocks[blocks.length - 1]]
        : Array.from(blocks)

    let md = ""

    for (const block of targetBlocks) {
      // 提取思考过程（仅 DeepSeek-R1 系列存在）
      const reasoning = block.querySelector<HTMLElement>(".ds-reasoning")
      if (reasoning) {
        const reasoningText = reasoning.innerText.trim()
        md += `> **💭 思考过程**\n`
        md += reasoningText
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n")
        md += "\n\n"
      }

      // 提取正文（移除 reasoning 节点后转换）
      const contentClone = block.cloneNode(true) as HTMLElement
      contentClone.querySelector(".ds-reasoning")?.remove()
      md += this.turndown.turndown(contentClone.innerHTML) + "\n\n"
    }

    return {
      markdown: md.trim(),
      title: document.title,
      url: window.location.href,
      extractedAt: Date.now()
    }
  }
}
