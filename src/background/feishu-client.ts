import {
  FEISHU_BASE_URL,
  FEISHU_BLOCK_BATCH_SIZE,
  FEISHU_OAUTH_SCOPES,
  TOKEN_EXPIRE_BUFFER
} from "~lib/constants"
import {
  buildDividerBlock,
  buildSummaryCalloutBlock,
  buildSummaryCalloutChildren
} from "~lib/feishu-insight-blocks"
import { markdownToFeishuBlocks } from "~lib/markdown-to-feishu"
import { getFeishuAuth, setFeishuAuth } from "~lib/storage"
import type { AppConfig, FeishuAuth } from "~types/config"
import type { ContentInsight } from "~types/content-insight"
import type { FeishuBlock } from "~types/feishu"
import type { ScraperAttachment } from "~types/messages"

type FeishuConfig = AppConfig["feishu"]
type FeishuMediaUploadResult = {
  file_token?: string
}
type SourceMetadata = {
  url?: string
  title?: string
}
type CreateDocumentOptions = {
  insight?: ContentInsight
  attachments?: ScraperAttachment[]
  source?: SourceMetadata
}
type MarkdownRoleSection = {
  kind: "normal" | "user"
  headingMarkdown?: string
  bodyMarkdown: string
}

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
    const url = new URL(`${FEISHU_BASE_URL}/open-apis/authen/v1/index`)
    url.searchParams.set("app_id", appId)
    url.searchParams.set("redirect_uri", redirectUri)
    url.searchParams.set("state", state)
    url.searchParams.set("scope", FEISHU_OAUTH_SCOPES.join(" "))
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
      scope?: string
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
    const grantedScopes = FeishuClient.parseScopeList(data.scope)

    if (
      grantedScopes.length > 0 &&
      !FeishuClient.hasDocumentWriteScopes(grantedScopes)
    ) {
      throw new Error(
        `飞书授权未包含文档写入权限。已授权：${grantedScopes.join("、")}；需要：${FEISHU_OAUTH_SCOPES.join("、")}。请确认应用已发布最新权限后重新授权。`
      )
    }

    const auth: FeishuAuth = {
      accessToken: data.access_token,
      accessTokenExpireAt: Date.now() + data.expires_in * 1000,
      refreshToken: data.refresh_token,
      refreshTokenExpireAt: Date.now() + data.refresh_expires_in * 1000,
      grantedScopes,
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
    markdown: string,
    options: CreateDocumentOptions = {}
  ): Promise<string> {
    const userToken = await this.ensureUserAccessToken()
    const normalizedTitle = FeishuClient.normalizeTitle(title)
    const normalizedFolderToken = FeishuClient.normalizeFolderToken(folderToken)
    const attachments = options.attachments ?? []

    const createRes = await this.feishuRequest<{
      document: { document_id: string; url?: string }
    }>("/open-apis/docx/v1/documents", {
      method: "POST",
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        ...(normalizedFolderToken
          ? { folder_token: normalizedFolderToken }
          : {}),
        title: normalizedTitle
      })
    })

    const documentId = createRes.document?.document_id
    const documentUrl =
      createRes.document?.url ?? FeishuClient.buildDocumentUrl(documentId)

    if (!documentId) {
      throw new Error("飞书返回的文档信息不完整")
    }

    const sourceBlocks = FeishuClient.buildSourceBlocks(options.source)

    if (sourceBlocks.length > 0) {
      await this.appendBlocks(userToken, documentId, documentId, sourceBlocks)
    }

    if (options.insight && FeishuClient.hasInsightContent(options.insight)) {
      await this.appendInsightBlocks(userToken, documentId, options.insight)
    }

    await this.appendMarkdownBlocks(userToken, documentId, markdown)

    if (attachments.length > 0) {
      await this.appendAttachments(userToken, documentId, attachments)
    }

    return documentUrl
  }

  private async appendInsightBlocks(
    userToken: string,
    documentId: string,
    insight: ContentInsight
  ): Promise<void> {
    const summaryChildren = buildSummaryCalloutChildren(insight)

    try {
      const [callout] = await this.appendBlocks(userToken, documentId, documentId, [
        buildSummaryCalloutBlock()
      ])
      const calloutBlockId = FeishuClient.readBlockId(callout)

      if (calloutBlockId) {
        await this.appendBlocks(
          userToken,
          documentId,
          calloutBlockId,
          summaryChildren
        )
      } else {
        await this.appendBlocks(userToken, documentId, documentId, summaryChildren)
      }
    } catch {
      await this.appendBlocks(userToken, documentId, documentId, summaryChildren)
    }

    await this.appendBlocks(userToken, documentId, documentId, [
      buildDividerBlock()
    ])
  }

  private async appendMarkdownBlocks(
    userToken: string,
    documentId: string,
    markdown: string
  ): Promise<void> {
    const sections = FeishuClient.splitMarkdownByUserSections(markdown)

    for (const section of sections) {
      if (section.kind === "user") {
        if (section.headingMarkdown) {
          await this.appendBlocks(
            userToken,
            documentId,
            documentId,
            markdownToFeishuBlocks(section.headingMarkdown)
          )
        }

        if (section.bodyMarkdown) {
          await this.appendUserQuestionBlocks(
            userToken,
            documentId,
            markdownToFeishuBlocks(section.bodyMarkdown)
          )
        }
      } else {
        await this.appendBlocks(
          userToken,
          documentId,
          documentId,
          markdownToFeishuBlocks(section.bodyMarkdown)
        )
      }
    }
  }

  private async appendUserQuestionBlocks(
    userToken: string,
    documentId: string,
    blocks: FeishuBlock[]
  ): Promise<void> {
    const styledBlocks = FeishuClient.applyTextElementStyle(blocks, {
      bold: true
    })

    try {
      const [callout] = await this.appendBlocks(userToken, documentId, documentId, [
        FeishuClient.buildUserQuestionCalloutBlock()
      ])
      const calloutBlockId = FeishuClient.readBlockId(callout)

      if (calloutBlockId) {
        await this.appendBlocks(userToken, documentId, calloutBlockId, styledBlocks)
      } else {
        await this.appendBlocks(userToken, documentId, documentId, styledBlocks)
      }
    } catch {
      await this.appendBlocks(userToken, documentId, documentId, styledBlocks)
    }
  }

  private async appendBlocks(
    userToken: string,
    documentId: string,
    parentBlockId: string,
    blocks: FeishuBlock[]
  ): Promise<FeishuBlock[]> {
    const createdBlocks: FeishuBlock[] = []

    for (let i = 0; i < blocks.length; i += FEISHU_BLOCK_BATCH_SIZE) {
      const batch = blocks.slice(i, i + FEISHU_BLOCK_BATCH_SIZE)
      const data = await this.feishuRequest<{ children?: FeishuBlock[] }>(
        `/open-apis/docx/v1/documents/${documentId}/blocks/${parentBlockId}/children?document_revision_id=-1`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${userToken}` },
          body: JSON.stringify({ children: batch, index: -1 })
        }
      )

      if (Array.isArray(data?.children)) {
        createdBlocks.push(...data.children)
      }
    }

    return createdBlocks
  }

  private async appendAttachments(
    userToken: string,
    documentId: string,
    attachments: ScraperAttachment[]
  ): Promise<void> {
    for (const attachment of attachments) {
      if (attachment.type === "image") {
        await this.appendImageAttachment(userToken, documentId, attachment)
      }
    }
  }

  private async appendImageAttachment(
    userToken: string,
    documentId: string,
    attachment: ScraperAttachment
  ): Promise<void> {
    const [imageBlock] = await this.appendBlocks(
      userToken,
      documentId,
      documentId,
      [{ block_type: 27, image: {} }]
    )
    const imageBlockId = FeishuClient.readBlockId(imageBlock)

    if (!imageBlockId) {
      throw new Error("飞书图片块创建失败：未返回 block_id")
    }

    const fileToken = await this.uploadDocxImage(
      userToken,
      imageBlockId,
      attachment
    )

    await this.feishuRequest(
      `/open-apis/docx/v1/documents/${documentId}/blocks/${imageBlockId}?document_revision_id=-1`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          replace_image: {
            token: fileToken
          }
        })
      }
    )
  }

  private async uploadDocxImage(
    userToken: string,
    imageBlockId: string,
    attachment: ScraperAttachment
  ): Promise<string> {
    const blob = FeishuClient.dataUrlToBlob(attachment.dataUrl, attachment.mimeType)

    if (blob.size === 0) {
      throw new Error("截图数据为空，无法上传到飞书")
    }

    const form = new FormData()
    form.append("file_name", attachment.fileName)
    form.append("parent_type", "docx_image")
    form.append("parent_node", imageBlockId)
    form.append("size", String(blob.size))
    form.append("file", blob, attachment.fileName)

    const data = await this.feishuFormRequest<FeishuMediaUploadResult>(
      "/open-apis/drive/v1/medias/upload_all",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${userToken}` },
        body: form
      }
    )

    if (!data.file_token) {
      throw new Error("飞书图片上传失败：未返回 file_token")
    }

    return data.file_token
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

      if (
        auth.grantedScopes &&
        auth.grantedScopes.length > 0 &&
        !FeishuClient.hasDocumentWriteScopes(auth.grantedScopes)
      ) {
        return {
          ok: false,
          message: `当前飞书授权缺少文档写入权限，请断开后重新连接飞书账号。已授权：${auth.grantedScopes.join("、")}`
        }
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
      scope?: string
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

    const refreshedScopes = FeishuClient.parseScopeList(data.scope)
    const newAuth: FeishuAuth = {
      accessToken: data.access_token,
      accessTokenExpireAt: Date.now() + data.expires_in * 1000,
      refreshToken: data.refresh_token,
      refreshTokenExpireAt: Date.now() + data.refresh_expires_in * 1000,
      grantedScopes:
        refreshedScopes.length > 0 ? refreshedScopes : auth.grantedScopes,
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

  private async feishuFormRequest<T>(
    path: string,
    init: RequestInit,
    options?: { rootResponse?: boolean }
  ): Promise<T> {
    const response = await fetch(`${FEISHU_BASE_URL}${path}`, init)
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

  private static hasInsightContent(insight: ContentInsight): boolean {
    return Boolean(
      insight.summary.trim() ||
        insight.keyPoints.some((item) => item.trim())
    )
  }

  private static readBlockId(block?: FeishuBlock): string | null {
    const blockId = block?.block_id
    return typeof blockId === "string" && blockId ? blockId : null
  }

  private static dataUrlToBlob(dataUrl: string, fallbackMimeType: string): Blob {
    const separatorIndex = dataUrl.indexOf(",")
    if (separatorIndex < 0) {
      throw new Error("截图数据格式不正确")
    }

    const metadata = dataUrl.slice(0, separatorIndex)
    const payload = dataUrl.slice(separatorIndex + 1)
    const mimeType =
      metadata.match(/^data:([^;,]+)/)?.[1] || fallbackMimeType || "image/png"

    if (/;base64/i.test(metadata)) {
      const binary = atob(payload)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
      }
      return new Blob([bytes], { type: mimeType })
    }

    return new Blob([decodeURIComponent(payload)], { type: mimeType })
  }

  private static buildSourceBlocks(source?: SourceMetadata): FeishuBlock[] {
    const url = source?.url?.trim()
    if (!url) return []

    const elements = [
      FeishuClient.buildTextElement("来源 URL：", { bold: true }),
      FeishuClient.buildTextElement(
        url,
        FeishuClient.isHttpUrl(url) ? { link: { url } } : {}
      )
    ]

    return [
      {
        block_type: 2,
        text: {
          elements,
          style: {}
        }
      },
      buildDividerBlock()
    ]
  }

  private static buildUserQuestionCalloutBlock(): FeishuBlock {
    return {
      block_type: 19,
      callout: {
        background_color: 5,
        border_color: 5
      }
    }
  }

  private static splitMarkdownByUserSections(
    markdown: string
  ): MarkdownRoleSection[] {
    const sections: MarkdownRoleSection[] = []
    const lines = markdown.split("\n")
    let currentKind: MarkdownRoleSection["kind"] = "normal"
    let currentLines: string[] = []

    const flush = () => {
      const section = FeishuClient.buildRoleSection(currentKind, currentLines)
      if (section) sections.push(section)
    }

    for (const line of lines) {
      const role = FeishuClient.readRoleHeading(line)
      if (role) {
        flush()
        currentKind = role
        currentLines = [line]
      } else {
        currentLines.push(line)
      }
    }

    flush()

    return sections.length > 0
      ? sections
      : [{ kind: "normal", bodyMarkdown: markdown }]
  }

  private static readRoleHeading(
    line: string
  ): MarkdownRoleSection["kind"] | null {
    const match = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*$/)
    if (!match) return null

    const label = FeishuClient.stripInlineMarkdown(match[1]).toLowerCase()
    if (/🤖|回答|assistant|gemini|claude|deepseek|\bai\b/.test(label)) {
      return "normal"
    }
    if (/🤔|👤|用户|提问|\buser\b/.test(label)) {
      return "user"
    }

    return null
  }

  private static buildRoleSection(
    kind: MarkdownRoleSection["kind"],
    lines: string[]
  ): MarkdownRoleSection | null {
    const cleanedLines = [...lines]
    while (cleanedLines.length > 0 && !cleanedLines[0].trim()) {
      cleanedLines.shift()
    }

    if (cleanedLines.length === 0) return null

    if (kind === "user") {
      const [headingMarkdown, ...bodyLines] = cleanedLines
      const bodyMarkdown = FeishuClient.cleanRoleSectionMarkdown(
        bodyLines.join("\n"),
        kind
      )

      return {
        kind,
        headingMarkdown: headingMarkdown.trim(),
        bodyMarkdown
      }
    }

    const bodyMarkdown = FeishuClient.cleanRoleSectionMarkdown(
      cleanedLines.join("\n"),
      kind
    )

    return bodyMarkdown ? { kind, bodyMarkdown } : null
  }

  private static cleanRoleSectionMarkdown(
    markdown: string,
    kind: MarkdownRoleSection["kind"]
  ): string {
    let cleaned = markdown.trim()

    if (kind === "user") {
      cleaned = cleaned.replace(/(?:\n\s*-{3,}\s*)+$/g, "")
    }

    return cleaned.trim()
  }

  private static stripInlineMarkdown(text: string): string {
    return text
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .trim()
  }

  private static applyTextElementStyle(
    blocks: FeishuBlock[],
    style: Record<string, unknown>
  ): FeishuBlock[] {
    return blocks.map((block) =>
      FeishuClient.applyTextElementStyleDeep(block, style) as FeishuBlock
    )
  }

  private static applyTextElementStyleDeep(
    value: unknown,
    style: Record<string, unknown>
  ): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => FeishuClient.applyTextElementStyleDeep(item, style))
    }

    if (!value || typeof value !== "object") {
      return value
    }

    const object = value as Record<string, unknown>
    if (
      object.text_run &&
      typeof object.text_run === "object" &&
      !Array.isArray(object.text_run)
    ) {
      const textRun = object.text_run as Record<string, unknown>
      const currentStyle =
        textRun.text_element_style &&
        typeof textRun.text_element_style === "object" &&
        !Array.isArray(textRun.text_element_style)
          ? (textRun.text_element_style as Record<string, unknown>)
          : {}

      return {
        ...object,
        text_run: {
          ...textRun,
          text_element_style: {
            ...currentStyle,
            ...style
          }
        }
      }
    }

    return Object.fromEntries(
      Object.entries(object).map(([key, nested]) => [
        key,
        FeishuClient.applyTextElementStyleDeep(nested, style)
      ])
    )
  }

  private static buildTextElement(
    content: string,
    style: Record<string, unknown> = {}
  ) {
    return {
      text_run: {
        content,
        text_element_style: style
      }
    }
  }

  private static isHttpUrl(url: string): boolean {
    try {
      const protocol = new URL(url).protocol
      return protocol === "http:" || protocol === "https:"
    } catch {
      return false
    }
  }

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

      if (
        code === 99991679 ||
        (/Unauthorized/i.test(msg) && /privileges|用户授权/i.test(msg))
      ) {
        const scopes = FeishuClient.extractScopes(msg)
        const scopeText =
          scopes.length > 0 ? scopes.join("、") : FEISHU_OAUTH_SCOPES.join("、")
        return `当前飞书账号尚未授权文档权限：${scopeText}。请先在飞书开放平台为应用添加权限并发布版本，然后在扩展设置页断开并重新连接飞书账号。`
      }

      if (/field validation failed/i.test(msg)) {
        const violations = FeishuClient.readFieldViolations(p)
        if (violations.length > 0) {
          return `飞书接口字段校验失败：${violations.join("；")}`
        }
        return "飞书接口字段校验失败：请检查文档标题、Folder Token 或写入内容格式。"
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

  private static parseScopeList(scope?: string): string[] {
    if (!scope) return []
    return scope
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }

  private static hasDocumentWriteScopes(scopes: string[]): boolean {
    const scopeSet = new Set(scopes)
    return (
      scopeSet.has("docx:document") ||
      (scopeSet.has("docx:document:create") &&
        scopeSet.has("docx:document:write_only"))
    )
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

  private static readFieldViolations(
    payload: Record<string, unknown>
  ): string[] {
    const error = payload.error as Record<string, unknown> | undefined
    const candidates = [
      payload.field_violations,
      error?.field_violations,
      error?.details
    ]

    return candidates
      .flatMap((candidate) => (Array.isArray(candidate) ? candidate : []))
      .map((item) => {
        if (!item || typeof item !== "object") return null
        const violation = item as Record<string, unknown>
        const field =
          typeof violation.field === "string"
            ? violation.field
            : typeof violation.field_path === "string"
              ? violation.field_path
              : "字段"
        const description =
          typeof violation.description === "string"
            ? violation.description
            : typeof violation.message === "string"
              ? violation.message
              : "不符合飞书要求"
        return `${field} ${description}`
      })
      .filter((value): value is string => Boolean(value))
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

  private static normalizeTitle(title: string): string {
    const normalized = title.replace(/[\\/:*?"<>|]/g, "").trim()
    return normalized.slice(0, 800) || "未命名文档"
  }

  private static buildDocumentUrl(documentId?: string): string {
    return documentId ? `https://www.feishu.cn/docx/${documentId}` : ""
  }

  private static normalizeFolderToken(folderToken: string): string {
    const value = folderToken.trim()
    const match = value.match(/fld[a-zA-Z0-9_-]{8,}/)
    return match?.[0] ?? value
  }
}
