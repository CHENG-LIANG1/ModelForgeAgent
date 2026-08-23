import { describe, expect, it } from "vitest"

import { ToolCallSchema } from "./tools.js"

describe("ToolCallSchema", () => {
  it("accepts a valid create_primitive tool call", () => {
    const toolCall = {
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

    const result = ToolCallSchema.safeParse(toolCall)

    expect(result.success).toBe(true)

    if (result.success) {
      expect(result.data.name).toBe("create_primitive")
      expect(result.data.arguments.id).toBe("radio-body")
    }
  })

  it("accepts a valid update_transform tool call", () => {
    const result = ToolCallSchema.safeParse({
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
    })

    expect(result.success).toBe(true)

    if (result.success) {
      expect(result.data.name).toBe("update_transform")
      expect(result.data.arguments.id).toBe("radio-body")
    }
  })

  it("rejects an invalid update_transform", () => {
    const result = ToolCallSchema.safeParse({
      id: "call-002",
      name: "update_transform",
      expectedSceneVersion: 1,
      arguments: {
        id: "radio-body",
        transform: {
          position: [2, 0],
          rotation: [0, 0, 0],
          scale: [1, 0, 1],
        },
      },
    })

    expect(result.success).toBe(false)
  })

  it("accepts a valid update_material tool call", () => {
    const result = ToolCallSchema.safeParse({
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
    })

    expect(result.success).toBe(true)

    if (result.success) {
      expect(result.data.name).toBe("update_material")
      expect(result.data.arguments.id).toBe("radio-body")
    }
  })

  it("rejects an invalid update_material", () => {
    const result = ToolCallSchema.safeParse({
      id: "call-003",
      name: "update_material",
      expectedSceneVersion: 2,
      arguments: {
        id: "radio-body",
        material: {
          color: "red",
          roughness: 2,
          metalness: 0,
        },
      },
    })

    expect(result.success).toBe(false)
  })
})
