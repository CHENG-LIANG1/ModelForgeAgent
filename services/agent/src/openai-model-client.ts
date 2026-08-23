/**
 * OpenAI-compatible Chat Completions 的 ModelClient 适配器。
 *
 * Kimi Coding API 提供 OpenAI-compatible `/chat/completions` 接口，
 * 因此这里使用 OpenAI Node SDK 作为协议客户端，而不是把业务逻辑
 * 绑定到某一家模型供应商。
 */

import OpenAI from "openai"
import type { ChatCompletionTool } from "openai/resources/chat/completions/completions"
import type { ChatCompletionContentPart } from "openai/resources/chat/completions/completions"

import type {
  AgentDecision,
  AgentModelInput,
  ModelClient,
} from "./agent-loop.js"

const CREATE_PRIMITIVE_TOOL: ChatCompletionTool = {
  type: "function",
  function: {
    name: "create_primitive",
    description:
      "Create exactly one primitive object in the current 3D scene.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        id: {
          type: "string",
          minLength: 1,
          maxLength: 100,
          pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]*$",
          description:
            "Unique stable object ID, for example radio-body.",
        },
        name: {
          type: "string",
          minLength: 1,
          maxLength: 100,
          description: "Human-readable object name.",
        },
        geometry: {
          description: "Primitive geometry definition.",
          oneOf: [
            {
              type: "object",
              additionalProperties: false,
              properties: {
                type: { type: "string", enum: ["box"] },
                width: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
                height: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
                depth: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
              },
              required: ["type", "width", "height", "depth"],
            },
            {
              type: "object",
              additionalProperties: false,
              properties: {
                type: { type: "string", enum: ["sphere"] },
                radius: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
              },
              required: ["type", "radius"],
            },
            {
              type: "object",
              additionalProperties: false,
              properties: {
                type: { type: "string", enum: ["cylinder"] },
                radiusTop: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
                radiusBottom: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
                height: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: 1000,
                },
              },
              required: [
                "type",
                "radiusTop",
                "radiusBottom",
                "height",
              ],
            },
          ],
        },
        transform: {
          type: "object",
          additionalProperties: false,
          properties: {
            position: {
              type: "array",
              description: "Position as [x, y, z].",
              items: {
                type: "number",
                minimum: -1000,
                maximum: 1000,
              },
              minItems: 3,
              maxItems: 3,
            },
            rotation: {
              type: "array",
              description: "Euler rotation in radians as [x, y, z].",
              items: {
                type: "number",
                minimum: -1000,
                maximum: 1000,
              },
              minItems: 3,
              maxItems: 3,
            },
            scale: {
              type: "array",
              description: "Positive scale as [x, y, z].",
              items: {
                type: "number",
                exclusiveMinimum: 0,
                maximum: 1000,
              },
              minItems: 3,
              maxItems: 3,
            },
          },
          required: ["position", "rotation", "scale"],
        },
        material: {
          type: "object",
          additionalProperties: false,
          properties: {
            color: {
              type: "string",
              pattern: "^#[0-9a-fA-F]{6}$",
              description:
                "Material color as a six-digit hexadecimal value.",
            },
            roughness: {
              type: "number",
              minimum: 0,
              maximum: 1,
            },
            metalness: {
              type: "number",
              minimum: 0,
              maximum: 1,
            },
          },
          required: ["color", "roughness", "metalness"],
        },
      },
      required: ["id", "name", "geometry", "transform", "material"],
    },
  },
}

const UPDATE_TRANSFORM_TOOL: ChatCompletionTool = {
  type: "function",
  function: {
    name: "update_transform",
    description:
      "Replace the position, rotation, and scale of one existing scene object.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        id: {
          type: "string",
          minLength: 1,
          maxLength: 100,
          pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]*$",
          description: "ID of an object that already exists.",
        },
        transform: {
          type: "object",
          additionalProperties: false,
          properties: {
            position: {
              type: "array",
              description: "New position as [x, y, z].",
              items: {
                type: "number",
                minimum: -1000,
                maximum: 1000,
              },
              minItems: 3,
              maxItems: 3,
            },
            rotation: {
              type: "array",
              description:
                "New Euler rotation in radians as [x, y, z].",
              items: {
                type: "number",
                minimum: -1000,
                maximum: 1000,
              },
              minItems: 3,
              maxItems: 3,
            },
            scale: {
              type: "array",
              description: "New positive scale as [x, y, z].",
              items: {
                type: "number",
                exclusiveMinimum: 0,
                maximum: 1000,
              },
              minItems: 3,
              maxItems: 3,
            },
          },
          required: ["position", "rotation", "scale"],
        },
      },
      required: ["id", "transform"],
    },
  },
}

const UPDATE_MATERIAL_TOOL: ChatCompletionTool = {
  type: "function",
  function: {
    name: "update_material",
    description:
      "Replace the color, roughness, and metalness of one existing scene object.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        id: {
          type: "string",
          minLength: 1,
          maxLength: 100,
          pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]*$",
          description: "ID of an object that already exists.",
        },
        material: {
          type: "object",
          additionalProperties: false,
          properties: {
            color: {
              type: "string",
              pattern: "^#[0-9a-fA-F]{6}$",
              description:
                "New material color as a six-digit hexadecimal value.",
            },
            roughness: {
              type: "number",
              minimum: 0,
              maximum: 1,
            },
            metalness: {
              type: "number",
              minimum: 0,
              maximum: 1,
            },
          },
          required: ["color", "roughness", "metalness"],
        },
      },
      required: ["id", "material"],
    },
  },
}

const MODEL_INSTRUCTIONS = [
  "You are the planning model inside a stateful 3D scene-building agent.",
  "Inspect the goal, current scene, and every previous tool result.",
  "Use create_primitive when a required object does not exist.",
  "Use update_transform when an existing object must move, rotate, or resize.",
  "Use update_material when an existing object needs a different material.",
  "Call exactly one tool per iteration so the host can validate each step.",
  "Use stable descriptive IDs and never recreate an existing object ID.",
  "If a tool failed, use its error and the latest scene version to repair the next call.",
  "Never claim an object exists unless it is present in currentScene.",
  "When the goal is satisfied, return a concise final message without a tool call.",
].join(" ")

export interface OpenAICompatibleModelClientOptions {
  apiKey: string
  model: string
  baseURL?: string
  timeoutMs?: number
}

/** Backward-compatible name retained for existing imports. */
export type OpenAIModelClientOptions =
  OpenAICompatibleModelClientOptions

function serializeModelInput(input: AgentModelInput): string {
  return JSON.stringify(
    {
      goal: input.goal,
      iteration: input.iteration,
      currentScene: input.scene,
      previousSteps: input.history,
    },
    null,
    2,
  )
}

function createUserContent(input: AgentModelInput): ChatCompletionContentPart[] | string {
  const text = serializeModelInput(input)

  if (input.images.length === 0) return text

  return [
    { type: "text", text },
    ...input.images.map((image) => ({
      type: "image_url" as const,
      image_url: { url: image.dataUrl, detail: "auto" as const },
    })),
  ]
}

export class OpenAICompatibleModelClient implements ModelClient {
  private readonly client: OpenAI
  private readonly model: string

  constructor(options: OpenAICompatibleModelClientOptions) {
    if (options.apiKey.trim().length === 0) {
      throw new Error("Model API key cannot be empty")
    }

    const normalizedModel = options.model.trim()

    if (normalizedModel.length === 0) {
      throw new Error("Model name cannot be empty")
    }

    this.model = normalizedModel
    this.client = new OpenAI({
      apiKey: options.apiKey,
      timeout: options.timeoutMs ?? 60_000,
      maxRetries: 2,
      ...(options.baseURL === undefined
        ? {}
        : { baseURL: options.baseURL }),
    })
  }

  async decide(input: AgentModelInput): Promise<AgentDecision> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: "system",
          content: MODEL_INSTRUCTIONS,
        },
        {
          role: "user",
          content: createUserContent(input),
        },
      ],
      tools: [
        CREATE_PRIMITIVE_TOOL,
        UPDATE_TRANSFORM_TOOL,
        UPDATE_MATERIAL_TOOL,
      ],
      tool_choice: "auto",
      parallel_tool_calls: false,
    })

    const message = response.choices[0]?.message

    if (message === undefined) {
      throw new Error("Model response did not contain a choice")
    }

    const toolCall = message.tool_calls?.find(
      (candidate) => candidate.type === "function",
    )

    if (toolCall !== undefined && toolCall.type === "function") {
      let parsedArguments: unknown

      try {
        parsedArguments = JSON.parse(toolCall.function.arguments)
      } catch {
        // ToolExecutor owns runtime validation and will return INVALID_ARGUMENTS.
        parsedArguments = toolCall.function.arguments
      }

      return {
        type: "tool_call",
        toolCall: {
          id: toolCall.id,
          name: toolCall.function.name,
          // Scene version is host-owned optimistic concurrency state.
          expectedSceneVersion: input.scene.version,
          arguments: parsedArguments,
        },
      }
    }

    const finalMessage = message.content?.trim() ?? ""

    if (finalMessage.length === 0) {
      throw new Error(
        "Model response contained neither a function call nor final text",
      )
    }

    return {
      type: "finish",
      message: finalMessage,
    }
  }
}

/** Existing code can continue importing OpenAIModelClient. */
export {
  OpenAICompatibleModelClient as OpenAIModelClient,
}
