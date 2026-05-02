import type { FeishuBlock } from "~types/feishu"
import { FEISHU_TEXT_CHUNK_SIZE, LANG_MAP } from "./constants"

type TextBlockKey =
  | "text"
  | "code"
  | "quote"
  | "bullet"
  | "ordered"
  | "heading1"
  | "heading2"
  | "heading3"
  | "heading4"
  | "heading5"
  | "heading6"

type TextElement = {
  text_run: {
    content: string
    text_element_style: Record<string, unknown>
  }
}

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
      blocks.push(...buildCodeBlocks(codeLines.join("\n"), lang))
      i++ // 跳过结尾 ```
      continue
    }

    // 分割线
    if (/^\s*-{3,}\s*$/.test(line)) {
      blocks.push({ block_type: 22, divider: {} })
      i++
      continue
    }

    // Markdown 表格：飞书普通文本中渲染不佳，转成可扫描的项目列表
    if (isTableStart(lines, i)) {
      const tableLines: string[] = []
      while (i < lines.length && isTableLine(lines[i])) {
        tableLines.push(lines[i])
        i++
      }
      blocks.push(...buildReadableTableBlocks(tableLines))
      continue
    }

    // 标题
    const headingMatch = line.match(/^(#{1,6})\s+(.+)/)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6
      blocks.push(...buildHeadingBlocks(headingMatch[2], level))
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
      blocks.push(...buildQuoteBlocks(quoteLines.join("\n")))
      continue
    }

    // 列表
    const bulletMatch = line.match(/^\s*[-*+]\s+(.+)/)
    if (bulletMatch) {
      blocks.push(...buildListBlocks(12, "bullet", bulletMatch[1]))
      i++
      continue
    }

    const orderedMatch = line.match(/^\s*\d+[.)]\s+(.+)/)
    if (orderedMatch) {
      blocks.push(...buildListBlocks(13, "ordered", orderedMatch[1]))
      i++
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
      !lines[i].startsWith(">") &&
      !isTableStart(lines, i) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i])
      i++
    }
    blocks.push(...buildTextBlocks(paraLines.join("\n")))
  }

  return blocks.length > 0
    ? blocks
    : buildTextBlocks("未提取到可写入的文本内容。")
}

function buildTextBlocks(text: string): FeishuBlock[] {
  return buildTextLikeBlocks(2, "text", normalizeTextContent(text))
}

function buildCodeBlocks(code: string, language: string): FeishuBlock[] {
  const normalizedCode = stripUnsupportedControlChars(code)
  if (!normalizedCode.trim()) return []

  return buildTextLikeBlocks(
    14,
    "code",
    normalizedCode,
    {
      language: LANG_MAP[language.toLowerCase()] ?? 1,
      wrap: false
    },
    true,
    false
  )
}

function buildHeadingBlocks(
  text: string,
  level: 1 | 2 | 3 | 4 | 5 | 6
): FeishuBlock[] {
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

  return buildTextLikeBlocks(
    HEADING_TYPE[level],
    blockKey,
    normalizeTextContent(text)
  )
}

function buildQuoteBlocks(text: string): FeishuBlock[] {
  return buildTextLikeBlocks(15, "quote", normalizeTextContent(text))
}

function buildListBlocks(
  blockType: 12 | 13,
  key: "bullet" | "ordered",
  text: string
): FeishuBlock[] {
  return buildTextLikeBlocks(blockType, key, normalizeTextContent(text))
}

function buildTextLikeBlocks(
  blockType: number,
  key: TextBlockKey,
  content: string,
  style: Record<string, unknown> = {},
  preserveWhitespace = false,
  parseInline = true
): FeishuBlock[] {
  return splitTextContent(content, preserveWhitespace).map((chunk) => ({
    block_type: blockType,
    [key]: {
      elements: parseInline
        ? parseInlineElements(chunk)
        : [{ text_run: { content: chunk, text_element_style: {} } }],
      style
    }
  }))
}

function splitTextContent(text: string, preserveWhitespace = false): string[] {
  const chars = Array.from(text)
  const chunks: string[] = []
  let start = 0

  while (start < chars.length) {
    let end = Math.min(start + FEISHU_TEXT_CHUNK_SIZE, chars.length)

    if (end < chars.length) {
      const windowText = chars.slice(start, end).join("")
      const breakAt = Math.max(
        windowText.lastIndexOf("\n"),
        windowText.lastIndexOf("。"),
        windowText.lastIndexOf("，"),
        windowText.lastIndexOf(" ")
      )

      if (breakAt > FEISHU_TEXT_CHUNK_SIZE * 0.6) {
        end = start + breakAt + 1
      }
    }

    const rawChunk = chars.slice(start, end).join("")
    const chunk = preserveWhitespace
      ? rawChunk.replace(/^\n+|\n+$/g, "")
      : rawChunk.trim()
    if (chunk) chunks.push(chunk)
    start = end
  }

  return chunks
}

function normalizeTextContent(text: string): string {
  return stripUnsupportedControlChars(text)
    .replace(
      /!\[([^\]]*)\]\((data:[^)]+)\)/gi,
      (_match, alt: string) => `图片：${alt || "内联图片"}（图片上传暂未支持）`
    )
    .replace(
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      (_match, alt: string, url: string) =>
        `图片：${alt || "图片"} ${shortenUrl(url)}`
    )
    .trim()
}

function buildReadableTableBlocks(tableLines: string[]): FeishuBlock[] {
  const rows = tableLines
    .map(parseTableRow)
    .filter((row) => row.length > 0 && !isSeparatorRow(row))

  const [headers, ...dataRows] = rows
  if (!headers || dataRows.length === 0) {
    return buildTextBlocks(tableLines.join("\n"))
  }

  return dataRows.flatMap((row) => {
    const parts = row
      .map((cell, index) => {
        const header = stripInlineMarkdown(headers[index] ?? "").trim()
        const content = cell.trim()
        if (!content) return ""
        return header ? `${header}：${content}` : content
      })
      .filter(Boolean)

    return parts.length > 0
      ? buildListBlocks(12, "bullet", parts.join("\n"))
      : []
  })
}

function isTableStart(lines: string[], index: number): boolean {
  return isTableLine(lines[index]) && isSeparatorTableLine(lines[index + 1])
}

function isTableLine(line = ""): boolean {
  const trimmed = line.trim()
  return trimmed.startsWith("|") && trimmed.endsWith("|")
}

function isSeparatorTableLine(line = ""): boolean {
  return isSeparatorRow(parseTableRow(line))
}

function isSeparatorRow(row: string[]): boolean {
  return row.length > 0 && row.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim())
}

function parseInlineElements(text: string): TextElement[] {
  const elements: TextElement[] = []
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/g
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text))) {
    if (match.index > cursor) {
      elements.push(buildTextElement(text.slice(cursor, match.index)))
    }

    if (match[2]) {
      elements.push(buildTextElement(match[2], { bold: true }))
    } else if (match[3]) {
      elements.push(buildTextElement(match[3], { inline_code: true }))
    } else if (match[4] && match[5]) {
      elements.push(buildTextElement(match[4], { link: { url: match[5] } }))
    }

    cursor = match.index + match[0].length
  }

  if (cursor < text.length) {
    elements.push(buildTextElement(text.slice(cursor)))
  }

  return elements.filter((element) => element.text_run.content.length > 0)
}

function buildTextElement(
  content: string,
  style: Record<string, unknown> = {}
): TextElement {
  return {
    text_run: {
      content,
      text_element_style: style
    }
  }
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
}

function stripUnsupportedControlChars(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
}

function shortenUrl(url: string): string {
  return url.length > 240 ? `${url.slice(0, 237)}...` : url
}
