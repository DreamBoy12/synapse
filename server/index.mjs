import http from "node:http"
import crypto from "node:crypto"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  FEISHU_BLOCK_BATCH_SIZE,
  markdownToFeishuBlocks
} from "./lib/markdown-to-feishu.mjs"
import { JsonSessionStore } from "./lib/session-store.mjs"

const FEISHU_BASE_URL = "https://open.feishu.cn"
const TOKEN_EXPIRE_BUFFER = 60_000
const PORT = Number(process.env.PORT || 8787)
const FEISHU_APP_ID = process.env.FEISHU_APP_ID?.trim()
const FEISHU_APP_SECRET = process.env.FEISHU_APP_SECRET?.trim()
const FEISHU_OAUTH_SCOPES = [
  "docx:document",
  "docx:document:create",
  "docx:document:write_only",
  "offline_access"
]

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const sessionStore = new JsonSessionStore(
  path.join(__dirname, "data", "sessions.json")
)

let cachedAppAccessToken = null
let cachedAppAccessExpireAt = 0

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

const server = http.createServer(async (request, response) => {
  setCorsHeaders(response)

  if (request.method === "OPTIONS") {
    response.writeHead(204)
    response.end()
    return
  }

  try {
    const url = new URL(request.url || "/", `http://${request.headers.host}`)

    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { ok: true })
      return
    }

    if (request.method === "GET" && url.pathname === "/api/feishu/oauth/url") {
      assertFeishuEnv()
      const redirectUri = url.searchParams.get("redirect_uri")?.trim()
      if (!redirectUri) {
        throw new HttpError(400, "缺少 redirect_uri")
      }

      const authUrl = new URL(`${FEISHU_BASE_URL}/open-apis/authen/v1/index`)
      authUrl.searchParams.set("redirect_uri", redirectUri)
      authUrl.searchParams.set("app_id", FEISHU_APP_ID)
      authUrl.searchParams.set("scope", FEISHU_OAUTH_SCOPES.join(" "))

      const state = url.searchParams.get("state")?.trim()
      if (state) {
        authUrl.searchParams.set("state", state)
      }

      sendJson(response, 200, { authUrl: authUrl.toString() })
      return
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/feishu/oauth/exchange"
    ) {
      assertFeishuEnv()
      const body = await readJsonBody(request)
      const code = body.code?.trim()
      if (!code) {
        throw new HttpError(400, "缺少授权 code")
      }

      const session = await exchangeCodeForSession(code)
      const sessionToken = crypto.randomUUID()
      await sessionStore.set(sessionToken, session)

      sendJson(response, 200, {
        sessionToken,
        user: session.user
      })
      return
    }

    if (request.method === "POST" && url.pathname === "/api/feishu/oauth/disconnect") {
      const sessionToken = readSessionToken(request)
      await sessionStore.delete(sessionToken)
      sendJson(response, 200, { ok: true, message: "飞书账号已断开" })
      return
    }

    if (request.method === "POST" && url.pathname === "/api/feishu/test-connection") {
      const session = await requireAuthorizedSession(request)
      if (
        session.grantedScopes &&
        session.grantedScopes.length > 0 &&
        !hasDocumentWriteScopes(session.grantedScopes)
      ) {
        throw new HttpError(
          403,
          `当前飞书授权缺少文档写入权限，请断开后重新连接飞书账号。已授权：${session.grantedScopes.join("、")}`
        )
      }

      sendJson(response, 200, {
        message: `飞书账号已连接：${session.user.name}`,
        user: session.user
      })
      return
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/feishu/create-document"
    ) {
      const body = await readJsonBody(request)
      const folderToken = body.folderToken?.trim()
      const title = body.title?.trim()
      const markdown = typeof body.markdown === "string" ? body.markdown : ""

      if (!folderToken) {
        throw new HttpError(400, "缺少目标 Folder Token")
      }

      if (!title) {
        throw new HttpError(400, "缺少文档标题")
      }

      const session = await requireAuthorizedSession(request)
      const url = await createDocumentForUser(session, folderToken, title, markdown)
      sendJson(response, 200, { url })
      return
    }

    throw new HttpError(404, "接口不存在")
  } catch (error) {
    const statusCode =
      error instanceof HttpError
        ? error.statusCode
        : error instanceof Error && "statusCode" in error
          ? Number(error.statusCode)
          : 500

    const message =
      error instanceof Error ? error.message : "服务端发生未知错误"

    sendJson(response, statusCode, { message })
  }
})

server.listen(PORT, () => {
  console.log(`[feishu-server] listening on http://localhost:${PORT}`)
})

function assertFeishuEnv() {
  if (!FEISHU_APP_ID || !FEISHU_APP_SECRET) {
    throw new HttpError(
      500,
      "服务端缺少 FEISHU_APP_ID / FEISHU_APP_SECRET 环境变量"
    )
  }
}

async function exchangeCodeForSession(code) {
  const appAccessToken = await getAppAccessToken()
  const tokenData = await feishuRequest(
    "/open-apis/authen/v1/access_token",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${appAccessToken}`
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code
      })
    },
    { withEnvelopeData: true }
  )
  const grantedScopes = parseScopeList(tokenData.scope)
  if (grantedScopes.length > 0 && !hasDocumentWriteScopes(grantedScopes)) {
    throw new HttpError(
      403,
      `飞书授权未包含文档写入权限。已授权：${grantedScopes.join("、")}；需要：${FEISHU_OAUTH_SCOPES.join("、")}。请确认应用已发布最新权限后重新授权。`
    )
  }

  return createSessionFromTokenPayload(tokenData)
}

async function requireAuthorizedSession(request) {
  const sessionToken = readSessionToken(request)
  const session = await sessionStore.get(sessionToken)

  if (!session) {
    throw new HttpError(401, "飞书会话不存在，请重新连接飞书账号")
  }

  const refreshedSession = await ensureUserAccessToken(session)
  await sessionStore.set(sessionToken, refreshedSession)
  return refreshedSession
}

function readSessionToken(request) {
  const authorization = request.headers.authorization || ""
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  const sessionToken = match?.[1]?.trim()

  if (!sessionToken) {
    throw new HttpError(401, "缺少飞书会话，请重新连接飞书账号")
  }

  return sessionToken
}

async function ensureUserAccessToken(session) {
  if (
    session.accessToken &&
    Date.now() < session.accessTokenExpireAt - TOKEN_EXPIRE_BUFFER
  ) {
    return session
  }

  if (!session.refreshToken || Date.now() >= session.refreshTokenExpireAt) {
    throw new HttpError(401, "飞书授权已过期，请重新连接飞书账号")
  }

  const appAccessToken = await getAppAccessToken()
  const tokenData = await feishuRequest(
    "/open-apis/authen/v1/refresh_access_token",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${appAccessToken}`
      },
      body: JSON.stringify({
        grant_type: "refresh_token",
        client_id: FEISHU_APP_ID,
        client_secret: FEISHU_APP_SECRET,
        refresh_token: session.refreshToken
      })
    },
    { withEnvelopeData: true }
  )

  const refreshedSession = createSessionFromTokenPayload(tokenData)

  return {
    ...session,
    ...refreshedSession,
    grantedScopes:
      refreshedSession.grantedScopes.length > 0
        ? refreshedSession.grantedScopes
        : session.grantedScopes,
    createdAt: session.createdAt
  }
}

function createSessionFromTokenPayload(tokenData) {
  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    accessTokenExpireAt: Date.now() + tokenData.expires_in * 1000,
    refreshTokenExpireAt: Date.now() + tokenData.refresh_expires_in * 1000,
    grantedScopes: parseScopeList(tokenData.scope),
    user: {
      name: tokenData.name,
      openId: tokenData.open_id,
      tenantKey: tokenData.tenant_key
    },
    updatedAt: Date.now(),
    createdAt: Date.now()
  }
}

async function getAppAccessToken() {
  assertFeishuEnv()

  if (
    cachedAppAccessToken &&
    Date.now() < cachedAppAccessExpireAt - TOKEN_EXPIRE_BUFFER
  ) {
    return cachedAppAccessToken
  }

  const payload = await feishuRequest(
    "/open-apis/auth/v3/app_access_token/internal",
    {
      method: "POST",
      body: JSON.stringify({
        app_id: FEISHU_APP_ID,
        app_secret: FEISHU_APP_SECRET
      })
    },
    { responseDataPath: "root" }
  )

  if (!payload.app_access_token || typeof payload.expire !== "number") {
    throw new HttpError(502, "服务端未能获取 app_access_token")
  }

  cachedAppAccessToken = payload.app_access_token
  cachedAppAccessExpireAt = Date.now() + payload.expire * 1000
  return cachedAppAccessToken
}

async function createDocumentForUser(session, folderToken, title, markdown) {
  const normalizedTitle = normalizeTitle(title)
  const normalizedFolderToken = normalizeFolderToken(folderToken)
  const createRes = await feishuRequest(
    "/open-apis/docx/v1/documents",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`
      },
      body: JSON.stringify({
        ...(normalizedFolderToken
          ? { folder_token: normalizedFolderToken }
          : {}),
        title: normalizedTitle
      })
    },
    { withEnvelopeData: true }
  )

  const documentId = createRes.document?.document_id
  const documentUrl = createRes.document?.url ?? buildDocumentUrl(documentId)

  if (!documentId) {
    throw new HttpError(502, "飞书返回的文档信息不完整")
  }

  const blocks = markdownToFeishuBlocks(markdown)

  for (let i = 0; i < blocks.length; i += FEISHU_BLOCK_BATCH_SIZE) {
    const batch = blocks.slice(i, i + FEISHU_BLOCK_BATCH_SIZE)
    await feishuRequest(
      `/open-apis/docx/v1/documents/${documentId}/blocks/${documentId}/children?document_revision_id=-1`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`
        },
        body: JSON.stringify({
          children: batch,
          index: -1
        })
      },
      { withEnvelopeData: true }
    )
  }

  return documentUrl
}

async function feishuRequest(
  path,
  init,
  options = {
    withEnvelopeData: false,
    responseDataPath: "data"
  }
) {
  const headers = new Headers(init.headers || {})
  headers.set("Content-Type", "application/json")

  const response = await fetch(`${FEISHU_BASE_URL}${path}`, {
    ...init,
    headers
  })

  const responseText = await response.text()
  const payload = safeJsonParse(responseText)

  if (!response.ok) {
    throw new HttpError(response.status, formatFeishuError(payload, responseText))
  }

  if (!payload || typeof payload !== "object") {
    throw new HttpError(502, `飞书返回了不可解析响应${snippet(responseText)}`)
  }

  if (payload.code !== 0) {
    throw new HttpError(400, formatFeishuError(payload, responseText))
  }

  if (options.responseDataPath === "root") {
    return payload
  }

  if (options.withEnvelopeData) {
    return payload.data
  }

  return payload
}

function formatFeishuError(payload, rawText) {
  if (payload && typeof payload === "object") {
    const code = payload.code
    const msg = typeof payload.msg === "string" ? payload.msg : ""

    if (
      code === 1770040 ||
      /no folder permission/i.test(msg) ||
      readHelpDescriptions(payload).some((item) =>
        item.includes("无权限在此文件夹下创建文档")
      )
    ) {
      return "当前用户对目标 Folder Token 对应的目录没有写入权限，请换用自己可编辑的文件夹或先在飞书中确认目录权限。"
    }

    if (/Access denied/i.test(msg) && /scope/i.test(msg)) {
      const scopes = extractScopes(msg)
      if (scopes.length > 0) {
        return `服务端飞书应用缺少必要权限：${scopes.join("、")}。请在飞书开放平台补齐权限并重新发布应用。`
      }

      return "服务端飞书应用缺少必要权限，请在飞书开放平台补齐权限并重新发布应用。"
    }

    if (
      code === 99991679 ||
      (/Unauthorized/i.test(msg) && /privileges|用户授权/i.test(msg))
    ) {
      const scopes = extractScopes(msg)
      const scopeText =
        scopes.length > 0 ? scopes.join("、") : FEISHU_OAUTH_SCOPES.join("、")
      return `当前飞书账号尚未授权文档权限：${scopeText}。请先在飞书开放平台为应用添加权限并发布版本，然后断开并重新连接飞书账号。`
    }

    if (/field validation failed/i.test(msg)) {
      const violations = readFieldViolations(payload)
      if (violations.length > 0) {
        return `飞书接口字段校验失败：${violations.join("；")}`
      }

      return "飞书接口字段校验失败：请检查文档标题、Folder Token 或写入内容格式。"
    }

    if (typeof msg === "string" && msg) {
      return `飞书接口报错：${msg}`
    }
  }

  return `飞书接口调用失败${snippet(rawText)}`
}

function extractScopes(message) {
  const match = message.match(/\[([^\]]+)\]/)
  if (!match) {
    return []
  }

  return match[1]
    .split(",")
    .map((scope) => scope.trim())
    .filter(Boolean)
}

function parseScopeList(scope) {
  if (!scope) {
    return []
  }

  return scope
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function hasDocumentWriteScopes(scopes) {
  const scopeSet = new Set(scopes)
  return (
    scopeSet.has("docx:document") ||
    (scopeSet.has("docx:document:create") &&
      scopeSet.has("docx:document:write_only"))
  )
}

function readHelpDescriptions(payload) {
  const helps = payload?.error?.helps
  if (!Array.isArray(helps)) {
    return []
  }

  return helps
    .map((item) =>
      item && typeof item === "object" ? item.description : undefined
    )
    .filter((value) => typeof value === "string")
}

function readFieldViolations(payload) {
  const candidates = [
    payload?.field_violations,
    payload?.error?.field_violations,
    payload?.error?.details
  ]

  return candidates
    .flatMap((candidate) => (Array.isArray(candidate) ? candidate : []))
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null
      }

      const field = item.field || item.field_path || "字段"
      const description = item.description || item.message || "不符合飞书要求"
      return `${field} ${description}`
    })
    .filter(Boolean)
}

function safeJsonParse(value) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function snippet(value) {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (!normalized) {
    return ""
  }

  return `, body=${normalized.slice(0, 140)}`
}

function normalizeTitle(title) {
  const normalized = title.replace(/[\\/:*?"<>|]/g, "").trim()
  return normalized.slice(0, 800) || "未命名文档"
}

function buildDocumentUrl(documentId) {
  return documentId ? `https://www.feishu.cn/docx/${documentId}` : ""
}

function normalizeFolderToken(folderToken) {
  const value = folderToken.trim()
  const match = value.match(/fld[a-zA-Z0-9_-]{8,}/)
  return match?.[0] ?? value
}

async function readJsonBody(request) {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk))
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim()
  if (!raw) {
    return {}
  }

  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, "请求体不是合法 JSON")
  }
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  })
  response.end(`${JSON.stringify(payload)}\n`)
}

function setCorsHeaders(response) {
  response.setHeader("Access-Control-Allow-Origin", "*")
  response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization")
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
}
