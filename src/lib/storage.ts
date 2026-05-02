import { Storage } from "@plasmohq/storage"
import { useStorage } from "@plasmohq/storage/hook"

import {
  DEFAULT_CONFIG,
  normalizeAppConfig,
  STORAGE_KEYS,
  type AppConfig,
  type FeishuAuth
} from "~types/config"
import type { SaveHistoryLog, SaveHistoryRecord } from "~types/history"

const storage = new Storage({ area: "local" })
const SAVE_HISTORY_LIMIT = 100

export { storage }

export async function getConfig(): Promise<AppConfig> {
  const config = await storage.get<AppConfig>(STORAGE_KEYS.APP_CONFIG)
  return normalizeAppConfig(config ?? DEFAULT_CONFIG)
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

export async function getSaveHistory(): Promise<SaveHistoryRecord[]> {
  return (await storage.get<SaveHistoryRecord[]>(STORAGE_KEYS.SAVE_HISTORY)) ?? []
}

export async function upsertSaveHistoryRecord(
  record: SaveHistoryRecord
): Promise<void> {
  const history = await getSaveHistory()
  const nextHistory = [
    record,
    ...history.filter((item) => item.id !== record.id)
  ]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, SAVE_HISTORY_LIMIT)

  await storage.set(STORAGE_KEYS.SAVE_HISTORY, nextHistory)
}

export async function updateSaveHistoryRecord(
  id: string,
  patch: Partial<Omit<SaveHistoryRecord, "id" | "logs">>,
  log?: SaveHistoryLog
): Promise<void> {
  const history = await getSaveHistory()
  const record = history.find((item) => item.id === id)
  if (!record) return

  await upsertSaveHistoryRecord({
    ...record,
    ...patch,
    updatedAt: patch.updatedAt ?? Date.now(),
    logs: log ? [...record.logs, log] : record.logs
  })
}

export async function clearSaveHistory(): Promise<void> {
  await storage.set(STORAGE_KEYS.SAVE_HISTORY, [])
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
