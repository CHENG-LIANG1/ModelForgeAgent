import type { ModelClient } from "./agent-loop.js"
import { OpenAICompatibleModelClient } from "./openai-model-client.js"

export const DEFAULT_KIMI_BASE_URL =
  "https://api.kimi.com/coding/v1"
export const DEFAULT_KIMI_MODEL = "k3"

function readPositiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined) {
    return fallback
  }

  const parsed = Number(value)

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer`)
  }

  return parsed
}

/**
 * API Key 只从进程环境读取，不进入源码、配置文件或日志。
 * 未配置 Key 时服务仍可启动，Agent 路由会返回 503。
 */
export function createModelClientFromEnv(
  environment: NodeJS.ProcessEnv = process.env,
): ModelClient | undefined {
  const apiKey = environment.KIMI_API_KEY?.trim()

  if (apiKey === undefined || apiKey.length === 0) {
    return undefined
  }

  const model =
    environment.KIMI_MODEL?.trim() || DEFAULT_KIMI_MODEL
  const baseURL =
    environment.KIMI_BASE_URL?.trim() || DEFAULT_KIMI_BASE_URL
  const timeoutMs = readPositiveInteger(
    environment.KIMI_TIMEOUT_MS,
    60_000,
    "KIMI_TIMEOUT_MS",
  )

  return new OpenAICompatibleModelClient({
    apiKey,
    model,
    baseURL,
    timeoutMs,
  })
}
