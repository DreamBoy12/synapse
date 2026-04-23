import {
  FEISHU_BASE_URL,
  FEISHU_BLOCK_BATCH_SIZE,
  TOKEN_EXPIRE_BUFFER
} from "~lib/constants"
import { markdownToFeishuBlocks } from "~lib/markdown-to-feishu"
import { getFeishuAuth, setFeishuAuth } from "~lib/storage"
import type { AppConfig, FeishuAuth } from "~types/config"

type FeishuConfig = AppConfig["feishu"]

/**
 * 飞书直连客户端 —— 无需后端服务，扩展 Service Worker 直接调用飞书 OpenAPI。
 *
 * 主要职责：
 * 1. 管理 app_access_token（应用级令牌）
 * 2. 管理 user_access_token（用户级令牌，含自动刷新）
 * 3. 创建飞书云文档并写入 Block 内容
 * 4. OAuth 授权流程（获取授权 URL、code 换 token）
 */
export class FeishuClient {
  private config: FeishuConfig

  /** app_access_token 缓存（内存级，Service Worker 生命周期内有效） */
  private static cachedAppToken: string | null = null
  private static cachedAppTokenExpireAt = 0

  constructor(config: FeishuConfig) {
    this.config = config
  }

  // ─── OAuth 授权流 ─────────────────────────────────────────

  /** 构造飞书 OAuth 授权页 URL */
  static buildAuthUrl(appId: string, redirectUri: string, state: string): string {
    const url = new URL(`${FEISHU_BASE_URL}/open-apis/authen/v1/authorize`)
    url.searchParams.set("app_id", appId)
    url.searchParams.set("redirect_uri", redirectUri)
    url.searchParams.set("state", state)
    return url.toString()
  }

  /** 用授权 code 换取用户 access_token，并存入 storage */
  async exchangeCodeForAuth(code: string): Promise<FeishuAuth> {
    const appAccessToken = await this.getAppAccessToken()

    const data = await this.feishuRequest<{
      access_token: string
      refresh_token: string
      expires_in: number
      refresh_expires_in: number
      name: string
      open_id: string
      tenant_key: string
    }>("/open-apis/authen/v1/oidc/access_token", {
      method: "POST",
      headers: { Authorization: `Bearer ${appAccessToken}` },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code
      })
    })

    const auth: FeishuAuth = {
      accessToken: data.access_token,
      accessTokenExpireAt: Date.now() + data.expires_in * 1000,
      refreshToken: data.refresh_token,
      refreshTokenExpireAt: Date.now() + data.refresh_expires_in * 1000,
      user: {
        name: data.name,
        openId: data.open_id,
        tenantKey: data.tenant_key
      }
    }

    await setFeishuAuth(auth)
    return auth
  }

  // ─── 文档操作 ──────────────────────────────────────────────

  /** 在指定文件夹下新建飞书云文档并写入 Markdown 内容 */
  async createDocument(
    folderToken: string,
    title: string,
    markdown: string
  ): Promise<string> {
    const userToken = await this.ensureUserAccessToken()

    const createRes = await this.feishuRequest<{
      document: { document_id: string; url: string }
    }>("/open-apis/docx/v1/documents", {
      method: "POST",
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ folder_token: folderToken, title })
    })

    const documentId = createRes.document?.document_id
    const documentUrl = createRes.document?.url

    if (!documentId || !documentUrl) {
      throw new Error("飞书返回的文档信息不完整")
    }

    const blocks = markdownToFeishuBlocks(markdown)

    for (let i = 0; i < blocks.length; i += FEISHU_BLOCK_BATCH_SIZE) {
      const batch = blocks.slice(i, i + FEISHU_BLOCK_BATCH_SIZE)
      await this.feishuRequest(
        `/open-apis/docx/v1/documents/${documentId}/blocks/${documentId}/children`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${userToken}` },
          body: JSON.stringify({ children: batch, index: -1 })
        }
      )
    }

    return documentUrl
  }

  // ─── 连接测试 ──────────────────────────────────────────────

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      if (!this.config.appId.trim() || !this.config.appSecret.trim()) {
        return { ok: false, message: "请先填写飞书 App ID 和 App Secret" }
      }

      const auth = await getFeishuAuth()
      if (!auth) {
        return { ok: false, message: "请先连接飞书账号" }
      }

      const userToken = await this.ensureUserAccessToken()

      // 调用获取登录用户信息接口来验证 token 有效性
      const userInfo = await this.feishuRequest<{
        name: string
        open_id: string
      }>("/open-apis/authen/v1/user_info", {
        method: "GET",
        headers: { Authorization: `Bearer ${userToken}` }
      })

      return {
        ok: true,
        message: `飞书账号已连接：${userInfo.name || auth.user.name}`
      }
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : "未知错误"
      }
    }
  }

  // ─── Token 管理（内部） ────────────────────────────────────

  /** 获取 app_access_token（应用级令牌），带内存缓存 */
  private async getAppAccessToken(): Promise<string> {
    if (
      FeishuClient.cachedAppToken &&
      Date.now() < FeishuClient.cachedAppTokenExpireAt - TOKEN_EXPIRE_BUFFER
    ) {
      return FeishuClient.cachedAppToken
    }

    if (!this.config.appId.trim() || !this.config.appSecret.trim()) {
      throw new Error("请先在设置页填写飞书 App ID 和 App Secret")
    }

    const payload = await this.feishuRequest<{
      app_access_token: string
      expire: number
    }>(
      "/open-apis/auth/v3/app_access_token/internal",
      {
        method: "POST",
        body: JSON.stringify({
          app_id: this.config.appId,
          app_secret: this.config.appSecret
        })
      },
      { rootResponse: true }
    )

    if (!payload.app_access_token || typeof payload.expire !== "number") {
      throw new Error("获取 app_access_token 失败")
    }

    FeishuClient.cachedAppToken = payload.app_access_token
    FeishuClient.cachedAppTokenExpireAt = Date.now() + payload.expire * 1000
    return FeishuClient.cachedAppToken
  }

  /** 确保 user_access_token 有效，过期则自动刷新 */
  private async ensureUserAccessToken(): Promise<string> {
    const auth = await getFeishuAuth()

    if (!auth) {
      throw new Error("请先在设置页连接飞书账号")
    }

    // token 仍有效
    if (
      auth.accessToken &&
      Date.now() < auth.accessTokenExpireAt - TOKEN_EXPIRE_BUFFER
    ) {
      return auth.accessToken
    }

    // refresh_token 也过期了
    if (!auth.refreshToken || Date.now() >= auth.refreshTokenExpireAt) {
      throw new Error("飞书授权已过期，请在设置页重新连接飞书账号")
    }

    // 用 refresh_token 刷新
    const appAccessToken = await this.getAppAccessToken()
    const data = await this.feishuRequest<{
      access_token: string
      refresh_token: string
      expires_in: number
      refresh_expires_in: number
      name: string
      open_id: string
      tenant_key: string
    }>("/open-apis/authen/v1/oidc/access_token", {
      method: "POST",
      headers: { Authorization: `Bearer ${appAccessToken}` },
      body: JSON.stringify({
        grant_type: "refresh_token",
        refresh_token: auth.refreshToken
      })
    })

    const newAuth: FeishuAuth = {
      accessToken: data.access_token,
      accessTokenExpireAt: Date.now() + data.expires_in * 1000,
      refreshToken: data.refresh_token,
      refreshTokenExpireAt: Date.now() + data.refresh_expires_in * 1000,
      user: {
        name: data.name || auth.user.name,
        openId: data.open_id || auth.user.openId,
        tenantKey: data.tenant_key || auth.user.tenantKey
      }
    }

    await setFeishuAuth(newAuth)
    return newAuth.accessToken
  }

  // ─── 飞书 API 请求封装 ─────────────────────────────────────

  private async feishuRequest<T>(
    path: string,
    init: RequestInit,
    options?: { rootResponse?: boolean }
  ): Promise<T> {
    const headers = new Headers(init.headers)
    headers.set("Content-Type", "application/json")

    const response = await fetch(`${FEISHU_BASE_URL}${path}`, {
      ...init,
      headers
    })

    const responseText = await response.text()
    const payload = FeishuClient.safeParse(responseText)

    if (!response.ok) {
      throw new Error(FeishuClient.formatError(payload, responseText))
    }

    if (!payload || typeof payload !== "object") {
      throw new Error(
        `飞书返回了不可解析的响应${FeishuClient.snippet(responseText)}`
      )
    }

    if ((payload as Record<string, unknown>).code !== 0) {
      throw new Error(FeishuClient.formatError(payload, responseText))
    }

    if (options?.rootResponse) {
      return payload as T
    }

    return (payload as Record<string, unknown>).data as T
  }

  // ─── 工具方法 ──────────────────────────────────────────────

  private static formatError(payload: unknown, rawText: string): string {
    if (payload && typeof payload === "object") {
      const p = payload as Record<string, unknown>
      const code = p.code
      const msg = typeof p.msg === "string" ? p.msg : ""

      if (
        code === 1770040 ||
        /no folder permission/i.test(msg) ||
        FeishuClient.readHelpDescriptions(p).some((item) =>
          item.includes("无权限在此文件夹下创建文档")
        )
      ) {
        return "当前用户对目标文件夹没有写入权限，请在飞书中确认目录权限或更换文件夹。"
      }

      if (/Access denied/i.test(msg) && /scope/i.test(msg)) {
        const scopes = FeishuClient.extractScopes(msg)
        if (scopes.length > 0) {
          return `飞书应用缺少必要权限：${scopes.join("、")}。请在飞书开放平台补齐权限并重新发布应用。`
        }
        return "飞书应用缺少必要权限，请在飞书开放平台补齐权限并重新发布应用。"
      }

      if (typeof msg === "string" && msg) {
        return `飞书接口报错：${msg}`
      }
    }

    return `飞书接口调用失败${FeishuClient.snippet(rawText)}`
  }

  private static extractScopes(message: string): string[] {
    const match = message.match(/\[([^\]]+)\]/)
    if (!match) return []
    return match[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  }

  private static readHelpDescriptions(
    payload: Record<string, unknown>
  ): string[] {
    const error = payload.error as Record<string, unknown> | undefined
    const helps = error?.helps
    if (!Array.isArray(helps)) return []
    return helps
      .map((item) =>
        item && typeof item === "object"
          ? (item as Record<string, string>).description
          : undefined
      )
      .filter((v): v is string => typeof v === "string")
  }

  private static safeParse(value: string): unknown {
    try {
      return JSON.parse(value)
    } catch {
      return null
    }
  }

  private static snippet(responseText: string): string {
    const normalized = responseText.replace(/\s+/g, " ").trim()
    if (!normalized) return ""
    return `, body=${normalized.slice(0, 120)}`
  }
}
