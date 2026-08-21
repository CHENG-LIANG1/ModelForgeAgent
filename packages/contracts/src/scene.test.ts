import { describe, expect, it } from "vitest"

import { SceneStateSchema } from "./scene.js"

describe("SceneStateSchema", () => {
  it("accepts a valid box scene", () => {
    const scene = {
      version: 0,
      objects: [
        {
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
      ],
    }

    const result = SceneStateSchema.safeParse(scene)

    expect(result.success).toBe(true)

    if (result.success) {
      expect(result.data.objects[0]?.id).toBe("radio-body")
    }
  })

    it("rejects duplicate object ids", () => {
    const radioBody = {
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

    const result = SceneStateSchema.safeParse({
      version: 1,
      objects: [radioBody, { ...radioBody }],
    })

    expect(result.success).toBe(false)

    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) => issue.message === "Duplicate object id: radio-body",
        ),
      ).toBe(true)
    }
  })
})