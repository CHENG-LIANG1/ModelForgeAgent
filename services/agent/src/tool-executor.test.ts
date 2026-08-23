/**
 * ToolExecutor 的完整单元测试。
 *
 * 验证范围：
 * - 合法 Tool Call 能正确修改场景。
 * - 相同 Tool Call ID 重放时不会重复执行。
 * - 非法参数会在执行前被拒绝。
 * - 旧场景版本会触发版本冲突。
 * - 不同调用不能重复创建相同 ID 的对象。
 */

import { describe, expect, it } from "vitest"

import { SceneStore } from "./scene-store.js"
import { ToolExecutor } from "./tool-executor.js"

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

function createUpdateTransformToolCall() {
  return {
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
  }
}

function createUpdateMaterialToolCall() {
  return {
    id: "call-003",
    name: "update_material",
    expectedSceneVersion: 1,
    arguments: {
      id: "radio-body",
      material: {
        color: "#ff0000",
        roughness: 0.9,
        metalness: 0.1,
      },
    },
  }
}

describe("ToolExecutor", () => {
  it("executes create_primitive and updates the scene", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)

    const result = executor.execute(createRadioBodyToolCall())

    expect(result).toEqual({
      toolCallId: "call-001",
      success: true,
      sceneVersion: 1,
      changedObjectIds: ["radio-body"],
    })

    const scene = sceneStore.getSnapshot()

    expect(scene.version).toBe(1)
    expect(scene.objects).toHaveLength(1)
    expect(scene.objects[0]?.id).toBe("radio-body")
  })

  it("does not execute a completed tool call twice", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)
    const toolCall = createRadioBodyToolCall()

    const firstResult = executor.execute(toolCall)
    const replayedResult = executor.execute(toolCall)

    expect(replayedResult).toEqual(firstResult)

    const scene = sceneStore.getSnapshot()

    expect(scene.version).toBe(1)
    expect(scene.objects).toHaveLength(1)
  })

  it("rejects invalid tool arguments", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)
    const invalidToolCall = createRadioBodyToolCall()

    invalidToolCall.arguments.geometry.width = -1

    const result = executor.execute(invalidToolCall)

    expect(result).toMatchObject({
      toolCallId: "call-001",
      success: false,
      sceneVersion: 0,
      changedObjectIds: [],
      error: {
        code: "INVALID_ARGUMENTS",
        retryable: false,
      },
    })

    expect(sceneStore.getSnapshot().objects).toEqual([])
  })

  it("returns VERSION_CONFLICT for a stale scene version", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)

    executor.execute(createRadioBodyToolCall())

    const staleToolCall = createRadioBodyToolCall()

    staleToolCall.id = "call-002"
    staleToolCall.arguments.id = "speaker-left"
    staleToolCall.arguments.name = "Left Speaker"

    const result = executor.execute(staleToolCall)

    expect(result).toMatchObject({
      toolCallId: "call-002",
      success: false,
      sceneVersion: 1,
      changedObjectIds: [],
      error: {
        code: "VERSION_CONFLICT",
        retryable: true,
      },
    })

    expect(sceneStore.getSnapshot().objects).toHaveLength(1)
  })

  it("rejects duplicate object ids from different tool calls", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)

    executor.execute(createRadioBodyToolCall())

    const duplicateToolCall = createRadioBodyToolCall()

    duplicateToolCall.id = "call-002"
    duplicateToolCall.expectedSceneVersion = 1

    const result = executor.execute(duplicateToolCall)

    expect(result).toMatchObject({
      toolCallId: "call-002",
      success: false,
      sceneVersion: 1,
      changedObjectIds: [],
      error: {
        code: "OBJECT_ALREADY_EXISTS",
        retryable: false,
      },
    })

    const scene = sceneStore.getSnapshot()

    expect(scene.version).toBe(1)
    expect(scene.objects).toHaveLength(1)
  })

  it("executes update_transform and updates the existing object", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)

    executor.execute(createRadioBodyToolCall())

    const result = executor.execute(
      createUpdateTransformToolCall(),
    )

    expect(result).toEqual({
      toolCallId: "call-002",
      success: true,
      sceneVersion: 2,
      changedObjectIds: ["radio-body"],
    })

    const scene = sceneStore.getSnapshot()

    expect(scene.version).toBe(2)
    expect(scene.objects[0]?.transform).toEqual({
      position: [2, 0, 0],
      rotation: [0, 1.57, 0],
      scale: [1, 1, 1],
    })
  })

  it("returns OBJECT_NOT_FOUND for a missing transform target", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)
    const toolCall = createUpdateTransformToolCall()

    toolCall.expectedSceneVersion = 0
    toolCall.arguments.id = "missing-object"

    const result = executor.execute(toolCall)

    expect(result).toMatchObject({
      toolCallId: "call-002",
      success: false,
      sceneVersion: 0,
      changedObjectIds: [],
      error: {
        code: "OBJECT_NOT_FOUND",
        retryable: false,
      },
    })

    expect(sceneStore.getSnapshot()).toEqual({
      version: 0,
      objects: [],
    })
  })

  it("replays a completed transform call without applying it twice", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)

    executor.execute(createRadioBodyToolCall())

    const toolCall = createUpdateTransformToolCall()
    const firstResult = executor.execute(toolCall)
    const replayedResult = executor.execute(toolCall)

    expect(replayedResult).toEqual(firstResult)
    expect(sceneStore.getSnapshot().version).toBe(2)
  })

  it("executes update_material and updates the existing object", () => {
    const sceneStore = new SceneStore()
    const executor = new ToolExecutor(sceneStore)

    executor.execute(createRadioBodyToolCall())

    const result = executor.execute(
      createUpdateMaterialToolCall(),
    )

    expect(result).toEqual({
      toolCallId: "call-003",
      success: true,
      sceneVersion: 2,
      changedObjectIds: ["radio-body"],
    })

    const scene = sceneStore.getSnapshot()

    expect(scene.version).toBe(2)
    expect(scene.objects[0]?.material).toEqual({
      color: "#ff0000",
      roughness: 0.9,
      metalness: 0.1,
    })
  })
})
