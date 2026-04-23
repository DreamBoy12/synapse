import type { FeishuBlock } from "~types/feishu"
import { LANG_MAP } from "./constants"

/**
 * 一期「降级分块策略」：
 * 按行扫描 → 识别代码块/标题/引用 → 转换为对应 Block 类型
 * 其余内容统一作为 Text Block
 */
export function markdownToFeishuBlocks(markdown: string): FeishuBlock[] {
  const blocks: FeishuBlock[] = []
  const lines = markdown.split("\n")
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // 代码块
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i])
        i++
      }
      blocks.push(buildCodeBlock(codeLines.join("\n"), lang))
      i++ // 跳过结尾 ```
      continue
    }

    // 标题
    const headingMatch = line.match(/^(#{1,6})\s+(.+)/)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6
      blocks.push(buildHeadingBlock(headingMatch[2], level))
      i++
      continue
    }

    // 引用块
    if (line.startsWith(">")) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].startsWith(">")) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""))
        i++
      }
      blocks.push(buildQuoteBlock(quoteLines.join("\n")))
      continue
    }

    // 空行跳过
    if (line.trim() === "") {
      i++
      continue
    }

    // 普通段落
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].startsWith("#") &&
      !lines[i].startsWith("```") &&
      !lines[i].startsWith(">")
    ) {
      paraLines.push(lines[i])
      i++
    }
    blocks.push(buildTextBlock(paraLines.join("\n")))
  }

  return blocks
}

function buildTextBlock(text: string): FeishuBlock {
  return {
    block_type: 2,
    text: {
      elements: [{ text_run: { content: text, text_element_style: {} } }],
      style: {}
    }
  }
}

function buildCodeBlock(code: string, language: string): FeishuBlock {
  return {
    block_type: 14,
    code: {
      elements: [{ text_run: { content: code, text_element_style: {} } }],
      style: { language: LANG_MAP[language.toLowerCase()] ?? 1, wrap: false }
    }
  }
}

function buildHeadingBlock(
  text: string,
  level: 1 | 2 | 3 | 4 | 5 | 6
): FeishuBlock {
  const HEADING_TYPE: Record<number, number> = {
    1: 3,
    2: 4,
    3: 5,
    4: 6,
    5: 7,
    6: 8
  }
  const blockKey =
    level <= 3
      ? (`heading${level}` as "heading1" | "heading2" | "heading3")
      : (`heading${level}` as "heading4" | "heading5" | "heading6")

  return {
    block_type: HEADING_TYPE[level],
    [blockKey]: {
      elements: [{ text_run: { content: text, text_element_style: {} } }],
      style: {}
    }
  }
}

function buildQuoteBlock(text: string): FeishuBlock {
  return {
    block_type: 34,
    quote: {
      elements: [{ text_run: { content: text, text_element_style: {} } }],
      style: {}
    }
  }
}
