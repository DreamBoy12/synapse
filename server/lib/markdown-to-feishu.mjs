const LANG_MAP = {
  typescript: 32,
  javascript: 22,
  python: 49,
  java: 21,
  go: 18,
  rust: 55,
  bash: 6,
  shell: 6,
  sql: 62,
  json: 23,
  html: 19,
  css: 10,
  "": 1
}

export const FEISHU_BLOCK_BATCH_SIZE = 50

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

      blocks.push({
        block_type: 14,
        code: {
          elements: [
            {
              text_run: {
                content: codeLines.join("\n"),
                text_element_style: {}
              }
            }
          ],
          style: {
            language: LANG_MAP[lang] ?? 1,
            wrap: false
          }
        }
      })

      i += 1
      continue
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const blockKey = `heading${level}`
      const blockTypeMap = {
        1: 3,
        2: 4,
        3: 5,
        4: 6,
        5: 7,
        6: 8
      }

      blocks.push({
        block_type: blockTypeMap[level],
        [blockKey]: {
          elements: [
            {
              text_run: {
                content: headingMatch[2],
                text_element_style: {}
              }
            }
          ],
          style: {}
        }
      })

      i += 1
      continue
    }

    if (line.startsWith(">")) {
      const quoteLines = []
      while (i < lines.length && lines[i].startsWith(">")) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""))
        i += 1
      }

      blocks.push({
        block_type: 34,
        quote: {
          elements: [
            {
              text_run: {
                content: quoteLines.join("\n"),
                text_element_style: {}
              }
            }
          ],
          style: {}
        }
      })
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
      !lines[i].startsWith(">")
    ) {
      paragraphLines.push(lines[i])
      i += 1
    }

    blocks.push({
      block_type: 2,
      text: {
        elements: [
          {
            text_run: {
              content: paragraphLines.join("\n"),
              text_element_style: {}
            }
          }
        ],
        style: {}
      }
    })
  }

  return blocks
}
