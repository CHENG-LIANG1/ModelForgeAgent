/**
 * SceneStore 的单元测试。
 *
 * 作用：
 * - 验证场景对象的添加行为。
 * - 验证每次成功修改都会递增场景版本。
 * - 后续补充版本冲突、重复对象和快照隔离测试。
 */

import { describe, expect, it } from "vitest"

import type { SceneObject } from "@modelforge/contracts"

import { SceneStore, SceneStoreError } from "./scene-store.js"

function createRadioBody(): SceneObject {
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

describe("SceneStore", () => {
  it("adds an object and increments the scene version", () => {
    const store = new SceneStore()

    const initialScene = store.getSnapshot()

    expect(initialScene.version).toBe(0)
    expect(initialScene.objects).toEqual([])

    const updatedScene = store.addObject(
      createRadioBody(),
      initialScene.version,
    )

    expect(updatedScene.version).toBe(1)
    expect(updatedScene.objects).toHaveLength(1)
    expect(updatedScene.objects[0]?.id).toBe("radio-body")
  }),
    it("rejects an update with a stale scene version", () => {
    const store = new SceneStore()

    store.addObject(createRadioBody(), 0)

    const leftSpeaker: SceneObject = {
      ...createRadioBody(),
      id: "speaker-left",
      name: "Left Speaker",
    }

    let thrownError: unknown

    try {
      store.addObject(leftSpeaker, 0)
    } catch (error) {
      thrownError = error
    }

    expect(thrownError).toBeInstanceOf(SceneStoreError)
    expect(thrownError).toMatchObject({
      code: "VERSION_CONFLICT",
    })

    const currentScene = store.getSnapshot()

    expect(currentScene.version).toBe(1)
    expect(currentScene.objects).toHaveLength(1)
  }),
    it("rejects an object with a duplicate id", () => {
    const store = new SceneStore()
    const radioBody = createRadioBody()

    store.addObject(radioBody, 0)

    let thrownError: unknown

    try {
      store.addObject(radioBody, 1)
    } catch (error) {
      thrownError = error
    }

    expect(thrownError).toBeInstanceOf(SceneStoreError)
    expect(thrownError).toMatchObject({
      code: "OBJECT_ALREADY_EXISTS",
    })

    const currentScene = store.getSnapshot()

    expect(currentScene.version).toBe(1)
    expect(currentScene.objects).toHaveLength(1)
  }),
    it("updates an object transform and increments the version", () => {
      const store = new SceneStore()

      store.addObject(createRadioBody(), 0)

      const updatedScene = store.updateTransform(
        "radio-body",
        {
          position: [2, 0, 0],
          rotation: [0, 1.57, 0],
          scale: [1, 1, 1],
        },
        1,
      )

      expect(updatedScene.version).toBe(2)
      expect(updatedScene.objects[0]?.transform).toEqual({
        position: [2, 0, 0],
        rotation: [0, 1.57, 0],
        scale: [1, 1, 1],
      })
    }),
    it("rejects a transform update for a missing object", () => {
      const store = new SceneStore()
      let thrownError: unknown

      try {
        store.updateTransform(
          "missing-object",
          {
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
          0,
        )
      } catch (error) {
        thrownError = error
      }

      expect(thrownError).toBeInstanceOf(SceneStoreError)
      expect(thrownError).toMatchObject({
        code: "OBJECT_NOT_FOUND",
      })
      expect(store.getSnapshot()).toEqual({
        version: 0,
        objects: [],
      })
    }),
    it("updates an object material and increments the version", () => {
      const store = new SceneStore()

      store.addObject(createRadioBody(), 0)

      const updatedScene = store.updateMaterial(
        "radio-body",
        {
          color: "#ff0000",
          roughness: 0.9,
          metalness: 0.1,
        },
        1,
      )

      expect(updatedScene.version).toBe(2)
      expect(updatedScene.objects[0]?.material).toEqual({
        color: "#ff0000",
        roughness: 0.9,
        metalness: 0.1,
      })
    })
})
