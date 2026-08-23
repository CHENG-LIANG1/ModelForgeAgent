import { z } from "zod"

import type { ModelClient } from "./agent-loop.js"
import { DEFAULT_KIMI_BASE_URL, DEFAULT_KIMI_MODEL } from "./model-config.js"
import { OpenAICompatibleModelClient } from "./openai-model-client.js"

const ProviderSchema = z.enum(["kimi", "openai-compatible"])
const ModelConfigurationInputSchema = z.object({
  provider: ProviderSchema,
  model: z.string().trim().min(1).max(100),
  baseURL: z.string().trim().url().max(500),
  apiKey: z.string().trim().min(1).max(500),
}).strict()

const ModelConfigurationUpdateSchema = ModelConfigurationInputSchema.extend({
  apiKey: z.string().trim().min(1).max(500).optional(),
}).strict()

export interface PublicModelSummary {
  id: string
  provider: z.infer<typeof ProviderSchema>
  model: string
  baseURL: string
}

export interface PublicModelConfiguration extends PublicModelSummary {
  configured: boolean
  availableModels: PublicModelSummary[]
}

interface StoredModel extends PublicModelSummary {
  client: ModelClient
  apiKey?: string
}

export class ModelRuntime {
  private modelClient: ModelClient | undefined
  private activeId: string | undefined
  private readonly models = new Map<string, StoredModel>()

  constructor(initialModelClient?: ModelClient) {
    if (initialModelClient !== undefined) {
      const id = `kimi:${DEFAULT_KIMI_MODEL}`
      this.models.set(id, {
        id,
        provider: "kimi",
        model: DEFAULT_KIMI_MODEL,
        baseURL: DEFAULT_KIMI_BASE_URL,
        client: initialModelClient,
      })
      this.activeId = id
      this.modelClient = initialModelClient
    }
  }

  getClient(): ModelClient | undefined {
    return this.modelClient
  }

  getConfiguration(): PublicModelConfiguration {
    const active = this.activeId === undefined ? undefined : this.models.get(this.activeId)
    return {
      id: active?.id ?? `kimi:${DEFAULT_KIMI_MODEL}`,
      provider: active?.provider ?? "kimi",
      model: active?.model ?? DEFAULT_KIMI_MODEL,
      baseURL: active?.baseURL ?? DEFAULT_KIMI_BASE_URL,
      configured: active !== undefined,
      availableModels: this.listModels(),
    }
  }

  listModels(): PublicModelSummary[] {
    return [...this.models.values()].map(({ id, provider, model, baseURL }) => ({ id, provider, model, baseURL }))
  }

  configure(input: unknown): PublicModelConfiguration {
    const configuration = ModelConfigurationInputSchema.parse(input)
    const id = `${configuration.provider}:${configuration.model}`
    const stored = this.createStoredModel(id, configuration)
    this.models.set(id, stored)
    this.activateStored(stored)
    return this.getConfiguration()
  }

  update(id: string, input: unknown): PublicModelConfiguration {
    const current = this.models.get(id)
    if (current === undefined) throw new Error("Unknown model")
    const update = ModelConfigurationUpdateSchema.parse(input)
    const apiKey = update.apiKey ?? current.apiKey
    if (apiKey === undefined) throw new Error("API key is required")

    const duplicate = [...this.models.values()].find((model) => model.id !== id && model.provider === update.provider && model.model === update.model)
    if (duplicate !== undefined) throw new Error("Model already exists")

    const stored = this.createStoredModel(id, { ...update, apiKey })
    this.models.set(id, stored)
    if (this.activeId === id) this.activateStored(stored)
    return this.getConfiguration()
  }

  remove(id: string): PublicModelConfiguration {
    if (!this.models.delete(id)) throw new Error("Unknown model")
    if (this.activeId === id) {
      const next = this.models.values().next().value as StoredModel | undefined
      if (next === undefined) {
        this.activeId = undefined
        this.modelClient = undefined
      } else {
        this.activateStored(next)
      }
    }
    return this.getConfiguration()
  }

  activate(input: unknown): PublicModelConfiguration {
    const { id } = z.object({ id: z.string().min(1).max(240) }).strict().parse(input)
    const stored = this.models.get(id)
    if (stored === undefined) throw new Error("Unknown model")
    this.activateStored(stored)
    return this.getConfiguration()
  }

  private createStoredModel(id: string, configuration: z.infer<typeof ModelConfigurationInputSchema>): StoredModel {
    return {
      id,
      provider: configuration.provider,
      model: configuration.model,
      baseURL: configuration.baseURL,
      apiKey: configuration.apiKey,
      client: new OpenAICompatibleModelClient({
        apiKey: configuration.apiKey,
        model: configuration.model,
        baseURL: configuration.baseURL,
        timeoutMs: 60_000,
      }),
    }
  }

  private activateStored(stored: StoredModel) {
    this.activeId = stored.id
    this.modelClient = stored.client
  }
}
