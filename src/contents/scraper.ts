import type { PlasmoCSConfig } from "plasmo"
import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

import { getAdapter } from "./adapters/factory"
import type {
  BackgroundToContentMessage,
  ClipOptions,
  ExtractResponse,
  OrchestratorStatus,
  ScraperResult
} from "~types/messages"

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  run_at: "document_idle"
}

// 监听来自 Background 的提取请求
chrome.runtime.onMessage.addListener(
  (
    message: BackgroundToContentMessage,
    _sender,
    sendResponse: (result: ExtractResponse | { ok: boolean }) => void
  ) => {
    if (message.type === "EXTRACT") {
      handleExtract(message.options)
        .then(sendResponse)
        .catch((err) => {
          sendResponse({
            ok: false,
            error:
              err instanceof Error && err.message
                ? err.message
                : "CONTENT_EXTRACT_FAILED",
            title: document.title,
            url: window.location.href,
            extractedAt: Date.now()
          })
        })
      return true // 保持消息通道开启
    }

    if (message.type === "START_SELECTION") {
      startSelectionMode(message.options)
      sendResponse({ ok: true })
    }

    if (message.type === "SAVE_STATUS") {
      showSaveStatus(message.status)
      sendResponse({ ok: true })
    }
  }
)

async function handleExtract(
  options: ClipOptions
): Promise<ScraperResult> {
  const url = window.location.href
  const adapter = getAdapter(url)
  return adapter.extract(options)
}

let activeSelection: PageSelectionSession | null = null
let activeStatusWidget: SaveStatusWidget | null = null

function startSelectionMode(options: ClipOptions) {
  activeSelection?.destroy()
  activeSelection = new PageSelectionSession(options)
  activeSelection.start()
}

function showSaveStatus(status: OrchestratorStatus) {
  if (!activeStatusWidget) {
    activeStatusWidget = new SaveStatusWidget()
  }
  activeStatusWidget.update(status)
}

type SelectableOptions = {
  allowTall?: boolean
  maxHeightRatio?: number
  minTextLength?: number
}

class SaveStatusWidget {
  private root: HTMLDivElement
  private styleElement: HTMLStyleElement
  private titleElement: HTMLDivElement
  private detailElement: HTMLDivElement
  private actionElement: HTMLAnchorElement
  private countdownElement: HTMLSpanElement
  private progressFillElement: HTMLDivElement
  private nodeElements = new Map<string, HTMLDivElement>()
  private closeTimer: number | null = null
  private countdownTimer: number | null = null
  private countdownRemaining = 3
  private status: OrchestratorStatus | null = null
  private readonly nodes = [
    { stage: "extracting", label: "提取" },
    { stage: "routing", label: "整理" },
    { stage: "saving", label: "写入" },
    { stage: "done", label: "完成" }
  ] as const

  constructor() {
    this.styleElement = document.createElement("style")
    this.styleElement.textContent = this.buildStyles()
    document.documentElement.appendChild(this.styleElement)

    this.root = document.createElement("div")
    this.root.className = "synapse-save-status"
    this.root.setAttribute("data-synapse-selection-ui", "true")

    const header = document.createElement("div")
    header.className = "synapse-save-status-header"
    this.titleElement = document.createElement("div")
    this.titleElement.className = "synapse-save-status-title"
    const closeButton = document.createElement("button")
    closeButton.type = "button"
    closeButton.className = "synapse-save-status-close"
    closeButton.textContent = "×"
    closeButton.setAttribute("aria-label", "关闭 Synapse 状态")
    closeButton.addEventListener("click", () => this.destroy())
    header.append(this.titleElement, closeButton)

    const progress = document.createElement("div")
    progress.className = "synapse-save-status-progress"
    const track = document.createElement("div")
    track.className = "synapse-save-status-track"
    this.progressFillElement = document.createElement("div")
    this.progressFillElement.className = "synapse-save-status-fill"
    track.append(this.progressFillElement)

    const nodeRow = document.createElement("div")
    nodeRow.className = "synapse-save-status-nodes"
    this.nodes.forEach((node) => {
      const item = document.createElement("div")
      item.className = "synapse-save-status-node"
      item.dataset.node = node.stage

      const dot = document.createElement("span")
      dot.className = "synapse-save-status-dot"
      const label = document.createElement("span")
      label.className = "synapse-save-status-node-label"
      label.textContent = node.label

      item.append(dot, label)
      this.nodeElements.set(node.stage, item)
      nodeRow.appendChild(item)
    })
    progress.append(track, nodeRow)

    const footer = document.createElement("div")
    footer.className = "synapse-save-status-footer"
    this.detailElement = document.createElement("div")
    this.detailElement.className = "synapse-save-status-detail"
    this.actionElement = document.createElement("a")
    this.actionElement.className = "synapse-save-status-action"
    this.actionElement.target = "_blank"
    this.actionElement.rel = "noopener noreferrer"
    this.actionElement.textContent = "打开文档"
    this.countdownElement = document.createElement("span")
    this.countdownElement.className = "synapse-save-status-countdown"
    footer.append(
      this.detailElement,
      this.actionElement,
      this.countdownElement
    )

    this.root.append(header, progress, footer)
    document.body.appendChild(this.root)
  }

  update(status: OrchestratorStatus) {
    this.status = status
    this.root.dataset.stage = status.stage
    this.titleElement.textContent = this.getTitle(status)
    this.detailElement.textContent = this.getDetail(status)
    this.updateProgress(status)

    if (status.stage === "done") {
      this.actionElement.href = status.url
      this.actionElement.style.display = "inline-flex"
      this.startSuccessCountdown()
    } else {
      this.actionElement.removeAttribute("href")
      this.actionElement.style.display = "none"
      this.countdownElement.textContent = ""
      this.clearAutoClose()
    }
  }

  destroy() {
    this.clearAutoClose()
    this.clearCountdown()
    this.root.remove()
    this.styleElement.remove()
    if (activeStatusWidget === this) activeStatusWidget = null
  }

  private startSuccessCountdown() {
    this.clearAutoClose()
    this.clearCountdown()
    this.countdownRemaining = 3
    this.countdownElement.textContent = `${this.countdownRemaining}s`

    this.countdownTimer = window.setInterval(() => {
      this.countdownRemaining -= 1
      this.countdownElement.textContent = `${Math.max(this.countdownRemaining, 0)}s`
      if (this.countdownRemaining <= 0) {
        this.destroy()
      }
    }, 1000)

    this.closeTimer = window.setTimeout(() => this.destroy(), 3200)
  }

  private clearAutoClose() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer)
      this.closeTimer = null
    }
  }

  private clearCountdown() {
    if (this.countdownTimer) {
      window.clearInterval(this.countdownTimer)
      this.countdownTimer = null
    }
  }

  private updateProgress(status: OrchestratorStatus) {
    const index = this.getProgressIndex(status)
    const fillPercent =
      status.stage === "error"
        ? Math.max(0, (index / (this.nodes.length - 1)) * 100)
        : (index / (this.nodes.length - 1)) * 100

    this.progressFillElement.style.width = `${fillPercent}%`

    this.nodes.forEach((node, nodeIndex) => {
      const element = this.nodeElements.get(node.stage)
      if (!element) return

      element.classList.toggle("is-done", nodeIndex < index)
      element.classList.toggle("is-active", nodeIndex === index)
      element.classList.toggle("is-error", status.stage === "error" && nodeIndex === index)
    })
  }

  private getProgressIndex(status: OrchestratorStatus): number {
    if (status.stage === "extracting") return 0
    if (status.stage === "routing") return 1
    if (status.stage === "saving") return 2
    if (status.stage === "done") return 3
    return 2
  }

  private getTitle(status: OrchestratorStatus): string {
    if (status.stage === "extracting") return "提取中"
    if (status.stage === "routing") return "整理中"
    if (status.stage === "saving") return "写入中"
    if (status.stage === "done") return "已保存"
    return "保存失败"
  }

  private getDetail(status: OrchestratorStatus): string {
    if (status.stage === "done") return "飞书文档已生成"
    if (status.stage === "error") return status.message
    if (status.stage === "extracting") return "读取页面内容"
    if (status.stage === "routing") return "生成标题与目录"
    return "创建飞书文档"
  }

  private buildStyles(): string {
    return `
      .synapse-save-status {
        position: fixed;
        right: 20px;
        bottom: 22px;
        z-index: 2147483647;
        width: min(300px, calc(100vw - 32px));
        padding: 10px;
        border: 1px solid rgba(4, 44, 83, 0.1);
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.96);
        box-shadow: 0 12px 30px rgba(4, 44, 83, 0.12);
        color: #2c2c2a;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        backdrop-filter: blur(18px);
        animation: synapse-save-status-in 180ms ease-out;
      }

      .synapse-save-status-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .synapse-save-status-title {
        overflow: hidden;
        color: #042c53;
        font-size: 12px;
        font-weight: 750;
        line-height: 16px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .synapse-save-status-progress {
        position: relative;
        margin-top: 9px;
        padding-top: 2px;
      }

      .synapse-save-status-track {
        position: absolute;
        top: 7px;
        left: 15px;
        right: 15px;
        height: 2px;
        border-radius: 999px;
        background: rgba(4, 44, 83, 0.1);
        overflow: hidden;
      }

      .synapse-save-status-fill {
        width: 0%;
        height: 100%;
        border-radius: inherit;
        background: linear-gradient(90deg, #0c447c, #378add);
        transition: width 240ms ease;
      }

      .synapse-save-status[data-stage="done"] .synapse-save-status-fill {
        background: linear-gradient(90deg, #0c447c, #2f7a67);
      }

      .synapse-save-status[data-stage="error"] .synapse-save-status-fill {
        background: linear-gradient(90deg, #0c447c, #ba4c41);
      }

      .synapse-save-status-nodes {
        position: relative;
        z-index: 1;
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 2px;
      }

      .synapse-save-status-node {
        display: grid;
        justify-items: center;
        gap: 4px;
        color: #8a98a8;
        font-size: 10px;
        font-weight: 700;
        line-height: 12px;
      }

      .synapse-save-status-dot {
        display: block;
        width: 11px;
        height: 11px;
        border: 2px solid rgba(4, 44, 83, 0.16);
        border-radius: 999px;
        background: #ffffff;
        transition:
          background 180ms ease,
          border-color 180ms ease,
          box-shadow 180ms ease,
          transform 180ms ease;
      }

      .synapse-save-status-node.is-done,
      .synapse-save-status-node.is-active {
        color: #042c53;
      }

      .synapse-save-status-node.is-done .synapse-save-status-dot {
        border-color: #0c447c;
        background: #0c447c;
      }

      .synapse-save-status-node.is-active .synapse-save-status-dot {
        border-color: #0c447c;
        background: #ffffff;
        box-shadow: 0 0 0 3px rgba(12, 68, 124, 0.12);
        transform: scale(1.08);
      }

      .synapse-save-status[data-stage="done"] .synapse-save-status-node.is-active .synapse-save-status-dot {
        border-color: #2f7a67;
        background: #2f7a67;
        box-shadow: 0 0 0 3px rgba(47, 122, 103, 0.12);
      }

      .synapse-save-status-node.is-error {
        color: #ba4c41;
      }

      .synapse-save-status-node.is-error .synapse-save-status-dot {
        border-color: #ba4c41;
        background: #ba4c41;
        box-shadow: 0 0 0 3px rgba(186, 76, 65, 0.12);
      }

      .synapse-save-status-footer {
        display: flex;
        align-items: center;
        gap: 7px;
        margin-top: 8px;
      }

      .synapse-save-status-detail {
        overflow: hidden;
        min-width: 0;
        flex: 1;
        color: #5f5e5a;
        font-size: 11px;
        line-height: 15px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .synapse-save-status-action {
        display: none;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        padding: 0;
        background: transparent;
        color: #0c447c;
        font-size: 11px;
        font-weight: 700;
        text-decoration: none;
      }

      .synapse-save-status-countdown {
        flex-shrink: 0;
        color: #8a98a8;
        font-size: 10px;
        font-weight: 700;
        line-height: 14px;
      }

      .synapse-save-status-close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 26px;
        height: 26px;
        align-self: center;
        border: 0;
        border-radius: 999px;
        background: transparent;
        color: #8a98a8;
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
      }

      @keyframes synapse-save-status-in {
        from {
          opacity: 0;
          transform: translateY(10px) scale(0.98);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      @keyframes synapse-save-status-pulse {
        0%, 100% {
          opacity: 1;
          transform: scale(1);
        }
        50% {
          opacity: 0.58;
          transform: scale(0.86);
        }
      }

      @media (max-width: 640px) {
        .synapse-save-status {
          left: 16px;
          right: 16px;
          bottom: 16px;
          width: auto;
        }
      }
    `
  }
}

class PageSelectionSession {
  private selected = new Set<HTMLElement>()
  private hovered: HTMLElement | null = null
  private root: HTMLDivElement | null = null
  private styleElement: HTMLStyleElement | null = null
  private countElement: HTMLSpanElement | null = null
  private hintElement: HTMLSpanElement | null = null
  private readonly turndown: TurndownService
  private readonly turnSelectors = [
    "[data-message-author-role]",
    "[data-testid^='conversation-turn']",
    "[data-testid*='conversation-turn']",
    "model-response",
    "user-query",
    "message-content",
    ".ds-markdown--block",
    ".markdown",
    ".prose"
  ]
  private readonly blockSelectors = [
    "article",
    "[role='article']",
    "section",
    "pre",
    "blockquote",
    "table"
  ]
  private readonly fallbackSelectors = [
    "li",
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6"
  ]

  constructor(private options: ClipOptions) {
    this.turndown = new TurndownService({
      headingStyle: "atx",
      codeBlockStyle: "fenced"
    })
    this.turndown.use(gfm)
  }

  start() {
    this.injectStyles()
    this.renderToolbar()
    window.addEventListener("mousemove", this.handleMouseMove, true)
    window.addEventListener("click", this.handleClick, true)
    window.addEventListener("keydown", this.handleKeyDown, true)
  }

  destroy() {
    window.removeEventListener("mousemove", this.handleMouseMove, true)
    window.removeEventListener("click", this.handleClick, true)
    window.removeEventListener("keydown", this.handleKeyDown, true)
    this.hovered?.classList.remove("synapse-select-hover")
    this.selected.forEach((element) =>
      element.classList.remove("synapse-select-selected")
    )
    this.root?.remove()
    this.styleElement?.remove()
    if (activeSelection === this) activeSelection = null
  }

  private handleMouseMove = (event: MouseEvent) => {
    const candidate = this.findCandidate(event.target)
    if (candidate === this.hovered) return

    this.hovered?.classList.remove("synapse-select-hover")
    this.hovered = candidate
    if (candidate && !this.selected.has(candidate)) {
      candidate.classList.add("synapse-select-hover")
    }
  }

  private handleClick = (event: MouseEvent) => {
    if ((event.target as HTMLElement | null)?.closest?.("[data-synapse-selection-ui]")) {
      return
    }

    const candidate = this.findCandidate(event.target)
    if (!candidate) return

    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    this.toggleSelection(candidate)
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      this.destroy()
    }
  }

  private toggleSelection(element: HTMLElement) {
    if (this.selected.has(element)) {
      element.classList.remove("synapse-select-selected")
      this.selected.delete(element)
      if (this.hovered === element) {
        element.classList.add("synapse-select-hover")
      }
    } else {
      element.classList.remove("synapse-select-hover")
      element.classList.add("synapse-select-selected")
      this.selected.add(element)
    }
    this.updateToolbar()
  }

  private async saveSelection() {
    const elements = this.getSelectedElements()
    if (elements.length === 0) {
      this.setHint("先点选页面中要保存的内容")
      return
    }

    const markdown = this.extractMarkdown(elements)
    if (!markdown.trim()) {
      this.setHint("选中的内容为空，请重新选择")
      return
    }

    this.setHint("正在交给 Synapse 保存...")
    await chrome.runtime.sendMessage({
      type: "CLIP_SELECTED_CONTENT",
      scraperResult: {
        markdown,
        title: `${document.title} - 选中内容`,
        url: window.location.href,
        extractedAt: Date.now()
      },
      options: {
        ...this.options,
        mode: "selection"
      }
    })

    this.setHint("已开始保存，可在中台历史记录查看进度")
    window.setTimeout(() => this.destroy(), 1200)
  }

  private extractMarkdown(elements: HTMLElement[]): string {
    const container = document.createElement("div")
    elements.forEach((element, index) => {
      const clone = element.cloneNode(true) as HTMLElement
      this.cleanClone(clone)
      container.appendChild(clone)
      if (index < elements.length - 1) {
        container.appendChild(document.createElement("hr"))
      }
    })

    return this.turndown
      .turndown(container.innerHTML)
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  }

  private cleanClone(element: HTMLElement) {
    element
      .querySelectorAll(
        [
          "script",
          "style",
          "svg",
          "button",
          "input",
          "textarea",
          "select",
          "nav",
          "[aria-hidden='true']",
          "[data-synapse-selection-ui]"
        ].join(",")
      )
      .forEach((node) => node.remove())
    element.classList.remove("synapse-select-hover", "synapse-select-selected")
    element
      .querySelectorAll(".synapse-select-hover,.synapse-select-selected")
      .forEach((node) =>
        node.classList.remove("synapse-select-hover", "synapse-select-selected")
      )
  }

  private findCandidate(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof HTMLElement)) return null
    if (target.closest("[data-synapse-selection-ui]")) return null

    const turn = this.findSelectableByPriority(target, this.turnSelectors, {
      allowTall: true,
      minTextLength: 3
    })
    if (turn) return turn

    const block = this.findSelectableByPriority(target, this.blockSelectors, {
      maxHeightRatio: 1.6,
      minTextLength: 12
    })
    if (block) return block

    const fallback = this.findSelectableByPriority(
      target,
      this.fallbackSelectors,
      {
        minTextLength: 3
      }
    )
    if (fallback) return fallback

    let element: HTMLElement | null = target
    while (element && element !== document.body) {
      if (this.isSelectable(element)) return element
      element = element.parentElement
    }

    return null
  }

  private findSelectableByPriority(
    target: HTMLElement,
    selectors: string[],
    options: SelectableOptions = {}
  ): HTMLElement | null {
    for (const selector of selectors) {
      const candidate = target.closest<HTMLElement>(selector)
      if (candidate && this.isSelectable(candidate, options)) {
        return candidate
      }
    }

    return null
  }

  private isSelectable(
    element: HTMLElement,
    options: SelectableOptions = {}
  ): boolean {
    if (element.closest("[data-synapse-selection-ui]")) return false
    if (["HTML", "BODY", "SCRIPT", "STYLE"].includes(element.tagName)) {
      return false
    }

    const rect = element.getBoundingClientRect()
    if (rect.width < 40 || rect.height < 12) return false
    if (
      !options.allowTall &&
      rect.height > window.innerHeight * (options.maxHeightRatio ?? 0.92)
    ) {
      return false
    }

    return (
      (element.innerText || element.textContent || "").trim().length >=
      (options.minTextLength ?? 3)
    )
  }

  private getSelectedElements(): HTMLElement[] {
    return Array.from(this.selected)
      .filter(
        (element) =>
          !Array.from(this.selected).some(
            (other) => other !== element && other.contains(element)
          )
      )
      .sort((a, b) => {
        const position = a.compareDocumentPosition(b)
        return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
      })
  }

  private injectStyles() {
    this.styleElement = document.createElement("style")
    this.styleElement.textContent = `
      .synapse-select-hover {
        outline: 2px solid #378add !important;
        outline-offset: 3px !important;
        cursor: pointer !important;
        background-color: rgba(55, 138, 221, 0.08) !important;
      }

      .synapse-select-selected {
        outline: 3px solid #0c447c !important;
        outline-offset: 3px !important;
        background-color: rgba(55, 138, 221, 0.14) !important;
        cursor: pointer !important;
      }

      .synapse-selection-toolbar {
        position: fixed;
        left: 50%;
        bottom: 24px;
        z-index: 2147483647;
        display: flex;
        align-items: center;
        gap: 12px;
        width: min(560px, calc(100vw - 32px));
        transform: translateX(-50%);
        padding: 12px 14px;
        border: 1px solid rgba(4, 44, 83, 0.14);
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.94);
        box-shadow: 0 20px 50px rgba(4, 44, 83, 0.18);
        color: #2c2c2a;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        backdrop-filter: blur(18px);
      }

      .synapse-selection-toolbar strong {
        display: block;
        color: #042c53;
        font-size: 14px;
        line-height: 20px;
      }

      .synapse-selection-toolbar span {
        display: block;
        color: #5f5e5a;
        font-size: 12px;
        line-height: 18px;
      }

      .synapse-selection-toolbar-actions {
        display: flex;
        flex-shrink: 0;
        gap: 8px;
        margin-left: auto;
      }

      .synapse-selection-toolbar button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 0;
        border-radius: 10px;
        padding: 9px 12px;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
      }

      .synapse-selection-save {
        background: #0c447c;
        color: #ffffff;
      }

      .synapse-selection-cancel {
        background: rgba(4, 44, 83, 0.08);
        color: #042c53;
      }

      @media (max-width: 640px) {
        .synapse-selection-toolbar {
          align-items: stretch;
          flex-direction: column;
        }

        .synapse-selection-toolbar-actions {
          width: 100%;
          margin-left: 0;
        }

        .synapse-selection-toolbar button {
          flex: 1;
        }
      }
    `
    document.documentElement.appendChild(this.styleElement)
  }

  private renderToolbar() {
    this.root = document.createElement("div")
    this.root.className = "synapse-selection-toolbar"
    this.root.setAttribute("data-synapse-selection-ui", "true")

    const copy = document.createElement("div")
    copy.style.minWidth = "0"

    const title = document.createElement("strong")
    title.textContent = "选择要保存的内容"
    this.hintElement = document.createElement("span")
    this.countElement = document.createElement("span")
    copy.append(title, this.hintElement, this.countElement)

    const actions = document.createElement("div")
    actions.className = "synapse-selection-toolbar-actions"

    const cancelButton = document.createElement("button")
    cancelButton.type = "button"
    cancelButton.className = "synapse-selection-cancel"
    cancelButton.textContent = "取消"
    cancelButton.addEventListener("click", () => this.destroy())

    const saveButton = document.createElement("button")
    saveButton.type = "button"
    saveButton.className = "synapse-selection-save"
    saveButton.textContent = "保存选中"
    saveButton.addEventListener("click", () => {
      this.saveSelection().catch(() => this.setHint("保存启动失败，请重试"))
    })

    actions.append(cancelButton, saveButton)
    this.root.append(copy, actions)
    document.body.appendChild(this.root)
    this.updateToolbar()
  }

  private updateToolbar() {
    if (this.countElement) {
      this.countElement.textContent = `已选择 ${this.selected.size} 个内容块`
    }
    this.setHint("移动鼠标高亮内容，点击可多选，Esc 取消")
  }

  private setHint(message: string) {
    if (this.hintElement) {
      this.hintElement.textContent = message
    }
  }
}
