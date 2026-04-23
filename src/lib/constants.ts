export const APP_NAME = "AI 知识库剪藏助手"

export const FEISHU_BASE_URL = "https://open.feishu.cn"

/** LLM 请求超时（ms） */
export const LLM_TIMEOUT = 15_000

/** 飞书 Block 批量写入大小 */
export const FEISHU_BLOCK_BATCH_SIZE = 50

/** Token 缓存提前失效时间（ms） */
export const TOKEN_EXPIRE_BUFFER = 60_000

/** 重试最大次数 */
export const MAX_RETRY = 3

/** 飞书 Code Block 语言映射 */
export const LANG_MAP: Record<string, number> = {
  typescript: 32,
  javascript: 22,
  python: 49,
  java: 21,
  go: 18,
  rust: 55,
  bash: 6,
  shell: 6,
  sql: 62,
  json: 23,
  html: 19,
  css: 10,
  "": 1
}
