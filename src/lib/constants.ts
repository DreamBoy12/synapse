export const APP_NAME = "Synapse"

export const FEISHU_BASE_URL = "https://open.feishu.cn"

/** 飞书 OAuth 用户授权需要的权限 */
export const FEISHU_OAUTH_SCOPES = [
  "docx:document",
  "docx:document:create",
  "docx:document:write_only",
  "docs:document.media:upload",
  "drive:file:upload",
  "offline_access"
] as const

/** LLM 请求超时（ms） */
export const LLM_TIMEOUT = 15_000

/** 飞书 Block 批量写入大小 */
export const FEISHU_BLOCK_BATCH_SIZE = 50

/** 单个富文本元素的保守长度上限，避免触发飞书 raw content 校验 */
export const FEISHU_TEXT_CHUNK_SIZE = 1800

/** Token 缓存提前失效时间（ms） */
export const TOKEN_EXPIRE_BUFFER = 60_000

/** 重试最大次数 */
export const MAX_RETRY = 3

/** 飞书 Code Block 语言映射 */
export const LANG_MAP: Record<string, number> = {
  typescript: 63,
  ts: 63,
  javascript: 30,
  js: 30,
  python: 49,
  py: 49,
  java: 29,
  go: 22,
  rust: 53,
  bash: 7,
  shell: 60,
  sh: 60,
  sql: 56,
  json: 28,
  html: 24,
  css: 12,
  markdown: 39,
  md: 39,
  yaml: 67,
  yml: 67,
  "": 1
}
