import { Storage } from "@plasmohq/storage"
import { useStorage } from "@plasmohq/storage/hook"

import {
  DEFAULT_CONFIG,
  STORAGE_KEYS,
  type AppConfig,
  type FeishuAuth
} from "~types/config"

const storage = new Storage({ area: "local" })

export { storage }

export async function getConfig(): Promise<AppConfig> {
  const config = await storage.get<AppConfig>(STORAGE_KEYS.APP_CONFIG)
  return config ?? DEFAULT_CONFIG
}

export async function setConfig(config: AppConfig): Promise<void> {
  await storage.set(STORAGE_KEYS.APP_CONFIG, config)
}

export async function getFeishuAuth(): Promise<FeishuAuth | null> {
  return (await storage.get<FeishuAuth>(STORAGE_KEYS.FEISHU_AUTH)) ?? null
}

export async function setFeishuAuth(auth: FeishuAuth): Promise<void> {
  await storage.set(STORAGE_KEYS.FEISHU_AUTH, auth)
}

export async function clearFeishuAuth(): Promise<void> {
  await storage.remove(STORAGE_KEYS.FEISHU_AUTH)
}

export function useAppConfig() {
  return useStorage<AppConfig>({
    key: STORAGE_KEYS.APP_CONFIG,
    instance: storage
  })
}

export function useFeishuAuth() {
  return useStorage<FeishuAuth | null>({
    key: STORAGE_KEYS.FEISHU_AUTH,
    instance: storage
  })
}
