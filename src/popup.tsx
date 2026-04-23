import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  ArrowUpRight,
  Clock3,
  Loader2,
  ScanSearch,
  Send,
  Settings2,
  Sparkles
} from "lucide-react"

import type { OrchestratorStatus } from "~types/messages"

import "./style.css"

const STAGE_LABELS: Record<string, string> = {
  extracting: "提取页面内容",
  routing: "调用 AI 生成结构化摘要",
  saving: "同步到飞书知识库",
  done: "已保存到飞书",
  error: "处理失败"
}

const MODE_COPY = {
  full: {
    title: "完整归档",
    description: "保留上下文、引用与正文结构，适合长期沉淀。"
  },
  latest: {
    title: "最新一轮",
    description: "只抓取最近一次对话或结果，适合快速回收。"
  }
}

const PIPELINE = [
  { key: "extracting", label: "抓取", icon: ScanSearch },
  { key: "routing", label: "理解", icon: Sparkles },
  { key: "saving", label: "入库", icon: Send }
] as const

function Popup() {
  const [status, setStatus] = useState<OrchestratorStatus | null>(null)
  const [mode, setMode] = useState<"full" | "latest">("full")

  useEffect(() => {
    const listener = (message: { type: string; status: OrchestratorStatus }) => {
      if (message.type === "STATUS") {
        setStatus(message.status)
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }, [])

  const handleClip = async () => {
    setStatus({ stage: "extracting" })

    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    })

    if (!tab?.id) return

    chrome.runtime.sendMessage({
      type: "CLIP",
      tabId: tab.id,
      options: { mode }
    })
  }

  const handleOpenOptions = () => {
    chrome.runtime.openOptionsPage()
  }

  const isProcessing =
    status?.stage === "extracting" ||
    status?.stage === "routing" ||
    status?.stage === "saving"

  const currentMode = MODE_COPY[mode]

  const stageTone = useMemo(() => {
    if (!status) return "status-chip-neutral"
    if (status.stage === "done") return "status-chip-success"
    if (status.stage === "error") return "status-chip-danger"
    return "status-chip-neutral"
  }, [status])

  return (
    <div className="app-shell w-[380px] overflow-hidden rounded-[28px]">
      <div className="glass-panel-strong relative p-5">
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/55 to-transparent" />

        <div className="relative">
          <div className="mb-5 flex items-start justify-between">
            <div>
              <p className="section-title mb-2">Web To Feishu Clipper</p>
              <h1 className="display-title text-[28px] leading-[1.02]">
                AI 剪藏助手
              </h1>
              <p className="muted-copy mt-2 text-sm leading-6">
                把当前页面整理成可回看的飞书知识卡片。
              </p>
            </div>

            <button
              onClick={handleOpenOptions}
              className="secondary-button h-11 w-11 rounded-full p-0"
              aria-label="打开设置">
              <Settings2 size={18} />
            </button>
          </div>

          <div className="glass-panel rounded-[24px] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="section-title mb-2">保存策略</p>
                <h2 className="text-lg font-semibold text-[color:var(--text-main)]">
                  {currentMode.title}
                </h2>
              </div>
              <span className="status-chip status-chip-neutral whitespace-nowrap">
                <Clock3 size={14} />
                约 10-20 秒
              </span>
            </div>

            <p className="muted-copy mt-3 text-sm leading-6">
              {currentMode.description}
            </p>

            <div className="segment mt-4 grid w-full grid-cols-2">
              <button
                onClick={() => setMode("full")}
                className={`segment-option ${mode === "full" ? "segment-option-active" : ""}`}>
                全量保存
              </button>
              <button
                onClick={() => setMode("latest")}
                className={`segment-option ${mode === "latest" ? "segment-option-active" : ""}`}>
                仅最新一轮
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {PIPELINE.map((step) => {
              const Icon = step.icon
              const active = status?.stage === step.key
              const completed =
                status?.stage === "done" ||
                (status?.stage === "saving" &&
                  (step.key === "extracting" || step.key === "routing")) ||
                (status?.stage === "routing" && step.key === "extracting")

              return (
                <div
                  key={step.key}
                  className={`rounded-[22px] border px-3 py-3 transition-all ${
                    active
                      ? "border-[color:rgba(201,107,59,0.28)] bg-[color:rgba(201,107,59,0.12)]"
                      : completed
                        ? "border-[color:rgba(43,122,84,0.16)] bg-[color:rgba(43,122,84,0.1)]"
                        : "border-[color:rgba(110,84,64,0.08)] bg-white/35"
                  }`}>
                  <div className="flex items-center gap-2 text-sm font-medium text-[color:var(--text-main)]">
                    <Icon size={15} />
                    {step.label}
                  </div>
                </div>
              )
            })}
          </div>

          <button
            onClick={handleClip}
            disabled={isProcessing}
            className="primary-button mt-4 w-full">
            {isProcessing ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                正在处理中
              </>
            ) : (
              <>
                <Send size={16} />
                保存到飞书
              </>
            )}
          </button>

          <div className="panel-divider mt-5 border-t pt-4">
            <div className="flex items-center justify-between gap-3">
              <p className="section-title">运行状态</p>
              {status && (
                <span className={`status-chip ${stageTone}`}>
                  {status.stage === "error" ? (
                    <AlertCircle size={14} />
                  ) : status.stage === "done" ? (
                    <Sparkles size={14} />
                  ) : (
                    <Loader2
                      size={14}
                      className={isProcessing ? "animate-spin" : ""}
                    />
                  )}
                  {STAGE_LABELS[status.stage] || status.stage}
                </span>
              )}
            </div>

            {!status && (
              <p className="muted-copy mt-3 text-sm leading-6">
                选择保存策略后开始剪藏。当前页面会被提取、总结并自动写入飞书。
              </p>
            )}

            {status && (
              <div className="mt-3 rounded-[22px] border border-[color:rgba(110,84,64,0.08)] bg-white/45 p-4">
                <p className="text-sm font-medium text-[color:var(--text-main)]">
                  {STAGE_LABELS[status.stage] || status.stage}
                </p>

                {status.stage !== "error" && status.stage !== "done" && (
                  <p className="muted-copy mt-2 text-sm leading-6">
                    正在完成页面抽取、AI 整理与飞书入库，过程中无需停留在当前页面。
                  </p>
                )}

                {status.stage === "done" && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-sm text-[color:var(--success)]">
                      文档已生成，可立即前往飞书查看。
                    </p>
                    {status.url && (
                      <a
                        href={status.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="secondary-button px-3 py-2 text-sm">
                        打开文档
                        <ArrowUpRight size={14} />
                      </a>
                    )}
                  </div>
                )}

                {status.stage === "error" && (
                  <p className="mt-2 text-sm leading-6 text-[color:var(--danger)]">
                    {status.message || "请检查当前页面、网络状态或配置是否完整。"}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Popup
