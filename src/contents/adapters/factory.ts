import type { IScraperAdapter } from "./base"
import { ChatGPTAdapter } from "./chatgpt.adapter"
import { DeepSeekAdapter } from "./deepseek.adapter"
import { DefaultAdapter } from "./default.adapter"
import { GeminiAdapter } from "./gemini.adapter"

const ADAPTERS: IScraperAdapter[] = [
  new DeepSeekAdapter(),
  new ChatGPTAdapter(),
  new GeminiAdapter(),
  // 通用适配器必须放最后，作为兜底
  new DefaultAdapter()
]

export function getAdapter(url: string): IScraperAdapter {
  return ADAPTERS.find((adapter) => adapter.match(url)) ?? new DefaultAdapter()
}
