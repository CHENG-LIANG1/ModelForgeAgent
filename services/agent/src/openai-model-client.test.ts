import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import type { AgentModelInput } from "./agent-loop.js"
import { OpenAICompatibleModelClient } from "./openai-model-client.js"

const { createCompletionMock } = vi.hoisted(() => ({
  createCompletionMock: vi.fn(),
}))

vi.mock("openai", () => ({
  default: class MockOpenAI {
    readonly chat = {
      completions: {
        create: createCompletionMock,
      },
    }
  },
}))

function createModelInput(): AgentModelInput {
  return {
    goal: "Create a retro radio",
    iteration: 1,
    scene: {
      version: 3,
      objects: [],
    },
    history: [],
    images: [],
  }
}

function createPrimitiveArguments() {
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

function createClient() {
  return new OpenAICompatibleModelClient({
    apiKey: "test-api-key",
    model: "k3",
    baseURL: "https://api.kimi.com/coding/v1",
  })
}

describe("OpenAICompatibleModelClient", () => {
  beforeEach(() => {
    createCompletionMock.mockReset()
  })

  it("converts a Chat Completions function call into a tool decision", async () => {
    createCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "call-kimi-001",
                type: "function",
                function: {
                  name: "create_primitive",
                  arguments: JSON.stringify(
                    createPrimitiveArguments(),
                  ),
                },
              },
            ],
          },
        },
      ],
    })

    const decision = await createClient().decide(
      createModelInput(),
    )

    expect(decision).toEqual({
      type: "tool_call",
      toolCall: {
        id: "call-kimi-001",
        name: "create_primitive",
        expectedSceneVersion: 3,
        arguments: createPrimitiveArguments(),
      },
    })

    expect(createCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "k3",
        tool_choice: "auto",
        parallel_tool_calls: false,
        messages: [
          expect.objectContaining({ role: "system" }),
          expect.objectContaining({ role: "user" }),
        ],
        tools: expect.arrayContaining([
          expect.objectContaining({
            function: expect.objectContaining({
              name: "create_primitive",
            }),
          }),
          expect.objectContaining({
            function: expect.objectContaining({
              name: "update_transform",
            }),
          }),
          expect.objectContaining({
            function: expect.objectContaining({
              name: "update_material",
            }),
          }),
        ]),
      }),
    )

    const request = createCompletionMock.mock.calls[0]?.[0]
    const userMessage = request.messages[1]

    expect(userMessage.content).toContain(
      "Create a retro radio",
    )
    expect(userMessage.content).toContain('"version": 3')
    expect(userMessage.content).toContain(
      '"previousSteps": []',
    )
  })

  it("converts assistant text into a finish decision", async () => {
    createCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            content:
              "The requested scene has been completed.",
            tool_calls: [],
          },
        },
      ],
    })

    await expect(
      createClient().decide(createModelInput()),
    ).resolves.toEqual({
      type: "finish",
      message:
        "The requested scene has been completed.",
    })
  })

  it("sends image references as multimodal user content", async () => {
    createCompletionMock.mockResolvedValue({ choices: [{ message: { content: "Done", tool_calls: [] } }] })
    const input = createModelInput()
    input.images = [{ name: "reference.png", mimeType: "image/png", dataUrl: "data:image/png;base64,aGVsbG8=" }]

    await createClient().decide(input)
    expect(createCompletionMock.mock.calls[0]?.[0].messages[1].content).toEqual([
      expect.objectContaining({ type: "text" }),
      { type: "image_url", image_url: { url: "data:image/png;base64,aGVsbG8=", detail: "auto" } },
    ])
  })

  it("converts an update_transform function call", async () => {
    createCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "call-kimi-transform",
                type: "function",
                function: {
                  name: "update_transform",
                  arguments: JSON.stringify({
                    id: "radio-body",
                    transform: {
                      position: [2, 0, 0],
                      rotation: [0, 1.57, 0],
                      scale: [1, 1, 1],
                    },
                  }),
                },
              },
            ],
          },
        },
      ],
    })

    await expect(
      createClient().decide(createModelInput()),
    ).resolves.toEqual({
      type: "tool_call",
      toolCall: {
        id: "call-kimi-transform",
        name: "update_transform",
        expectedSceneVersion: 3,
        arguments: {
          id: "radio-body",
          transform: {
            position: [2, 0, 0],
            rotation: [0, 1.57, 0],
            scale: [1, 1, 1],
          },
        },
      },
    })
  })

  it("converts an update_material function call", async () => {
    createCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "call-kimi-material",
                type: "function",
                function: {
                  name: "update_material",
                  arguments: JSON.stringify({
                    id: "radio-body",
                    material: {
                      color: "#ff0000",
                      roughness: 0.9,
                      metalness: 0.1,
                    },
                  }),
                },
              },
            ],
          },
        },
      ],
    })

    await expect(
      createClient().decide(createModelInput()),
    ).resolves.toEqual({
      type: "tool_call",
      toolCall: {
        id: "call-kimi-material",
        name: "update_material",
        expectedSceneVersion: 3,
        arguments: {
          id: "radio-body",
          material: {
            color: "#ff0000",
            roughness: 0.9,
            metalness: 0.1,
          },
        },
      },
    })
  })

  it("passes malformed arguments to ToolExecutor for validation", async () => {
    createCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "call-kimi-invalid",
                type: "function",
                function: {
                  name: "create_primitive",
                  arguments: "{invalid-json",
                },
              },
            ],
          },
        },
      ],
    })

    await expect(
      createClient().decide(createModelInput()),
    ).resolves.toEqual({
      type: "tool_call",
      toolCall: {
        id: "call-kimi-invalid",
        name: "create_primitive",
        expectedSceneVersion: 3,
        arguments: "{invalid-json",
      },
    })
  })

  it("rejects a response without a choice", async () => {
    createCompletionMock.mockResolvedValue({
      choices: [],
    })

    await expect(
      createClient().decide(createModelInput()),
    ).rejects.toThrow(
      "Model response did not contain a choice",
    )
  })

  it("rejects empty configuration values", () => {
    expect(
      () =>
        new OpenAICompatibleModelClient({
          apiKey: "   ",
          model: "k3",
        }),
    ).toThrow("Model API key cannot be empty")

    expect(
      () =>
        new OpenAICompatibleModelClient({
          apiKey: "test-api-key",
          model: "   ",
        }),
    ).toThrow("Model name cannot be empty")
  })
})
