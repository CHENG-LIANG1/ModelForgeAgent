/**
 * Agent HTTP 契约的运行时测试。
 *
 * TypeScript 只能检查我们自己编写的代码，
 * 这些测试负责验证来自浏览器、curl 或其他客户端的真实 JSON。
 */

import { describe, expect, it } from "vitest"

import {
  AgentRunRequestSchema,
  AgentRunResultSchema,
} from "./agent.js"

function createRadioBody() {
  return {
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
  }
}

function createSuccessfulStep() {
  return {
    iteration: 1,
    toolCall: {
      id: "call-001",
      name: "create_primitive",
      expectedSceneVersion: 0,
      arguments: createRadioBody(),
    },
    toolResult: {
      toolCallId: "call-001",
      success: true,
      sceneVersion: 1,
      changedObjectIds: ["radio-body"],
    },
    reasoning: "Create the main radio body",
  }
}

describe("AgentRunRequestSchema", () => {
  it("trims the goal and applies the default iteration limit", () => {
    const result = AgentRunRequestSchema.parse({
      goal: "  Create a retro radio  ",
    })

    expect(result).toEqual({
      goal: "Create a retro radio",
      maxIterations: 10,
      images: [],
    })
  })

  it("rejects invalid request values", () => {
    expect(
      AgentRunRequestSchema.safeParse({
        goal: "   ",
      }).success,
    ).toBe(false)

    expect(
      AgentRunRequestSchema.safeParse({
        goal: "Create a scene",
        maxIterations: 0,
      }).success,
    ).toBe(false)

    expect(
      AgentRunRequestSchema.safeParse({
        goal: "Create a scene",
        maxIterations: 51,
      }).success,
    ).toBe(false)

    /**
     * strict() 会拒绝未声明字段。
     */
    expect(
      AgentRunRequestSchema.safeParse({
        goal: "Create a scene",
        debugEverything: true,
      }).success,
    ).toBe(false)
  })
})

describe("AgentRunResultSchema", () => {
  it("accepts a completed Agent result", () => {
    const result = AgentRunResultSchema.parse({
      status: "completed",
      finalMessage:
        "The retro radio body has been created.",
      scene: {
        version: 1,
        objects: [createRadioBody()],
      },
      steps: [createSuccessfulStep()],
    })

    expect(result.status).toBe("completed")
    expect(result.scene.version).toBe(1)
    expect(result.steps).toHaveLength(1)
  })

  it("accepts a maximum-iterations result", () => {
    const result = AgentRunResultSchema.parse({
      status: "max_iterations",
      scene: {
        version: 0,
        objects: [],
      },
      steps: [],
    })

    expect(result).toEqual({
      status: "max_iterations",
      scene: {
        version: 0,
        objects: [],
      },
      steps: [],
    })
  })

  it("accepts an aborted result", () => {
    const result = AgentRunResultSchema.parse({
      status: "aborted",
      scene: {
        version: 0,
        objects: [],
      },
      steps: [],
    })

    expect(result.status).toBe("aborted")
  })

  it("rejects malformed Agent results", () => {
    /**
     * completed 状态必须包含 finalMessage。
     */
    expect(
      AgentRunResultSchema.safeParse({
        status: "completed",
        scene: {
          version: 0,
          objects: [],
        },
        steps: [],
      }).success,
    ).toBe(false)

    /**
     * max_iterations 不允许携带 completed 专属字段。
     */
    expect(
      AgentRunResultSchema.safeParse({
        status: "max_iterations",
        finalMessage: "Incorrect extra field",
        scene: {
          version: 0,
          objects: [],
        },
        steps: [],
      }).success,
    ).toBe(false)

    /**
     * 失败的 ToolResult 必须包含 error。
     */
    expect(
      AgentRunResultSchema.safeParse({
        status: "max_iterations",
        scene: {
          version: 0,
          objects: [],
        },
        steps: [
          {
            iteration: 1,
            toolCall: {
              id: "call-invalid",
            },
            toolResult: {
              toolCallId: "call-invalid",
              success: false,
              sceneVersion: 0,
              changedObjectIds: [],
            },
          },
        ],
      }).success,
    ).toBe(false)
  })
})
