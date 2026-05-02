import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  ArrowUpRight,
  Clock3,
  FileText,
  FolderTree,
  Loader2,
  Send,
  Settings2,
  Sparkles
} from "lucide-react"

import { SynapseMark } from "~components/SynapseMark"
import { storage } from "~lib/storage"
import {
  DEFAULT_CONFIG,
  normalizeAppConfig,
  STORAGE_KEYS,
  type AppConfig
} from "~types/config"
import type { OrchestratorStatus } from "~types/messages"

import "./style.css"

const STAGE_LABELS: Record<string, string> = {
  extracting: "正在提取页面",
  routing: "正在整理摘要",
  saving: "正在写入飞书",
  done: "已保存",
  error: "保存失败"
}

const MODE_LABELS = {
  full: "全量",
  latest: "最新",
  selection: "选择"
} as const

type FolderOption = {
  name: string
  folderToken: string
}

function Popup() {
  const [status, setStatus] = useState<OrchestratorStatus | null>(null)
  const [mode, setMode] =
    useState<"full" | "latest" | "selection">("latest")
  const [smartSave, setSmartSave] = useState(true)
  const [manualTitle, setManualTitle] = useState("")
  const [manualFolderToken, setManualFolderToken] = useState("")
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG)

  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const previousHtml = {
      height: html.style.height,
      minHeight: html.style.minHeight,
      overflow: html.style.overflow
    }
    const previousBody = {
      height: body.style.height,
      minHeight: body.style.minHeight,
      overflow: body.style.overflow,
      width: body.style.width
    }

    html.style.height = "auto"
    html.style.minHeight = "0"
    html.style.overflow = "hidden"
    body.style.height = "auto"
    body.style.minHeight = "0"
    body.style.overflow = "hidden"
    body.style.width = "320px"

    return () => {
      html.style.height = previousHtml.height
      html.style.minHeight = previousHtml.minHeight
      html.style.overflow = previousHtml.overflow
      body.style.height = previousBody.height
      body.style.minHeight = previousBody.minHeight
      body.style.overflow = previousBody.overflow
      body.style.width = previousBody.width
    }
  }, [])

  useEffect(() => {
    storage
      .get<AppConfig>(STORAGE_KEYS.APP_CONFIG)
      .then((stored) => setConfig(normalizeAppConfig(stored)))

    const storageListener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== "local") return
      const nextConfig = changes[STORAGE_KEYS.APP_CONFIG]?.newValue
      if (nextConfig) {
        setConfig(normalizeAppConfig(nextConfig as AppConfig))
      }
    }

    chrome.storage.onChanged.addListener(storageListener)
    return () => chrome.storage.onChanged.removeListener(storageListener)
  }, [])

  useEffect(() => {
    chrome.tabs
      .query({
        active: true,
        currentWindow: true
      })
      .then(([tab]) => {
        if (tab?.title) {
          setManualTitle((prev) => prev || tab.title || "")
        }
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const listener = (message: { type: string; status: OrchestratorStatus }) => {
      if (message.type === "STATUS") {
        setStatus(message.status)
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }, [])

  const folderOptions = useMemo(() => {
    const options: FolderOption[] = []
    const inboxToken = config.feishu.defaultInboxToken.trim()
    if (inboxToken) {
      options.push({
        name: "默认收件箱",
        folderToken: inboxToken
      })
    }

    config.feishu.targetFolders.forEach((folder) => {
      const folderToken = folder.folderToken.trim()
      if (
        folderToken &&
        !options.some((item) => item.folderToken === folderToken)
      ) {
        options.push({ name: folder.name, folderToken })
      }
    })

    return options
  }, [config.feishu.defaultInboxToken, config.feishu.targetFolders])

  useEffect(() => {
    if (!manualFolderToken && folderOptions[0]?.folderToken) {
      setManualFolderToken(folderOptions[0].folderToken)
    }
  }, [folderOptions, manualFolderToken])

  const handleClip = async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    })

    if (!tab?.id) {
      setStatus({ stage: "error", message: "未找到当前标签页" })
      return
    }
    const selectedFolder = folderOptions.find(
      (folder) => folder.folderToken === manualFolderToken
    )
    const resolvedManualTitle = manualTitle.trim()

    if (!smartSave && !manualFolderToken.trim()) {
      setStatus({ stage: "error", message: "请先选择保存文件夹" })
      return
    }

    if (!smartSave && !resolvedManualTitle) {
      setStatus({ stage: "error", message: "请先填写文件名" })
      return
    }

    const clipOptions = {
      mode,
      smartSave,
      manualTitle: smartSave ? undefined : resolvedManualTitle,
      manualFolderToken: smartSave ? undefined : manualFolderToken,
      manualFolderName: smartSave ? undefined : selectedFolder?.name
    }

    if (mode === "selection") {
      try {
        await chrome.tabs.sendMessage(tab.id, {
          type: "START_SELECTION",
          options: clipOptions
        })
        window.close()
      } catch {
        setStatus({
          stage: "error",
          message: "无法进入选择模式，请刷新页面后重试"
        })
      }
      return
    }

    try {
      await chrome.runtime.sendMessage({
        type: "CLIP",
        tabId: tab.id,
        options: clipOptions
      })
      window.close()
    } catch {
      setStatus({
        stage: "error",
        message: "保存启动失败，请重试"
      })
    }
  }

  const handleOpenOptions = () => {
    chrome.runtime.openOptionsPage()
  }

  const isProcessing =
    status?.stage === "extracting" ||
    status?.stage === "routing" ||
    status?.stage === "saving"
  const showStatusText = config.ui.showStatusText
  const saveSummary = config.scraper.saveSummary

  const updateSaveSummary = async (checked: boolean) => {
    const nextConfig = normalizeAppConfig({
      ...config,
      scraper: {
        ...config.scraper,
        saveSummary: checked
      }
    })
    setConfig(nextConfig)
    await storage.set(STORAGE_KEYS.APP_CONFIG, nextConfig)
  }

  const stageTone = useMemo(() => {
    if (!status) return "status-chip-neutral"
    if (status.stage === "done") return "status-chip-success"
    if (status.stage === "error") return "status-chip-danger"
    return "status-chip-neutral"
  }, [status])

  return (
    <div className="popup-shell app-shell w-[320px] overflow-hidden">
      <div className="relative bg-[color:var(--bg-panel-strong)] p-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="brand-mark h-9 w-9">
              <SynapseMark size={27} />
            </div>
            <div className="min-w-0">
              <p className="section-title mb-0.5">Synapse</p>
              <p className="max-w-[210px] text-[11px] font-medium leading-4 text-[color:var(--text-subtle)]">
                Every conversation, a new connection in your second brain.
              </p>
            </div>
          </div>

          <button
            onClick={handleOpenOptions}
            className="secondary-button h-9 w-9 shrink-0 rounded-full p-0"
            aria-label="打开设置">
            <Settings2 size={17} />
          </button>
        </div>

        <div className="mb-2 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[color:var(--text-main)]">
              保存范围
            </p>
            <p className="mt-0.5 text-xs text-[color:var(--text-faint)]">
              {mode === "latest"
                ? "只保存最近一轮"
                : mode === "full"
                  ? "保存完整页面内容"
                  : "点选页面上的内容块"}
            </p>
          </div>
          <span className="status-chip status-chip-neutral whitespace-nowrap">
            <Clock3 size={13} />
            10-20 秒
          </span>
        </div>

        <div className="segment grid w-full grid-cols-3">
          {(["latest", "full", "selection"] as const).map((item) => (
            <button
              key={item}
              onClick={() => setMode(item)}
              className={`segment-option ${mode === item ? "segment-option-active" : ""}`}>
              {MODE_LABELS[item]}
            </button>
          ))}
        </div>

        <label className="popup-toggle-row mt-2">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={15} className="shrink-0 text-[color:var(--accent)]" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[color:var(--text-main)]">
                智能保存
              </p>
              <p className="truncate text-xs text-[color:var(--text-faint)]">
                {smartSave ? "自动命名和选择目录" : "手动填写文件名和目录"}
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={smartSave}
            onChange={(event) => setSmartSave(event.target.checked)}
            className="checkbox-accent h-4 w-4 shrink-0 rounded"
          />
        </label>

        {!smartSave && (
          <div className="popup-manual-panel">
            <label>
              <span>
                <FolderTree size={13} />
                保存文件夹
              </span>
              <select
                value={manualFolderToken}
                onChange={(event) => setManualFolderToken(event.target.value)}
                className="input-shell">
                {folderOptions.length > 0 ? (
                  folderOptions.map((folder) => (
                    <option key={folder.folderToken} value={folder.folderToken}>
                      {folder.name}
                    </option>
                  ))
                ) : (
                  <option value="">请先在中台配置文件夹</option>
                )}
              </select>
            </label>

            <label>
              <span>
                <FileText size={13} />
                文件名
              </span>
              <input
                type="text"
                value={manualTitle}
                onChange={(event) => setManualTitle(event.target.value)}
                placeholder="输入飞书文档名称"
                className="input-shell"
              />
            </label>
          </div>
        )}

        <label className="popup-toggle-row mt-2">
          <div>
            <p className="text-sm font-semibold text-[color:var(--text-main)]">
              保存摘要
            </p>
            <p className="truncate text-xs text-[color:var(--text-faint)]">
              {saveSummary ? "写入顶部重点总结" : "只保存原文内容"}
            </p>
          </div>
          <input
            type="checkbox"
            checked={saveSummary}
            onChange={(event) => updateSaveSummary(event.target.checked)}
            className="checkbox-accent h-4 w-4 shrink-0 rounded"
          />
        </label>

        <button
          onClick={handleClip}
          disabled={isProcessing}
          className="primary-button mt-3 w-full">
          {isProcessing ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              {status ? STAGE_LABELS[status.stage] : "处理中"}
            </>
          ) : (
            <>
              <Send size={16} />
              {mode === "selection" ? "选择内容" : "保存"}
            </>
          )}
        </button>

        {status && (
          <div className="mt-2 flex items-center justify-between gap-3">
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

            {status.stage === "done" && status.url && (
              <a
                href={status.url}
                target="_blank"
                rel="noopener noreferrer"
                className="secondary-button px-3 py-2 text-xs">
                打开
                <ArrowUpRight size={13} />
              </a>
            )}
          </div>
        )}

        {showStatusText && <StatusText status={status} />}

        {!showStatusText && status?.stage === "error" && (
          <p className="mt-2 text-sm leading-6 text-[color:var(--danger)]">
            {status.message || "请检查当前页面、网络状态或配置是否完整。"}
          </p>
        )}
      </div>
    </div>
  )
}

function StatusText({ status }: { status: OrchestratorStatus | null }) {
  if (!status) {
    return (
      <p className="mt-3 border-t border-[color:var(--line-soft)] pt-3 text-xs leading-5 text-[color:var(--text-subtle)]">
        当前页面会被提取、命名并写入飞书。可在设置中关闭这段运行说明。
      </p>
    )
  }

  if (status.stage === "done") {
    return (
      <p className="mt-3 border-t border-[color:var(--line-soft)] pt-3 text-xs leading-5 text-[color:var(--success)]">
        文档已生成，可前往飞书查看。
      </p>
    )
  }

  if (status.stage === "error") {
    return (
      <p className="mt-3 border-t border-[color:var(--line-soft)] pt-3 text-xs leading-5 text-[color:var(--danger)]">
        {status.message || "请检查当前页面、网络状态或配置是否完整。"}
      </p>
    )
  }

  return (
    <p className="mt-3 border-t border-[color:var(--line-soft)] pt-3 text-xs leading-5 text-[color:var(--text-subtle)]">
      正在完成页面抽取、AI 整理与飞书入库。
    </p>
  )
}

export default Popup
