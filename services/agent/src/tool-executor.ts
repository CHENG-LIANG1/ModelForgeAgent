/**
 * Agent 工具执行器。
 *
 * 作用：
 * - 校验来自 LLM、HTTP 或任务队列的 Tool Call。
 * - 将合法调用分发给对应的 3D 工具。
 * - 把成功或异常统一转换为 ToolResult。
 * - 缓存成功调用结果，实现最基础的 Tool Call 幂等。
 *
 * 当前支持 create_primitive、update_transform 和 update_material。
 * 后续会逐步增加 render 和 validate 等工具。
 */

import {
  ToolCallSchema,
  ToolResultSchema,
  type SceneState,
  type ToolCall,
  type ToolResult,
} from "@modelforge/contracts"

import { SceneStore, SceneStoreError } from "./scene-store.js"

function readToolCallId(input: unknown): string {
  if (
    typeof input === "object" &&
    input !== null &&
    "id" in input &&
    typeof input.id === "string" &&
    input.id.length >= 1 &&
    input.id.length <= 100
  ) {
    return input.id
  }

  return "invalid-tool-call"
}

export class ToolExecutor {
  private readonly completedCalls = new Map<string, ToolResult>()

  constructor(private readonly sceneStore: SceneStore) {}

  reset(): void {
    this.completedCalls.clear()
  }

  private executeToolCall(toolCall: ToolCall): SceneState {
    switch (toolCall.name) {
      case "create_primitive":
        return this.sceneStore.addObject(
          toolCall.arguments,
          toolCall.expectedSceneVersion,
        )

      case "update_transform":
        return this.sceneStore.updateTransform(
          toolCall.arguments.id,
          toolCall.arguments.transform,
          toolCall.expectedSceneVersion,
        )

      case "update_material":
        return this.sceneStore.updateMaterial(
          toolCall.arguments.id,
          toolCall.arguments.material,
          toolCall.expectedSceneVersion,
        )
    }
  }

  execute(input: unknown): ToolResult {
    const parsedToolCall = ToolCallSchema.safeParse(input)

    if (!parsedToolCall.success) {
      return ToolResultSchema.parse({
        toolCallId: readToolCallId(input),
        success: false,
        sceneVersion: this.sceneStore.getSnapshot().version,
        changedObjectIds: [],
        error: {
          code: "INVALID_ARGUMENTS",
          message: parsedToolCall.error.issues
            .map((issue) => issue.message)
            .join("; "),
          retryable: false,
        },
      })
    }

    const toolCall = parsedToolCall.data
    const completedResult = this.completedCalls.get(toolCall.id)

    if (completedResult) {
      return structuredClone(completedResult)
    }

    try {
      const updatedScene = this.executeToolCall(toolCall)

      const result = ToolResultSchema.parse({
        toolCallId: toolCall.id,
        success: true,
        sceneVersion: updatedScene.version,
        changedObjectIds: [toolCall.arguments.id],
      })

      this.completedCalls.set(toolCall.id, result)

      return structuredClone(result)
    } catch (error) {
      if (error instanceof SceneStoreError) {
        return ToolResultSchema.parse({
          toolCallId: toolCall.id,
          success: false,
          sceneVersion: this.sceneStore.getSnapshot().version,
          changedObjectIds: [],
          error: {
            code: error.code,
            message: error.message,
            retryable: error.code === "VERSION_CONFLICT",
          },
        })
      }

      return ToolResultSchema.parse({
        toolCallId: toolCall.id,
        success: false,
        sceneVersion: this.sceneStore.getSnapshot().version,
        changedObjectIds: [],
        error: {
          code: "INTERNAL_ERROR",
          message:
            error instanceof Error
              ? error.message
              : "Unknown tool execution error",
          retryable: true,
        },
      })
    }
  }
}
