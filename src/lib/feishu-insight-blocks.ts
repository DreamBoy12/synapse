import type { ContentInsight } from "~types/content-insight"
import type { FeishuBlock } from "~types/feishu"

type TextElement = {
  text_run: {
    content: string
    text_element_style: Record<string, unknown>
  }
}

const RED = 1
const LIGHT_RED = 1

export function buildSummaryCalloutBlock(): FeishuBlock {
  return {
    block_type: 19,
    callout: {
      background_color: LIGHT_RED,
      border_color: RED
    }
  }
}

export function buildSummaryCalloutChildren(
  insight: ContentInsight
): FeishuBlock[] {
  const blocks: FeishuBlock[] = [
    buildTextBlock([text("🎯 重点总结", { bold: true, text_color: RED })])
  ]

  const keyPoints = insight.keyPoints
    .map((item) => item.trim())
    .filter(Boolean)
  const points =
    keyPoints.length > 0
      ? keyPoints
      : insight.summary.trim()
        ? [insight.summary.trim()]
        : []

  blocks.push(
    ...points.map((item) =>
      buildBulletBlock([text(item, { bold: true, text_color: RED })])
    )
  )

  return blocks
}

export function buildDividerBlock(): FeishuBlock {
  return { block_type: 22, divider: {} }
}

function buildTextBlock(elements: TextElement[]): FeishuBlock {
  return {
    block_type: 2,
    text: {
      elements,
      style: {}
    }
  }
}

function buildBulletBlock(elements: TextElement[]): FeishuBlock {
  return {
    block_type: 12,
    bullet: {
      elements,
      style: {}
    }
  }
}

function text(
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
