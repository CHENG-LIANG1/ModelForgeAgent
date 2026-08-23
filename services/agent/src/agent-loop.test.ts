/**
 * AgentLoop 的单元测试。
 *
 * 测试不连接真实模型，而是使用可预测的 ScriptedModelClient。
 * 这样可以稳定验证 Agent 的循环、历史传递、循环上限和取消机制。
 */

import { describe, expect, it } from "vitest"

import {
  AgentLoop,
  type AgentDecision,
  type AgentModelInput,
  type AgentStep,
  type ModelClient,
} from "./agent-loop.js"
import { SceneStore } from "./scene-store.js"
import { ToolExecutor } from "./tool-executor.js"

/**
 * 按照预先给定的顺序返回模型决定。
 *
 * 这是一种 Test Double（测试替身）：
 * 它替代真实模型，让测试不依赖网络、API Key 或模型输出的随机性。
 */
class ScriptedModelClient implements ModelClient {
  readonly inputs: AgentModelInput[] = []

  private decisionIndex = 0

  constructor(
    private readonly decisions: AgentDecision[],
  ) {}

  async decide(
    input: AgentModelInput,
  ): Promise<AgentDecision> {
    // 保存每次收到的上下文，方便测试 Agent 是否正确传递场景和历史。
    this.inputs.push(structuredClone(input))

    const decision = this.decisions[this.decisionIndex]

    if (decision === undefined) {
      throw new Error("No scripted model decision available")
    }

    this.decisionIndex += 1

    return structuredClone(decision)
  }
}

/**
 * 创建一个合法的 create_primitive Tool Call。
 */
function createRadioBodyToolCall() {
  return {
    id: "call-001",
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

/**
 * 每个测试都创建全新的依赖，避免内存状态在测试之间共享。
 */
function createAgentLoop(modelClient: ModelClient) {
  const sceneStore = new SceneStore()
  const toolExecutor = new ToolExecutor(sceneStore)
  const agentLoop = new AgentLoop(
    modelClient,
    sceneStore,
    toolExecutor,
  )

  return {
    agentLoop,
    sceneStore,
  }
}

describe("AgentLoop", () => {
  it("executes a tool call and then completes", async () => {
    const modelClient = new ScriptedModelClient([
      {
        type: "tool_call",
        toolCall: createRadioBodyToolCall(),
        reasoning: "Create the main radio body first",
      },
      {
        type: "finish",
        message: "The radio body has been created",
      },
    ])

    const { agentLoop } = createAgentLoop(modelClient)
    const reportedSteps: AgentStep[] = []

    const result = await agentLoop.run(
      "Create a retro radio",
      {
        onStep(step) {
          reportedSteps.push(step)
        },
      },
    )

    expect(result).toMatchObject({
      status: "completed",
      finalMessage: "The radio body has been created",
      scene: {
        version: 1,
        objects: [
          {
            id: "radio-body",
            name: "Radio Body",
          },
        ],
      },
    })

    expect(result.steps).toHaveLength(1)
    expect(result.steps[0]?.toolResult).toMatchObject({
      success: true,
      sceneVersion: 1,
      changedObjectIds: ["radio-body"],
    })

    // 第一轮模型看到的是空场景和空历史。
    expect(modelClient.inputs[0]).toMatchObject({
      goal: "Create a retro radio",
      iteration: 1,
      scene: {
        version: 0,
        objects: [],
      },
      history: [],
    })

    // 第二轮模型应该看到工具执行后的新场景和完整历史。
    expect(modelClient.inputs[1]).toMatchObject({
      iteration: 2,
      scene: {
        version: 1,
      },
      history: [
        {
          iteration: 1,
          toolResult: {
            success: true,
            sceneVersion: 1,
          },
        },
      ],
    })

    expect(reportedSteps).toHaveLength(1)
  })

  it("creates, transforms, styles, and then completes an object", async () => {
    const modelClient = new ScriptedModelClient([
      {
        type: "tool_call",
        toolCall: createRadioBodyToolCall(),
      },
      {
        type: "tool_call",
        toolCall: {
          id: "call-002",
          name: "update_transform",
          expectedSceneVersion: 1,
          arguments: {
            id: "radio-body",
            transform: {
              position: [2, 0, 0],
              rotation: [0, 1.57, 0],
              scale: [1, 1, 1],
            },
          },
        },
      },
      {
        type: "tool_call",
        toolCall: {
          id: "call-003",
          name: "update_material",
          expectedSceneVersion: 2,
          arguments: {
            id: "radio-body",
            material: {
              color: "#ff0000",
              roughness: 0.9,
              metalness: 0.1,
            },
          },
        },
      },
      {
        type: "finish",
        message:
          "The radio body has been repositioned and styled.",
      },
    ])

    const { agentLoop } = createAgentLoop(modelClient)
    const result = await agentLoop.run(
      "Create a red radio body and move it right",
      {
        maxIterations: 5,
      },
    )

    expect(result).toMatchObject({
      status: "completed",
      finalMessage:
        "The radio body has been repositioned and styled.",
      scene: {
        version: 3,
        objects: [
          {
            id: "radio-body",
            transform: {
              position: [2, 0, 0],
              rotation: [0, 1.57, 0],
              scale: [1, 1, 1],
            },
            material: {
              color: "#ff0000",
              roughness: 0.9,
              metalness: 0.1,
            },
          },
        ],
      },
    })

    expect(result.steps).toHaveLength(3)
    expect(result.steps.map((step) => step.toolResult)).toEqual([
      expect.objectContaining({
        success: true,
        sceneVersion: 1,
      }),
      expect.objectContaining({
        success: true,
        sceneVersion: 2,
      }),
      expect.objectContaining({
        success: true,
        sceneVersion: 3,
      }),
    ])
    expect(modelClient.inputs[3]).toMatchObject({
      iteration: 4,
      scene: {
        version: 3,
      },
      history: [
        {
          toolResult: {
            sceneVersion: 1,
          },
        },
        {
          toolResult: {
            sceneVersion: 2,
          },
        },
        {
          toolResult: {
            sceneVersion: 3,
          },
        },
      ],
    })
  })

  it("stops after reaching the maximum iteration count", async () => {
    const modelClient = new ScriptedModelClient([
      {
        type: "tool_call",
        toolCall: {
          id: "invalid-call-001",
          name: "unknown_tool",
        },
      },
      {
        type: "tool_call",
        toolCall: {
          id: "invalid-call-002",
          name: "unknown_tool",
        },
      },
    ])

    const { agentLoop } = createAgentLoop(modelClient)

    const result = await agentLoop.run(
      "Keep trying tools",
      {
        maxIterations: 2,
      },
    )

    expect(result).toMatchObject({
      status: "max_iterations",
      scene: {
        version: 0,
        objects: [],
      },
    })

    expect(result.steps).toHaveLength(2)
    expect(modelClient.inputs).toHaveLength(2)

    // 非法工具不会修改场景，但执行结果仍然要进入历史。
    expect(result.steps[0]?.toolResult).toMatchObject({
      success: false,
      error: {
        code: "INVALID_ARGUMENTS",
      },
    })
  })

  it("does not call the model when already aborted", async () => {
    const modelClient = new ScriptedModelClient([])
    const { agentLoop } = createAgentLoop(modelClient)

    const controller = new AbortController()
    controller.abort()

    const result = await agentLoop.run(
      "Create a scene",
      {
        signal: controller.signal,
      },
    )

    expect(result).toEqual({
      status: "aborted",
      scene: {
        version: 0,
        objects: [],
      },
      steps: [],
    })

    expect(modelClient.inputs).toHaveLength(0)
  })

  it("rejects an empty goal", async () => {
    const modelClient = new ScriptedModelClient([])
    const { agentLoop } = createAgentLoop(modelClient)

    await expect(
      agentLoop.run("   "),
    ).rejects.toThrow("Agent goal cannot be empty")

    expect(modelClient.inputs).toHaveLength(0)
  })
})
