const LANG_MAP = {
  typescript: 63,
  ts: 63,
  javascript: 30,
  js: 30,
  python: 49,
  py: 49,
  java: 29,
  go: 22,
  rust: 53,
  bash: 7,
  shell: 60,
  sh: 60,
  sql: 56,
  json: 28,
  html: 24,
  css: 12,
  markdown: 39,
  md: 39,
  yaml: 67,
  yml: 67,
  "": 1
}

export const FEISHU_BLOCK_BATCH_SIZE = 50
const FEISHU_TEXT_CHUNK_SIZE = 1800

export function markdownToFeishuBlocks(markdown) {
  const blocks = []
  const lines = markdown.split("\n")
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (line.startsWith("```")) {
      const lang = line.slice(3).trim().toLowerCase()
      const codeLines = []
      i += 1

      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i])
        i += 1
      }

      blocks.push(...buildCodeBlocks(codeLines.join("\n"), lang))

      i += 1
      continue
    }

    if (/^\s*-{3,}\s*$/.test(line)) {
      blocks.push({ block_type: 22, divider: {} })
      i += 1
      continue
    }

    if (isTableStart(lines, i)) {
      const tableLines = []
      while (i < lines.length && isTableLine(lines[i])) {
        tableLines.push(lines[i])
        i += 1
      }
      blocks.push(...buildReadableTableBlocks(tableLines))
      continue
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)/)
    if (headingMatch) {
      const level = headingMatch[1].length
      blocks.push(...buildHeadingBlocks(headingMatch[2], level))

      i += 1
      continue
    }

    if (line.startsWith(">")) {
      const quoteLines = []
      while (i < lines.length && lines[i].startsWith(">")) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""))
        i += 1
      }

      blocks.push(...buildQuoteBlocks(quoteLines.join("\n")))
      continue
    }

    const bulletMatch = line.match(/^\s*[-*+]\s+(.+)/)
    if (bulletMatch) {
      blocks.push(...buildListBlocks(12, "bullet", bulletMatch[1]))
      i += 1
      continue
    }

    const orderedMatch = line.match(/^\s*\d+[.)]\s+(.+)/)
    if (orderedMatch) {
      blocks.push(...buildListBlocks(13, "ordered", orderedMatch[1]))
      i += 1
      continue
    }

    if (!line.trim()) {
      i += 1
      continue
    }

    const paragraphLines = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("#") &&
      !lines[i].startsWith("```") &&
      !lines[i].startsWith(">") &&
      !isTableStart(lines, i) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paragraphLines.push(lines[i])
      i += 1
    }

    blocks.push(...buildTextBlocks(paragraphLines.join("\n")))
  }

  return blocks.length > 0
    ? blocks
    : buildTextBlocks("未提取到可写入的文本内容。")
}

function buildTextBlocks(text) {
  return buildTextLikeBlocks(2, "text", normalizeTextContent(text))
}

function buildCodeBlocks(code, language) {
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

function buildHeadingBlocks(text, level) {
  const blockTypeMap = {
    1: 3,
    2: 4,
    3: 5,
    4: 6,
    5: 7,
    6: 8
  }

  return buildTextLikeBlocks(
    blockTypeMap[level],
    `heading${level}`,
    normalizeTextContent(text)
  )
}

function buildQuoteBlocks(text) {
  return buildTextLikeBlocks(15, "quote", normalizeTextContent(text))
}

function buildListBlocks(blockType, key, text) {
  return buildTextLikeBlocks(blockType, key, normalizeTextContent(text))
}

function buildTextLikeBlocks(
  blockType,
  key,
  content,
  style = {},
  preserveWhitespace = false,
  parseInline = true
) {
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

function splitTextContent(text, preserveWhitespace = false) {
  const chars = Array.from(text)
  const chunks = []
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

function normalizeTextContent(text) {
  return stripUnsupportedControlChars(text)
    .replace(
      /!\[([^\]]*)\]\((data:[^)]+)\)/gi,
      (_match, alt) => `图片：${alt || "内联图片"}（图片上传暂未支持）`
    )
    .replace(
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      (_match, alt, url) => `图片：${alt || "图片"} ${shortenUrl(url)}`
    )
    .trim()
}

function buildReadableTableBlocks(tableLines) {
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

function isTableStart(lines, index) {
  return isTableLine(lines[index]) && isSeparatorTableLine(lines[index + 1])
}

function isTableLine(line = "") {
  const trimmed = line.trim()
  return trimmed.startsWith("|") && trimmed.endsWith("|")
}

function isSeparatorTableLine(line = "") {
  return isSeparatorRow(parseTableRow(line))
}

function isSeparatorRow(row) {
  return row.length > 0 && row.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim())
}

function parseInlineElements(text) {
  const elements = []
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/g
  let cursor = 0
  let match = null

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

function buildTextElement(content, style = {}) {
  return {
    text_run: {
      content,
      text_element_style: style
    }
  }
}

function stripInlineMarkdown(text) {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
}

function stripUnsupportedControlChars(text) {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
}

function shortenUrl(url) {
  return url.length > 240 ? `${url.slice(0, 237)}...` : url
}
