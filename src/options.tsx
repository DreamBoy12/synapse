import { useEffect, useState } from "react"
import type { LucideIcon } from "lucide-react"
import {
  AlertCircle,
  ArrowUpRight,
  Bot,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  FolderPlus,
  FolderTree,
  History,
  Home,
  KeyRound,
  Link2,
  Save,
  ScanText,
  ShieldCheck,
  Trash2
} from "lucide-react"

import { SynapseMark } from "~components/SynapseMark"
import { FEISHU_OAUTH_SCOPES } from "~lib/constants"
import { clearSaveHistory, getSaveHistory, storage } from "~lib/storage"
import {
  DEFAULT_CONFIG,
  normalizeAppConfig,
  STORAGE_KEYS,
  type AppConfig,
  type FeishuAuth
} from "~types/config"
import type { SaveHistoryRecord } from "~types/history"

import "./style.css"

const FEISHU_APP_CONSOLE_URL = "https://open.feishu.cn/app"
const BRAND_STORY =
  "Synapse 是你与 AI 之间的记忆桥梁——捕捉每一次有价值的对话，将它们编织成属于你自己的知识神经网络。"

type SettingsSection =
  | "home"
  | "history"
  | "llm"
  | "feishu"
  | "folders"
  | "capture"
type SavableSection = Exclude<SettingsSection, "home" | "history">

const SETTINGS_NAV: Array<{
  id: SettingsSection
  label: string
  description: string
  icon: LucideIcon
}> = [
  {
    id: "home",
    label: "主页",
    description: "品牌与配置概览",
    icon: Home
  },
  {
    id: "history",
    label: "历史记录",
    description: "保存结果与过程日志",
    icon: History
  },
  {
    id: "llm",
    label: "大模型",
    description: "模型接口与生成参数",
    icon: Bot
  },
  {
    id: "feishu",
    label: "飞书配置",
    description: "应用凭据与授权",
    icon: ShieldCheck
  },
  {
    id: "folders",
    label: "飞书文件夹管理",
    description: "收件箱与目标目录",
    icon: FolderTree
  },
  {
    id: "capture",
    label: "解析兜底策略",
    description: "保存内容与状态显示",
    icon: ScanText
  }
]

const SECTION_SAVE_LABEL: Record<SavableSection, string> = {
  llm: "保存大模型",
  feishu: "保存飞书配置",
  folders: "保存文件夹",
  capture: "保存解析策略"
}

function Options() {
  const [activeSection, setActiveSection] =
    useState<SettingsSection>("home")
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG)
  const [feishuAuth, setFeishuAuth] = useState<FeishuAuth | null>(null)
  const [historyRecords, setHistoryRecords] = useState<SaveHistoryRecord[]>([])
  const [savedSection, setSavedSection] = useState<SavableSection | null>(null)
  const [testResults, setTestResults] = useState<{
    llm?: { ok: boolean; message: string }
    feishu?: { ok: boolean; message: string }
  }>({})
  const [testing, setTesting] = useState<{ llm: boolean; feishu: boolean }>({
    llm: false,
    feishu: false
  })
  const [authorizingFeishu, setAuthorizingFeishu] = useState(false)
  const [newFolderName, setNewFolderName] = useState("")
  const [newFolderToken, setNewFolderToken] = useState("")
  const [copied, setCopied] = useState<string | null>(null)
  const feishuRedirectUrl = chrome.identity.getRedirectURL("feishu")
  const feishuSetupSteps = [
    {
      label: "应用凭据",
      done: Boolean(config.feishu.appId.trim() && config.feishu.appSecret.trim())
    },
    {
      label: "默认目录",
      done: Boolean(config.feishu.defaultInboxToken.trim())
    },
    {
      label: "账号授权",
      done: Boolean(feishuAuth)
    }
  ]

  useEffect(() => {
    storage.get<AppConfig>(STORAGE_KEYS.APP_CONFIG).then((stored) => {
      if (stored) {
        setConfig(normalizeAppConfig(stored))
      }
    })
    storage.get<FeishuAuth>(STORAGE_KEYS.FEISHU_AUTH).then((stored) => {
      if (stored) {
        setFeishuAuth(stored)
      }
    })
    getSaveHistory().then(setHistoryRecords)

    const storageListener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== "local") return
      const nextHistory = changes[STORAGE_KEYS.SAVE_HISTORY]?.newValue
      if (nextHistory) {
        setHistoryRecords(nextHistory as SaveHistoryRecord[])
      }
    }

    chrome.storage.onChanged.addListener(storageListener)
    return () => chrome.storage.onChanged.removeListener(storageListener)
  }, [])

  const saveSection = async (section: SavableSection) => {
    const stored = normalizeAppConfig(
      (await storage.get<AppConfig>(STORAGE_KEYS.APP_CONFIG)) ?? DEFAULT_CONFIG
    )
    const nextConfig = mergeSectionConfig(stored, config, section)

    await storage.set(STORAGE_KEYS.APP_CONFIG, nextConfig)
    setSavedSection(section)
    window.setTimeout(() => setSavedSection(null), 1800)
  }

  const updateLLM = (patch: Partial<AppConfig["llm"]>) => {
    setConfig((prev) => ({ ...prev, llm: { ...prev.llm, ...patch } }))
  }

  const updateFeishu = (patch: Partial<AppConfig["feishu"]>) => {
    setConfig((prev) => ({ ...prev, feishu: { ...prev.feishu, ...patch } }))
  }

  const updateScraper = (patch: Partial<AppConfig["scraper"]>) => {
    setConfig((prev) => ({ ...prev, scraper: { ...prev.scraper, ...patch } }))
  }

  const addFolder = () => {
    const folderToken = extractFolderToken(newFolderToken)
    if (!newFolderName.trim() || !folderToken) return

    updateFeishu({
      targetFolders: [
        ...config.feishu.targetFolders,
        { name: newFolderName.trim(), folderToken }
      ]
    })

    setNewFolderName("")
    setNewFolderToken("")
  }

  const removeFolder = (index: number) => {
    updateFeishu({
      targetFolders: config.feishu.targetFolders.filter((_, i) => i !== index)
    })
  }

  const testLLM = async () => {
    setTesting((prev) => ({ ...prev, llm: true }))
    const result = await chrome.runtime.sendMessage({
      type: "TEST_LLM_CONNECTION",
      config
    })
    setTestResults((prev) => ({ ...prev, llm: result }))
    setTesting((prev) => ({ ...prev, llm: false }))
  }

  const testFeishu = async () => {
    setTesting((prev) => ({ ...prev, feishu: true }))
    const result = await chrome.runtime.sendMessage({
      type: "TEST_FEISHU_CONNECTION",
      config
    })
    setTestResults((prev) => ({ ...prev, feishu: result }))
    setTesting((prev) => ({ ...prev, feishu: false }))
  }

  const copyValue = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value)
    setCopied(label)
    window.setTimeout(() => setCopied(null), 1600)
  }

  const handleInboxTokenChange = (value: string) => {
    updateFeishu({ defaultInboxToken: extractFolderToken(value) || value })
  }

  const connectFeishu = async () => {
    if (!config.feishu.appId.trim() || !config.feishu.appSecret.trim()) {
      setTestResults((prev) => ({
        ...prev,
        feishu: { ok: false, message: "请先填写飞书 App ID 和 App Secret" }
      }))
      return
    }

    await saveSection("feishu")

    setAuthorizingFeishu(true)
    const result = await chrome.runtime.sendMessage({
      type: "AUTH_FEISHU",
      config
    })

    if (result?.ok && result.user) {
      const auth = await storage.get<FeishuAuth>(STORAGE_KEYS.FEISHU_AUTH)
      setFeishuAuth(auth ?? null)
    }

    setTestResults((prev) => ({ ...prev, feishu: result }))
    setAuthorizingFeishu(false)
  }

  const disconnectFeishu = async () => {
    setAuthorizingFeishu(true)
    const result = await chrome.runtime.sendMessage({
      type: "DISCONNECT_FEISHU"
    })

    setFeishuAuth(null)
    setTestResults((prev) => ({ ...prev, feishu: result }))
    setAuthorizingFeishu(false)
  }

  const handleClearHistory = async () => {
    await clearSaveHistory()
    setHistoryRecords([])
  }

  const renderActivePanel = () => {
    switch (activeSection) {
      case "history":
        return (
          <HistoryPanel
            records={historyRecords}
            onClearHistory={handleClearHistory}
          />
        )

      case "llm":
        return (
          <SectionPanel
            icon={Bot}
            eyebrow="Model Center"
            title="大模型"
            description="配置用于标题、摘要和路由判断的 OpenAI Compatible 接口。"
            saveLabel={SECTION_SAVE_LABEL.llm}
            saved={savedSection === "llm"}
            onSave={() => saveSection("llm")}>
            <div className="form-surface space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Provider">
                  <select
                    value={config.llm.provider}
                    onChange={(e) =>
                      updateLLM({
                        provider: e.target.value as "openai" | "custom"
                      })
                    }
                    className="input-shell">
                    <option value="openai">OpenAI Compatible</option>
                    <option value="custom">Custom</option>
                  </select>
                </Field>

                <Field label="Model">
                  <input
                    type="text"
                    value={config.llm.model}
                    onChange={(e) => updateLLM({ model: e.target.value })}
                    placeholder="gpt-4o-mini"
                    className="input-shell"
                  />
                </Field>
              </div>

              <Field label="API Key">
                <div className="relative">
                  <KeyRound
                    size={16}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[color:var(--text-faint)]"
                  />
                  <input
                    type="password"
                    autoComplete="off"
                    value={config.llm.apiKey}
                    onChange={(e) => updateLLM({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="input-shell pl-11"
                  />
                </div>
              </Field>

              <Field label="Base URL">
                <div className="relative">
                  <Link2
                    size={16}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[color:var(--text-faint)]"
                  />
                  <input
                    type="url"
                    value={config.llm.baseUrl}
                    onChange={(e) => updateLLM({ baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="input-shell pl-11"
                  />
                </div>
              </Field>

              <div className="settings-subblock">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-[color:var(--text-subtle)]">
                    Temperature
                  </span>
                  <span className="status-chip status-chip-neutral">
                    {config.llm.temperature.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={config.llm.temperature}
                  onChange={(e) =>
                    updateLLM({ temperature: parseFloat(e.target.value) })
                  }
                  className="range-accent w-full"
                />
              </div>
            </div>

            <ActionRow
              label="连接测试"
              description="发送测试请求，确认接口、模型与鉴权信息是否可用。"
              buttonLabel="测试 LLM 连接"
              loading={testing.llm}
              result={testResults.llm}
              onClick={testLLM}
            />
          </SectionPanel>
        )

      case "feishu":
        return (
          <SectionPanel
            icon={ShieldCheck}
            eyebrow="Feishu App"
            title="飞书配置"
            description="完成自建应用凭据、OAuth 回调地址和用户授权。"
            saveLabel={SECTION_SAVE_LABEL.feishu}
            saved={savedSection === "feishu"}
            onSave={() => saveSection("feishu")}>
            <div className="quick-setup-panel">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="eyebrow-badge">Quick Setup</span>
                  <h3 className="mt-3 text-lg font-semibold text-[color:var(--text-main)]">
                    尽量少跳转的飞书接入流程
                  </h3>
                  <p className="muted-copy mt-2 text-sm leading-6">
                    创建企业自建应用后，复制权限和回调地址，填入 App ID / Secret，再完成账号授权。
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {feishuSetupSteps.map((step) => (
                    <span
                      key={step.label}
                      className={`status-chip ${
                        step.done
                          ? "status-chip-success"
                          : "status-chip-neutral"
                      }`}>
                      <Check size={13} />
                      {step.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <QuickAction
                  title="打开飞书应用"
                  description="新建或进入企业自建应用。"
                  actionLabel="打开控制台"
                  icon={ExternalLink}
                  onClick={() => window.open(FEISHU_APP_CONSOLE_URL)}
                />
                <QuickAction
                  title="复制权限"
                  description="添加权限后发布应用版本。"
                  actionLabel={copied === "scopes" ? "已复制" : "复制权限"}
                  icon={Copy}
                  onClick={() =>
                    copyValue("scopes", FEISHU_OAUTH_SCOPES.join("\n"))
                  }
                />
                <QuickAction
                  title="复制回调地址"
                  description="填入 OAuth Redirect URL。"
                  actionLabel={copied === "redirect" ? "已复制" : "复制地址"}
                  icon={Copy}
                  onClick={() => copyValue("redirect", feishuRedirectUrl)}
                />
              </div>
            </div>

            <div className="form-surface space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="飞书 App ID">
                  <div className="relative">
                    <KeyRound
                      size={16}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[color:var(--text-faint)]"
                    />
                    <input
                      type="text"
                      value={config.feishu.appId}
                      onChange={(e) =>
                        updateFeishu({ appId: e.target.value })
                      }
                      placeholder="cli_xxxxxxxxxxxxxxxxx"
                      className="input-shell pl-11"
                    />
                  </div>
                </Field>

                <Field label="飞书 App Secret">
                  <div className="relative">
                    <KeyRound
                      size={16}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[color:var(--text-faint)]"
                    />
                    <input
                      type="password"
                      autoComplete="off"
                      value={config.feishu.appSecret}
                      onChange={(e) =>
                        updateFeishu({ appSecret: e.target.value })
                      }
                      placeholder="飞书开放平台获取的 App Secret"
                      className="input-shell pl-11"
                    />
                  </div>
                </Field>
              </div>

              <Field label="当前扩展 Redirect URL">
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={feishuRedirectUrl}
                    className="input-shell cursor-text bg-white/65 text-[color:var(--text-faint)]"
                  />
                  <button
                    type="button"
                    onClick={() => copyValue("redirect", feishuRedirectUrl)}
                    className="secondary-button shrink-0 px-3">
                    <Copy size={15} />
                  </button>
                </div>
              </Field>
            </div>

            <div className="settings-subblock">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[color:var(--text-main)]">
                    当前授权状态
                  </p>
                  <p className="mt-1 text-sm text-[color:var(--text-subtle)]">
                    {feishuAuth
                      ? `已连接 ${feishuAuth.user.name}`
                      : "尚未连接飞书账号"}
                  </p>
                </div>
                {feishuAuth ? (
                  <span className="status-chip status-chip-success">
                    <Check size={14} />
                    已授权
                  </span>
                ) : (
                  <span className="status-chip status-chip-neutral">
                    <ChevronRight size={14} />
                    未授权
                  </span>
                )}
              </div>

              {feishuAuth && (
                <div className="mt-3 rounded-lg border border-[color:rgba(43,122,84,0.12)] bg-[color:rgba(43,122,84,0.08)] px-3 py-3 text-sm text-[color:var(--text-main)]">
                  {feishuAuth.user.name}
                  <span className="ml-2 font-mono text-xs text-[color:var(--text-faint)]">
                    {feishuAuth.user.openId}
                  </span>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  onClick={() => connectFeishu()}
                  disabled={authorizingFeishu}
                  className="primary-button">
                  <ShieldCheck size={16} />
                  {authorizingFeishu
                    ? "授权中..."
                    : feishuAuth
                      ? "保存并重新连接"
                      : "保存并连接飞书"}
                </button>
                <button
                  onClick={disconnectFeishu}
                  disabled={authorizingFeishu || !feishuAuth}
                  className="secondary-button">
                  断开连接
                </button>
              </div>
            </div>

            <ActionRow
              label="连通性检查"
              description="验证当前 App 凭据和飞书账号授权是否有效。"
              buttonLabel="测试飞书连接"
              loading={testing.feishu}
              result={testResults.feishu}
              onClick={testFeishu}
            />
          </SectionPanel>
        )

      case "folders":
        return (
          <SectionPanel
            icon={FolderTree}
            eyebrow="Knowledge Routing"
            title="飞书文件夹管理"
            description="维护默认收件箱和常用目标目录，让内容保存到正确位置。"
            saveLabel={SECTION_SAVE_LABEL.folders}
            saved={savedSection === "folders"}
            onSave={() => saveSection("folders")}>
            <div className="form-surface space-y-4">
              <Field label="默认收件箱链接或 Folder Token">
                <input
                  type="text"
                  value={config.feishu.defaultInboxToken}
                  onChange={(e) => handleInboxTokenChange(e.target.value)}
                  placeholder="粘贴飞书文件夹链接，或 fldcni7zIDbGpEiycJmXXXXXX"
                  className="input-shell"
                />
              </Field>
              <p className="info-note">
                未匹配到更合适的目标目录时，Synapse 会把文档保存到默认收件箱。这里支持直接粘贴飞书文件夹链接。
              </p>
            </div>

            <div className="space-y-3">
              {config.feishu.targetFolders.length > 0 ? (
                config.feishu.targetFolders.map((folder, index) => (
                  <div key={`${folder.folderToken}-${index}`} className="data-row">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[color:var(--text-main)]">
                        {folder.name}
                      </p>
                      <p className="mt-1 break-all font-mono text-xs text-[color:var(--text-faint)]">
                        {folder.folderToken}
                      </p>
                    </div>
                    <button
                      onClick={() => removeFolder(index)}
                      className="secondary-button shrink-0 px-3 py-2 text-sm">
                      删除
                    </button>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  还没有配置额外目标文件夹，当前会默认保存到飞书收件箱。
                </div>
              )}
            </div>

            <div className="form-surface">
              <div className="mb-4 flex items-center gap-2">
                <FolderPlus size={16} className="text-[color:var(--accent)]" />
                <p className="text-sm font-semibold text-[color:var(--text-main)]">
                  新增目标文件夹
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-[0.7fr_1fr_auto]">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="文件夹名称"
                  className="input-shell"
                />
                <input
                  type="text"
                  value={newFolderToken}
                  onChange={(e) => setNewFolderToken(e.target.value)}
                  placeholder="粘贴文件夹链接或 Folder Token"
                  className="input-shell"
                />
                <button onClick={addFolder} className="primary-button">
                  <FolderPlus size={16} />
                  添加
                </button>
              </div>
            </div>
          </SectionPanel>
        )

      case "capture":
        return (
          <SectionPanel
            icon={ScanText}
            eyebrow="Capture Policy"
            title="解析兜底策略"
            description="控制内容保真、摘要保存和运行状态显示。"
            saveLabel={SECTION_SAVE_LABEL.capture}
            saved={savedSection === "capture"}
            onSave={() => saveSection("capture")}>
            <div className="info-note">
              这些选项主要影响复杂对话页、长文本页和解析失败场景下的保真度。
            </div>

            <div className="space-y-3">
              <ToggleRow
                title="保存 AI 思考过程"
                description="适用于 DeepSeek R1 等会输出 reasoning 的场景。"
                checked={config.scraper.saveChatReasoning}
                onChange={(checked) =>
                  updateScraper({ saveChatReasoning: checked })
                }
              />
              <ToggleRow
                title="截图兜底"
                description="当正文解析失败时，允许用页面截图保底留存。"
                checked={config.scraper.fallbackToImage}
                onChange={(checked) =>
                  updateScraper({ fallbackToImage: checked })
                }
              />
              <ToggleRow
                title="保存摘要"
                description="开启后，会在飞书文档顶部写入大模型生成的重点总结。"
                checked={config.scraper.saveSummary}
                onChange={(checked) => updateScraper({ saveSummary: checked })}
              />
              <ToggleRow
                title="显示运行状态文字"
                description="开启后，Popup 会显示提取、整理和入库的详细状态说明。"
                checked={config.ui.showStatusText}
                onChange={(checked) =>
                  setConfig((prev) => ({
                    ...prev,
                    ui: { ...prev.ui, showStatusText: checked }
                  }))
                }
              />
            </div>
          </SectionPanel>
        )

      default:
        return (
          <HomePanel
            config={config}
            feishuAuth={feishuAuth}
            historyCount={historyRecords.length}
            setupSteps={feishuSetupSteps}
            onNavigate={setActiveSection}
          />
        )
    }
  }

  return (
    <main className="options-page min-h-screen">
      <div className="admin-shell">
        <aside className="admin-sidebar">
          <div className="admin-brand">
            <div className="admin-brand-mark">
              <SynapseMark size={30} />
            </div>
            <div>
              <p>Synapse</p>
              <span>Control Center</span>
            </div>
          </div>

          <nav className="admin-nav" aria-label="Synapse 设置栏目">
            {SETTINGS_NAV.map((item) => {
              const Icon = item.icon
              const active = activeSection === item.id

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`admin-nav-item ${
                    active ? "admin-nav-item-active" : ""
                  }`}>
                  <Icon size={18} />
                  <span>
                    <strong>{item.label}</strong>
                    <em>{item.description}</em>
                  </span>
                </button>
              )
            })}
          </nav>

          <div className="admin-sidebar-footer">
            <p className="section-title mb-3">Setup Status</p>
            <div className="space-y-2">
              {feishuSetupSteps.map((step) => (
                <span
                  key={step.label}
                  className={`status-chip ${
                    step.done ? "status-chip-success" : "status-chip-neutral"
                  }`}>
                  <Check size={13} />
                  {step.label}
                </span>
              ))}
            </div>
          </div>
        </aside>

        <section className="admin-main">{renderActivePanel()}</section>
      </div>
    </main>
  )
}

function HomePanel({
  config,
  feishuAuth,
  historyCount,
  setupSteps,
  onNavigate
}: {
  config: AppConfig
  feishuAuth: FeishuAuth | null
  historyCount: number
  setupSteps: Array<{ label: string; done: boolean }>
  onNavigate: (section: SettingsSection) => void
}) {
  return (
    <div className="home-workspace">
      <section className="home-hero-panel">
        <div className="home-hero-copy">
          <span className="home-badge">AI Native Knowledge Memory</span>
          <h1>Synapse</h1>
          <p className="home-slogan">每一次对话，都是思维的突触</p>
          <p className="home-story">{BRAND_STORY}</p>
          <div className="home-actions">
            <button
              type="button"
              onClick={() => onNavigate("feishu")}
              className="home-primary-button">
              开始配置飞书
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("llm")}
              className="home-secondary-button">
              配置大模型
            </button>
          </div>
        </div>

        <div className="home-orbit">
          <div className="home-orbit-mark">
            <SynapseMark size={122} />
          </div>
          <span className="orbit-label orbit-label-top">Capture</span>
          <span className="orbit-label orbit-label-right">Connect</span>
          <span className="orbit-label orbit-label-bottom">Compound</span>
        </div>
      </section>

      <section className="home-summary-grid">
        <HomePillar
          index="01"
          title="收集"
          subtitle="Capture"
          detail="从 AI 对话页捕捉有价值的问答、推理过程和网页正文。"
        />
        <HomePillar
          index="02"
          title="连接"
          subtitle="Connect"
          detail="用模型生成标题、摘要和路由判断，连接到合适的飞书目录。"
        />
        <HomePillar
          index="03"
          title="沉淀"
          subtitle="Compound"
          detail="把一次次对话变成可检索、可复用、持续增长的知识资产。"
        />
      </section>

      <section className="overview-panel">
        <div>
          <p className="section-title mb-2">Current Snapshot</p>
          <h2 className="text-xl font-semibold text-[color:var(--text-main)]">
            当前配置概览
          </h2>
        </div>
        <div className="overview-list">
          <MetricPill icon={Bot} label="模型" value={config.llm.model || "未设置"} />
          <MetricPill
            icon={ShieldCheck}
            label="飞书授权"
            value={feishuAuth ? "已连接" : "未连接"}
          />
          <MetricPill
            icon={FolderTree}
            label="目标目录"
            value={`${config.feishu.targetFolders.length} 个`}
          />
          <MetricPill
            icon={ScanText}
            label="摘要保存"
            value={config.scraper.saveSummary ? "已开启" : "已关闭"}
          />
          <MetricPill
            icon={History}
            label="历史记录"
            value={`${historyCount} 条`}
          />
        </div>
        <div className="setup-progress">
          {setupSteps.map((step) => (
            <span
              key={step.label}
              className={`status-chip ${
                step.done ? "status-chip-success" : "status-chip-neutral"
              }`}>
              <Check size={13} />
              {step.label}
            </span>
          ))}
        </div>
      </section>
    </div>
  )
}

function HistoryPanel({
  records,
  onClearHistory
}: {
  records: SaveHistoryRecord[]
  onClearHistory: () => void
}) {
  const successCount = records.filter((record) => record.status === "success").length
  const failedCount = records.filter((record) => record.status === "failed").length
  const runningCount = records.filter((record) => record.status === "running").length

  return (
    <section className="workspace-panel">
      <div className="workspace-header">
        <div className="workspace-heading">
          <div className="workspace-icon">
            <History size={20} />
          </div>
          <div>
            <p className="section-title mb-2">Save Audit</p>
            <h1>历史记录</h1>
            <p>
              查看每次保存的来源、飞书文档、过程配置、运行日志和最终状态。敏感密钥不会写入历史。
            </p>
          </div>
        </div>
        <div className="workspace-actions">
          <button
            type="button"
            onClick={onClearHistory}
            disabled={records.length === 0}
            className="secondary-button">
            <Trash2 size={15} />
            清空历史
          </button>
        </div>
      </div>

      <div className="workspace-content">
        <div className="history-stats">
          <MetricPill icon={FileText} label="全部" value={`${records.length} 条`} />
          <MetricPill icon={Check} label="成功" value={`${successCount} 条`} />
          <MetricPill icon={AlertCircle} label="失败" value={`${failedCount} 条`} />
          <MetricPill icon={History} label="进行中" value={`${runningCount} 条`} />
        </div>

        {records.length > 0 ? (
          <div className="history-list">
            {records.map((record) => (
              <article key={record.id} className="history-record">
                <div className="history-record-main">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`status-chip ${getHistoryStatusClass(record.status)}`}>
                        {getHistoryStatusLabel(record.status)}
                      </span>
                      <span className="history-time">
                        {formatDateTime(record.startedAt)}
                      </span>
                      <span className="history-time">
                        {formatDuration(record)}
                      </span>
                    </div>

                    <h3>{record.documentTitle || record.sourceTitle || "未命名保存记录"}</h3>

                    <div className="history-link-grid">
                      <HistoryLink
                        label="来源"
                        url={record.sourceUrl}
                        fallback={record.sourceTitle}
                      />
                      <HistoryLink
                        label="文档"
                        url={record.documentUrl}
                        fallback={
                          record.status === "success" ? "飞书未返回 URL" : "尚未生成"
                        }
                      />
                    </div>

                    {record.errorMessage && (
                      <p className="history-error">{record.errorMessage}</p>
                    )}
                  </div>
                </div>

                <details className="history-details">
                  <summary>查看配置和日志</summary>
                  <div className="history-detail-grid">
                    <div className="history-config">
                      <h4>保存配置</h4>
                      <dl>
                        <div>
                          <dt>保存范围</dt>
                          <dd>{getClipModeLabel(record.options.mode)}</dd>
                        </div>
                        <div>
                          <dt>保存策略</dt>
                          <dd>{record.options.smartSave === false ? "手动保存" : "智能保存"}</dd>
                        </div>
                        {record.options.smartSave === false && (
                          <>
                            <div>
                              <dt>手动文件名</dt>
                              <dd>{record.options.manualTitle || "未填写"}</dd>
                            </div>
                            <div>
                              <dt>手动目录</dt>
                              <dd>{record.options.manualFolderName || "未命名目录"}</dd>
                            </div>
                          </>
                        )}
                        <div>
                          <dt>模型</dt>
                          <dd>{record.config.llm.model || "未设置"}</dd>
                        </div>
                        <div>
                          <dt>Base URL</dt>
                          <dd>{record.config.llm.baseUrl || "未设置"}</dd>
                        </div>
                        <div>
                          <dt>Temperature</dt>
                          <dd>{record.config.llm.temperature.toFixed(1)}</dd>
                        </div>
                        <div>
                          <dt>默认目录</dt>
                          <dd>{record.config.feishu.defaultInboxToken || "未设置"}</dd>
                        </div>
                        <div>
                          <dt>目标目录</dt>
                          <dd>{record.config.feishu.targetFolders.length} 个</dd>
                        </div>
                        <div>
                          <dt>实际目录</dt>
                          <dd>{record.folderToken || "未确定"}</dd>
                        </div>
                        <div>
                          <dt>摘要</dt>
                          <dd>{record.config.scraper.saveSummary ? "保存" : "不保存"}</dd>
                        </div>
                        <div>
                          <dt>截图兜底</dt>
                          <dd>{record.config.scraper.fallbackToImage ? "开启" : "关闭"}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="history-log-panel">
                      <h4>过程日志</h4>
                      <ol>
                        {record.logs.map((log, index) => (
                          <li key={`${record.id}-${log.at}-${index}`}>
                            <time>{formatLogTime(log.at)}</time>
                            <span>{log.message}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </details>
              </article>
            ))}
          </div>
        ) : (
          <div className="history-empty">
            <FileText size={24} />
            <div>
              <p>暂无保存历史</p>
              <span>从 Popup 完成一次保存后，这里会显示来源、飞书文档和过程日志。</span>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function SectionPanel({
  icon: Icon,
  eyebrow,
  title,
  description,
  saveLabel,
  saved,
  onSave,
  children
}: {
  icon: LucideIcon
  eyebrow: string
  title: string
  description: string
  saveLabel: string
  saved: boolean
  onSave: () => void
  children: React.ReactNode
}) {
  return (
    <section className="workspace-panel">
      <div className="workspace-header">
        <div className="workspace-heading">
          <div className="workspace-icon">
            <Icon size={20} />
          </div>
          <div>
            <p className="section-title mb-2">{eyebrow}</p>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </div>
        <div className="workspace-actions">
          {saved && (
            <span className="status-chip status-chip-success">
              <Check size={14} />
              已保存
            </span>
          )}
          <button type="button" onClick={onSave} className="primary-button">
            <Save size={16} />
            {saveLabel}
          </button>
        </div>
      </div>

      <div className="workspace-content">{children}</div>
    </section>
  )
}

function Field({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-[color:var(--text-subtle)]">
        {label}
      </span>
      {children}
    </label>
  )
}

function ActionRow({
  label,
  description,
  buttonLabel,
  loading,
  result,
  onClick
}: {
  label: string
  description: string
  buttonLabel: string
  loading: boolean
  result?: { ok: boolean; message: string }
  onClick: () => void
}) {
  return (
    <div className="action-card">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm font-semibold text-[color:var(--text-main)]">
            {label}
          </p>
          <p className="muted-copy mt-1 text-sm leading-6">{description}</p>
        </div>
        <button onClick={onClick} disabled={loading} className="secondary-button">
          {loading ? "测试中..." : buttonLabel}
        </button>
      </div>

      {result && (
        <div
          className={`result-banner ${
            result.ok ? "result-banner-success" : "result-banner-danger"
          }`}>
          {result.ok ? <Check size={14} /> : <ShieldCheck size={14} />}
          {result.message}
        </div>
      )}
    </div>
  )
}

function ToggleRow({
  title,
  description,
  checked,
  onChange
}: {
  title: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="toggle-row cursor-pointer">
      <div>
        <p className="text-sm font-semibold text-[color:var(--text-main)]">
          {title}
        </p>
        <p className="muted-copy mt-1 text-sm leading-6">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="checkbox-accent h-4 w-4 shrink-0 rounded"
      />
    </label>
  )
}

function MetricPill({
  icon: Icon,
  label,
  value
}: {
  icon: LucideIcon
  label: string
  value: string
}) {
  return (
    <div className="metric-pill">
      <div className="metric-pill-icon">
        <Icon size={15} />
      </div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </div>
  )
}

function HistoryLink({
  label,
  url,
  fallback
}: {
  label: string
  url?: string
  fallback?: string
}) {
  const text = url ? getUrlLabel(url, fallback) : fallback || "无"

  if (!url) {
    return (
      <div className="history-link-item">
        <span>{label}</span>
        <p>{text}</p>
      </div>
    )
  }

  return (
    <div className="history-link-item">
      <span>{label}</span>
      <a href={url} target="_blank" rel="noopener noreferrer" title={url}>
        {text}
        <ArrowUpRight size={13} />
      </a>
    </div>
  )
}

function HomePillar({
  index,
  title,
  subtitle,
  detail
}: {
  index: string
  title: string
  subtitle: string
  detail: string
}) {
  return (
    <article className="home-pillar">
      <span>{index}</span>
      <div>
        <h3>{title}</h3>
        <p className="home-pillar-subtitle">{subtitle}</p>
        <p>{detail}</p>
      </div>
    </article>
  )
}

function QuickAction({
  title,
  description,
  actionLabel,
  icon: Icon,
  onClick
}: {
  title: string
  description: string
  actionLabel: string
  icon: LucideIcon
  onClick: () => void
}) {
  return (
    <div className="quick-action">
      <div className="flex items-start gap-3">
        <div className="quick-action-icon">
          <Icon size={16} />
        </div>
        <div>
          <p className="text-sm font-semibold text-[color:var(--text-main)]">
            {title}
          </p>
          <p className="muted-copy mt-1 text-xs leading-5">{description}</p>
        </div>
      </div>
      <button
        onClick={onClick}
        type="button"
        className="secondary-button mt-3 w-full px-3 py-2 text-xs">
        {actionLabel}
      </button>
    </div>
  )
}

function mergeSectionConfig(
  stored: AppConfig,
  draft: AppConfig,
  section: SavableSection
): AppConfig {
  switch (section) {
    case "llm":
      return {
        ...stored,
        llm: { ...draft.llm }
      }

    case "feishu":
      return {
        ...stored,
        feishu: {
          ...stored.feishu,
          appId: draft.feishu.appId,
          appSecret: draft.feishu.appSecret
        }
      }

    case "folders":
      return {
        ...stored,
        feishu: {
          ...stored.feishu,
          defaultInboxToken: draft.feishu.defaultInboxToken,
          targetFolders: [...draft.feishu.targetFolders]
        }
      }

    case "capture":
      return {
        ...stored,
        scraper: { ...draft.scraper },
        ui: { ...draft.ui }
      }
  }
}

function extractFolderToken(value: string): string {
  const trimmed = value.trim()
  const match = trimmed.match(/fld[a-zA-Z0-9_-]{8,}/)
  return match?.[0] ?? trimmed
}

function getHistoryStatusLabel(status: SaveHistoryRecord["status"]): string {
  if (status === "success") return "成功"
  if (status === "failed") return "失败"
  return "进行中"
}

function getHistoryStatusClass(status: SaveHistoryRecord["status"]): string {
  if (status === "success") return "status-chip-success"
  if (status === "failed") return "status-chip-danger"
  return "status-chip-neutral"
}

function getClipModeLabel(mode: SaveHistoryRecord["options"]["mode"]): string {
  if (mode === "latest") return "最新一轮"
  if (mode === "selection") return "手动选择"
  return "完整页面"
}

function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(timestamp))
}

function formatLogTime(timestamp: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(timestamp))
}

function formatDuration(record: SaveHistoryRecord): string {
  const end = record.completedAt ?? record.updatedAt
  const seconds = Math.max(0, Math.round((end - record.startedAt) / 1000))
  if (record.status === "running") return `已运行 ${seconds}s`
  return `耗时 ${seconds}s`
}

function getUrlLabel(url: string, fallback?: string): string {
  try {
    return fallback || new URL(url).hostname
  } catch {
    return fallback || url
  }
}

export default Options
