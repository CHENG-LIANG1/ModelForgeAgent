import { describe, expect, it } from "vitest"

import { OpenAICompatibleModelClient } from "./openai-model-client.js"
import {
  createModelClientFromEnv,
  DEFAULT_KIMI_BASE_URL,
  DEFAULT_KIMI_MODEL,
} from "./model-config.js"

describe("Kimi model configuration", () => {
  it("uses the requested K3 model and official compatible endpoint", () => {
    expect(DEFAULT_KIMI_MODEL).toBe("k3")
    expect(DEFAULT_KIMI_BASE_URL).toBe(
      "https://api.kimi.com/coding/v1",
    )
  })

  it("leaves the Agent disabled when the key is absent", () => {
    expect(createModelClientFromEnv({})).toBeUndefined()
  })

  it("creates a model client without making a network request", () => {
    const client = createModelClientFromEnv({
      KIMI_API_KEY: "temporary-test-key",
    })

    expect(client).toBeInstanceOf(
      OpenAICompatibleModelClient,
    )
  })

  it("rejects an invalid timeout", () => {
    expect(() =>
      createModelClientFromEnv({
        KIMI_API_KEY: "temporary-test-key",
        KIMI_TIMEOUT_MS: "zero",
      }),
    ).toThrow(
      "KIMI_TIMEOUT_MS must be a positive integer",
    )
  })
})
