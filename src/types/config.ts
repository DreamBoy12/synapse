export type AppConfig = {
  /** 大模型配置（BYOK） */
  llm: {
    provider: "openai" | "custom"
    apiKey: string
    baseUrl: string
    model: string
    temperature: number
  }

  /** 飞书配置（直连模式，无需后端） */
  feishu: {
    appId: string
    appSecret: string
    targetFolders: Array<{
      name: string
      folderToken: string
    }>
    defaultInboxToken: string
  }

  /** 解析行为配置 */
  scraper: {
    saveChatReasoning: boolean
    fallbackToImage: boolean
  }
}

/** 飞书 OAuth 授权状态（独立于配置存储，token 会频繁刷新） */
export interface FeishuAuth {
  accessToken: string
  accessTokenExpireAt: number
  refreshToken: string
  refreshTokenExpireAt: number
  user: {
    name: string
    openId: string
    tenantKey: string
  }
}

export const STORAGE_KEYS = {
  APP_CONFIG: "appConfig",
  FEISHU_AUTH: "feishu_auth"
} as const

export const DEFAULT_CONFIG: AppConfig = {
  llm: {
    provider: "openai",
    apiKey: "",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    temperature: 0.1
  },
  feishu: {
    appId: "",
    appSecret: "",
    targetFolders: [],
    defaultInboxToken: ""
  },
  scraper: {
    saveChatReasoning: true,
    fallbackToImage: true
  }
}
