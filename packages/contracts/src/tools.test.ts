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
})