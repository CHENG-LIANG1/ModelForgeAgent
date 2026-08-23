import type { AgentDecision, AgentModelInput, ModelClient } from "./agent-loop.js"
import type { FastifyInstance } from "fastify"
import { afterEach, describe, expect, it } from "vitest"

import { buildApp } from "./app.js"

class PausableModelClient implements ModelClient {
  readonly inputs: AgentModelInput[] = []
  private releaseFirst!: () => void
  private firstDecisionReady = new Promise<void>((resolve) => {
    this.releaseFirst = resolve
  })

  release(): void {
    this.releaseFirst()
  }

  async decide(input: AgentModelInput): Promise<AgentDecision> {
    this.inputs.push(structuredClone(input))
    if (input.iteration === 1) {
      await this.firstDecisionReady
      return {
        type: "tool_call",
        toolCall: {
          id: "pause-test-call",
          name: "create_primitive",
          expectedSceneVersion: 0,
          arguments: {
            id: "paused-box",
            name: "Paused Box",
            geometry: { type: "box", width: 1, height: 1, depth: 1 },
            transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            material: { color: "#ffffff", roughness: 0.5, metalness: 0 },
          },
        },
      }
    }
    return { type: "finish", message: "Resumed and completed." }
  }
}

describe("Agent task pause and resume", () => {
  let app: FastifyInstance | undefined

  afterEach(async () => {
    await app?.close()
    app = undefined
  })

  it("pauses before scene mutation and resumes the same run", async () => {
    const modelClient = new PausableModelClient()
    app = buildApp({ logger: false, modelClient })

    const createResponse = await app.inject({
      method: "POST",
      url: "/agent/tasks",
      payload: { goal: "Create a box", maxIterations: 3 },
    })
    expect(createResponse.statusCode).toBe(202)
    const taskId = createResponse.json().id as string

    const pauseResponse = await app.inject({ method: "POST", url: `/agent/tasks/${taskId}/pause` })
    expect(pauseResponse.json().status).toBe("paused")

    modelClient.release()
    await new Promise((resolve) => setTimeout(resolve, 10))

    const pausedScene = await app.inject({ method: "GET", url: "/scene" })
    expect(pausedScene.json()).toMatchObject({ version: 0, objects: [] })

    const resumeResponse = await app.inject({ method: "POST", url: `/agent/tasks/${taskId}/resume` })
    expect(resumeResponse.json().status).toBe("running")

    let task = resumeResponse.json()
    for (let attempt = 0; attempt < 20 && task.status === "running"; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5))
      task = (await app.inject({ method: "GET", url: `/agent/tasks/${taskId}` })).json()
    }

    expect(task).toMatchObject({
      status: "completed",
      stepCount: 1,
      result: {
        status: "completed",
        finalMessage: "Resumed and completed.",
        scene: { version: 1, objects: [{ id: "paused-box" }] },
      },
    })
    expect(modelClient.inputs).toHaveLength(2)
    expect(modelClient.inputs[1]).toMatchObject({ iteration: 2, history: [{ iteration: 1 }] })
  })
})
