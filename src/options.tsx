import { useEffect, useState } from "react"
import {
  Bot,
  Check,
  ChevronRight,
  FolderPlus,
  FolderTree,
  KeyRound,
  Link2,
  Save,
  ScanText,
  ShieldCheck,
  SlidersHorizontal
} from "lucide-react"

import { storage } from "~lib/storage"
import {
  DEFAULT_CONFIG,
  STORAGE_KEYS,
  type AppConfig,
  type FeishuAuth
} from "~types/config"

import "./style.css"

function Options() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG)
  const [feishuAuth, setFeishuAuth] = useState<FeishuAuth | null>(null)
  const [saved, setSaved] = useState(false)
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
  const feishuRedirectUrl = chrome.identity.getRedirectURL("feishu")

  useEffect(() => {
    storage.get<AppConfig>(STORAGE_KEYS.APP_CONFIG).then((stored) => {
      if (stored) {
        setConfig(stored)
      }
    })
    storage.get<FeishuAuth>(STORAGE_KEYS.FEISHU_AUTH).then((stored) => {
      if (stored) {
        setFeishuAuth(stored)
      }
    })
  }, [])

  const handleSave = async () => {
    await storage.set(STORAGE_KEYS.APP_CONFIG, config)
    setSaved(true)
    window.setTimeout(() => setSaved(false), 2000)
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
    if (!newFolderName.trim() || !newFolderToken.trim()) return

    updateFeishu({
      targetFolders: [
        ...config.feishu.targetFolders,
        { name: newFolderName.trim(), folderToken: newFolderToken.trim() }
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

  const connectFeishu = async () => {
    if (!config.feishu.appId.trim() || !config.feishu.appSecret.trim()) {
      setTestResults((prev) => ({
        ...prev,
        feishu: { ok: false, message: "请先填写飞书 App ID 和 App Secret" }
      }))
      return
    }

    // 先保存当前配置，确保 background 能读到最新的 appId/appSecret
    await storage.set(STORAGE_KEYS.APP_CONFIG, config)

    setAuthorizingFeishu(true)
    const result = await chrome.runtime.sendMessage({
      type: "AUTH_FEISHU",
      config
    })

    if (result?.ok && result.user) {
      // 从 storage 重新读取 auth 状态（background 已写入）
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

  return (
    <main className="app-shell min-h-screen px-4 py-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-6xl">
        <section className="glass-panel-strong overflow-hidden rounded-[32px] p-6 md:p-8">
          <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <p className="section-title mb-3">Extension Control Center</p>
              <h1 className="display-title max-w-3xl text-4xl leading-[0.95] md:text-6xl">
                让剪藏配置像工作台一样清晰、可靠、可维护。
              </h1>
              <p className="muted-copy mt-4 max-w-2xl text-base leading-7">
                这里统一管理大模型、飞书连接、目标知识库和解析策略。整体布局按
                “先连接、再落库、再优化行为” 的顺序组织，减少配置时的来回跳转。
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <MetricPill
                  icon={Bot}
                  label="LLM"
                  value={config.llm.model || "未设置模型"}
                />
                <MetricPill
                  icon={FolderTree}
                  label="目标文件夹"
                  value={`${config.feishu.targetFolders.length} 个`}
                />
                <MetricPill
                  icon={ShieldCheck}
                  label="默认收件箱"
                  value={
                    config.feishu.defaultInboxToken ? "已配置" : "待补充"
                  }
                />
              </div>
            </div>

            <div className="metric-strip">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="section-title mb-3">Quick Guide</p>
                  <p className="text-lg font-semibold text-[color:var(--text-main)]">
                    先完成连接，再做路由与兜底。
                  </p>
                </div>
                <span className="eyebrow-badge">BYOK Ready</span>
              </div>

              <div className="mt-4 space-y-3">
                <GuideItem
                  title="1. 连接模型"
                  detail="填入 OpenAI Compatible 接口、密钥和模型名称。"
                />
                <GuideItem
                  title="2. 连接飞书"
                  detail="填入自建飞书应用的 App ID / Secret，完成 OAuth 授权，再填写默认收件箱 Token。"
                />
                <GuideItem
                  title="3. 设定收纳规则"
                  detail="添加常用目标文件夹，再选择需要的解析兜底策略。"
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button onClick={handleSave} className="primary-button">
                  <Save size={16} />
                  保存全部配置
                </button>
                {saved && (
                  <span className="status-chip status-chip-success">
                    <Check size={14} />
                    配置已保存
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-6">
            <ConfigSection
              icon={Bot}
              eyebrow="Model Setup"
              title="大模型配置"
              description="为内容理解与摘要生成提供稳定的模型入口。">
              <div className="form-surface space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="eyebrow-badge">Inference Pipeline</span>
                  <p className="text-sm text-[color:var(--text-subtle)]">
                    建议先用低温度稳定输出，再逐步调整风格与创造性。
                  </p>
                </div>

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

                <div className="rounded-[22px] bg-white/45 px-4 py-4">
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
            </ConfigSection>

            <ConfigSection
              icon={ShieldCheck}
              eyebrow="Feishu Setup"
              title="飞书连接配置"
              description="填写自建飞书应用凭据，完成 OAuth 授权后即可直接写入个人飞书云文档。">
              <div className="form-surface space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="eyebrow-badge">Direct API</span>
                  <p className="text-sm text-[color:var(--text-subtle)]">
                    无需部署后端服务，扩展直连飞书 OpenAPI。
                  </p>
                </div>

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

                <Field label="当前扩展 Redirect URL">
                  <input
                    type="text"
                    readOnly
                    value={feishuRedirectUrl}
                    className="input-shell cursor-text bg-white/65 text-[color:var(--text-faint)]"
                  />
                </Field>

                <Field label="默认收件箱 Folder Token">
                  <input
                    type="text"
                    value={config.feishu.defaultInboxToken}
                    onChange={(e) =>
                      updateFeishu({ defaultInboxToken: e.target.value })
                    }
                    placeholder="fldcni7zIDbGpEiycJmXXXXXX"
                    className="input-shell"
                  />
                </Field>

                <div className="rounded-[22px] bg-white/45 px-4 py-4">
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
                    <div className="mt-3 rounded-[18px] border border-[color:rgba(43,122,84,0.12)] bg-[color:rgba(43,122,84,0.08)] px-3 py-3 text-sm text-[color:var(--text-main)]">
                      {feishuAuth.user.name}
                      <span className="ml-2 font-mono text-xs text-[color:var(--text-faint)]">
                        {feishuAuth.user.openId}
                      </span>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      onClick={connectFeishu}
                      disabled={authorizingFeishu}
                      className="primary-button">
                      {authorizingFeishu
                        ? "授权中..."
                        : feishuAuth
                          ? "重新连接飞书"
                          : "连接飞书账号"}
                    </button>
                    <button
                      onClick={disconnectFeishu}
                      disabled={
                        authorizingFeishu || !feishuAuth
                      }
                      className="secondary-button">
                      断开连接
                    </button>
                  </div>
                </div>
              </div>

              <ActionRow
                label="连通性检查"
                description="验证后端会话与飞书授权是否有效。"
                buttonLabel="测试飞书连接"
                loading={testing.feishu}
                result={testResults.feishu}
                onClick={testFeishu}
              />
            </ConfigSection>
          </div>

          <div className="space-y-6">
            <ConfigSection
              icon={FolderTree}
              eyebrow="Knowledge Routing"
              title="目标文件夹管理"
              description="常用知识库目录可以预先登记，便于后续扩展路由策略。">
              <div className="info-note">
                这里维护的是可复用的飞书目录清单。后续如果增加自动分类或 AI
                路由，可以直接复用这些目标位点。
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
                  <div className="rounded-[24px] border border-dashed border-[color:rgba(110,84,64,0.16)] px-4 py-6 text-sm text-[color:var(--text-subtle)]">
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
                <div className="space-y-3">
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
                    placeholder="Folder Token"
                    className="input-shell"
                  />
                  <button onClick={addFolder} className="primary-button w-full">
                    <FolderPlus size={16} />
                    添加文件夹
                  </button>
                </div>
              </div>
            </ConfigSection>

            <ConfigSection
              icon={ScanText}
              eyebrow="Capture Behavior"
              title="解析与兜底策略"
              description="控制特殊页面的抓取行为，让产出更加完整、鲁棒。">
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
              </div>
            </ConfigSection>

            <section className="glass-panel-strong rounded-[28px] p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="section-title mb-2">Save Checkpoint</p>
                  <h3 className="text-xl font-semibold text-[color:var(--text-main)]">
                    完成设置后记得保存
                  </h3>
                  <p className="muted-copy mt-2 text-sm leading-6">
                    所有修改只会在点击保存后写入扩展本地存储，建议在完成模型和飞书校验后统一提交。
                  </p>
                </div>
                <SlidersHorizontal
                  size={18}
                  className="mt-1 shrink-0 text-[color:var(--accent)]"
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button onClick={handleSave} className="primary-button">
                  <Save size={16} />
                  保存当前配置
                </button>
                {saved ? (
                  <span className="status-chip status-chip-success">
                    <Check size={14} />
                    已写入本地存储
                  </span>
                ) : (
                  <span className="status-chip status-chip-neutral">
                    <ChevronRight size={14} />
                    修改尚未保存
                  </span>
                )}
              </div>
            </section>
          </div>
        </section>
      </div>
    </main>
  )
}

function ConfigSection({
  icon: Icon,
  eyebrow,
  title,
  description,
  children
}: {
  icon: typeof Bot
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section className="glass-panel-strong rounded-[28px] p-5 md:p-6">
      <div className="mb-5 flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[color:rgba(201,107,59,0.12)] text-[color:var(--accent)]">
          <Icon size={20} />
        </div>
        <div>
          <p className="section-title mb-2">{eyebrow}</p>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-[color:var(--text-main)]">
            {title}
          </h2>
          <p className="muted-copy mt-2 text-sm leading-6">{description}</p>
        </div>
      </div>
      <div className="space-y-4">{children}</div>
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
  icon: typeof Bot
  label: string
  value: string
}) {
  return (
    <div className="inline-flex items-center gap-3 rounded-full border border-[color:rgba(110,84,64,0.1)] bg-white/45 px-4 py-3">
      <div className="rounded-full bg-[color:rgba(201,107,59,0.12)] p-2 text-[color:var(--accent)]">
        <Icon size={15} />
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-[0.22em] text-[color:var(--text-faint)]">
          {label}
        </p>
        <p className="text-sm font-semibold text-[color:var(--text-main)]">
          {value}
        </p>
      </div>
    </div>
  )
}

function GuideItem({
  title,
  detail
}: {
  title: string
  detail: string
}) {
  return (
    <div className="data-row">
      <div>
        <p className="text-sm font-semibold text-[color:var(--text-main)]">
          {title}
        </p>
        <p className="muted-copy mt-1 text-sm leading-6">{detail}</p>
      </div>
      <ChevronRight
        size={16}
        className="mt-1 shrink-0 text-[color:var(--text-faint)]"
      />
    </div>
  )
}

export default Options
