import type { FastifyInstance } from "fastify"
import { afterEach, describe, expect, it } from "vitest"

import type {
  AgentDecision,
  AgentModelInput,
  ModelClient,
} from "./agent-loop.js"
import { buildApp } from "./app.js"

function createRadioBodyToolCall() {
  return {
    id: "call-agent-001",
    name: "create_primitive",
    expectedSceneVersion: 0,
    arguments: {
      id: "radio-body",
      name: "Radio Body",
      geometry: {
        type: "box",
        width: 3,
        height: 2,
        depth: 1,
      },
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      material: {
        color: "#1f4d3a",
        roughness: 0.7,
        metalness: 0.2,
      },
    },
  }
}

class ScriptedModelClient implements ModelClient {
  readonly inputs: AgentModelInput[] = []
  private decisionIndex = 0

  constructor(
    private readonly decisions: AgentDecision[],
  ) {}

  async decide(
    input: AgentModelInput,
  ): Promise<AgentDecision> {
    this.inputs.push(structuredClone(input))

    const decision = this.decisions[this.decisionIndex]

    if (decision === undefined) {
      throw new Error("No scripted decision available")
    }

    this.decisionIndex += 1
    return structuredClone(decision)
  }
}

class FailingModelClient implements ModelClient {
  async decide(): Promise<AgentDecision> {
    throw new Error("Provider unavailable")
  }
}

describe("Agent HTTP route", () => {
  let app: FastifyInstance | undefined

  afterEach(async () => {
    await app?.close()
    app = undefined
  })

  it("returns 400 for an invalid request before calling a model", async () => {
    app = buildApp({ logger: false })

    const response = await app.inject({
      method: "POST",
      url: "/agent/run",
      payload: {
        goal: "   ",
      },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({
      success: false,
      error: {
        code: "INVALID_AGENT_REQUEST",
      },
    })
  })

  it("returns 503 when no model is configured", async () => {
    app = buildApp({ logger: false })

    const response = await app.inject({
      method: "POST",
      url: "/agent/run",
      payload: {
        goal: "Create a radio",
      },
    })

    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({
      success: false,
      error: {
        code: "MODEL_NOT_CONFIGURED",
      },
    })
  })

  it("runs model decisions through ToolExecutor and SceneStore", async () => {
    const modelClient = new ScriptedModelClient([
      {
        type: "tool_call",
        toolCall: createRadioBodyToolCall(),
      },
      {
        type: "finish",
        message: "The radio body is complete.",
      },
    ])

    app = buildApp({
      logger: false,
      modelClient,
    })

    const response = await app.inject({
      method: "POST",
      url: "/agent/run",
      payload: {
        goal: "Create a retro radio body",
        maxIterations: 3,
        images: [{ name: "radio.png", mimeType: "image/png", dataUrl: "data:image/png;base64,aGVsbG8=" }],
      },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      status: "completed",
      finalMessage: "The radio body is complete.",
      scene: {
        version: 1,
        objects: [
          {
            id: "radio-body",
          },
        ],
      },
      steps: [
        {
          iteration: 1,
          toolResult: {
            success: true,
            sceneVersion: 1,
          },
        },
      ],
    })

    expect(modelClient.inputs).toHaveLength(2)
    expect(modelClient.inputs[0]?.images).toEqual([
      { name: "radio.png", mimeType: "image/png", dataUrl: "data:image/png;base64,aGVsbG8=" },
    ])
    expect(modelClient.inputs[1]).toMatchObject({
      iteration: 2,
      scene: {
        version: 1,
      },
      history: [
        {
          toolResult: {
            success: true,
          },
        },
      ],
    })

    const sceneResponse = await app.inject({
      method: "GET",
      url: "/scene",
    })

    expect(sceneResponse.json()).toMatchObject({
      version: 1,
      objects: [{ id: "radio-body" }],
    })
  })

  it("maps model failures to a safe 502 response", async () => {
    app = buildApp({
      logger: false,
      modelClient: new FailingModelClient(),
    })

    const response = await app.inject({
      method: "POST",
      url: "/agent/run",
      payload: {
        goal: "Create a radio",
      },
    })

    expect(response.statusCode).toBe(502)
    expect(response.json()).toEqual({
      success: false,
      error: {
        code: "MODEL_EXECUTION_FAILED",
        message:
          "The model could not complete this Agent run",
      },
    })
  })
})
