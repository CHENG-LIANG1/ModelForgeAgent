/**
 * Fastify HTTP 接口的集成测试。
 *
 * 作用：
 * - 验证健康检查接口。
 * - 验证场景查询接口。
 * - 验证工具执行接口能够修改场景。
 * - 验证领域错误会转换成正确的 HTTP 状态码。
 *
 * 测试使用 Fastify inject() 模拟 HTTP 请求，
 * 不需要启动真实服务器，也不会占用 3001 端口。
 */

import type { FastifyInstance } from "fastify"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { buildApp } from "./app.js"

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

describe("Fastify app", () => {
  let app: FastifyInstance

  beforeEach(() => {
    // 每个测试创建独立应用，避免场景状态互相影响。
    app = buildApp({ logger: false })
  })

  afterEach(async () => {
    // 释放 Fastify 创建的资源和插件。
    await app.close()
  })

  it("returns service health information", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health",
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      status: "ok",
      service: "modelforge-agent",
      modelConfigured: false,
    })
  })

  it("returns an empty initial scene", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/scene",
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      version: 0,
      objects: [],
    })
  })

  it("configures a model without returning its API key", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/model/config",
      payload: {
        provider: "kimi",
        model: "k3",
        baseURL: "https://api.kimi.com/coding/v1",
        apiKey: "temporary-test-key",
      },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      id: "kimi:k3",
      provider: "kimi",
      model: "k3",
      baseURL: "https://api.kimi.com/coding/v1",
      configured: true,
      availableModels: [
        { id: "kimi:k3", provider: "kimi", model: "k3", baseURL: "https://api.kimi.com/coding/v1" },
      ],
    })
    expect(response.body).not.toContain("temporary-test-key")

    const healthResponse = await app.inject({
      method: "GET",
      url: "/health",
    })
    expect(healthResponse.json()).toMatchObject({
      modelConfigured: true,
    })
  })

  it("keeps configured models and switches the active model", async () => {
    for (const model of ["k3", "vision-model"]) {
      await app.inject({ method: "PUT", url: "/model/config", payload: { provider: "kimi", model, baseURL: "https://api.kimi.com/coding/v1", apiKey: `key-${model}` } })
    }

    const response = await app.inject({ method: "PUT", url: "/model/active", payload: { id: "kimi:k3" } })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      id: "kimi:k3",
      model: "k3",
      availableModels: [
        { id: "kimi:k3", model: "k3" },
        { id: "kimi:vision-model", model: "vision-model" },
      ],
    })
  })

  it("updates and deletes configured models", async () => {
    await app.inject({ method: "PUT", url: "/model/config", payload: { provider: "kimi", model: "k3", baseURL: "https://api.kimi.com/coding/v1", apiKey: "key-k3" } })
    await app.inject({ method: "PUT", url: "/model/config", payload: { provider: "openai-compatible", model: "vision", baseURL: "https://models.example.com/v1", apiKey: "key-vision" } })

    const update = await app.inject({ method: "PUT", url: "/models/openai-compatible%3Avision", payload: { provider: "openai-compatible", model: "vision-v2", baseURL: "https://models.example.com/v2" } })
    expect(update.statusCode).toBe(200)
    expect(update.json()).toMatchObject({ model: "vision-v2", baseURL: "https://models.example.com/v2" })

    const remove = await app.inject({ method: "DELETE", url: "/models/openai-compatible%3Avision" })
    expect(remove.statusCode).toBe(200)
    expect(remove.json()).toMatchObject({ id: "kimi:k3", model: "k3", configured: true })
    expect(remove.json().availableModels).toHaveLength(1)
  })

  it("rejects invalid model configuration", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/model/config",
      payload: {
        provider: "kimi",
        model: "",
        baseURL: "not-a-url",
        apiKey: "",
      },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({
      error: { code: "INVALID_MODEL_CONFIGURATION" },
    })
  })

  it("executes a tool call and exposes the updated scene", async () => {
    const executeResponse = await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: createRadioBodyToolCall(),
    })

    expect(executeResponse.statusCode).toBe(200)
    expect(executeResponse.json()).toEqual({
      toolCallId: "call-001",
      success: true,
      sceneVersion: 1,
      changedObjectIds: ["radio-body"],
    })

    const sceneResponse = await app.inject({
      method: "GET",
      url: "/scene",
    })

    expect(sceneResponse.statusCode).toBe(200)
    expect(sceneResponse.json()).toMatchObject({
      version: 1,
      objects: [
        {
          id: "radio-body",
          name: "Radio Body",
        },
      ],
    })
  })

  it("resets the scene and clears completed tool calls", async () => {
    await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: createRadioBodyToolCall(),
    })

    const resetResponse = await app.inject({
      method: "POST",
      url: "/scene/reset",
    })

    expect(resetResponse.statusCode).toBe(200)
    expect(resetResponse.json()).toEqual({
      version: 0,
      objects: [],
    })

    const replayResponse = await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: createRadioBodyToolCall(),
    })

    expect(replayResponse.statusCode).toBe(200)
    expect(replayResponse.json()).toMatchObject({
      success: true,
      sceneVersion: 1,
    })
  })

  it("restores a validated scene snapshot", async () => {
    const scene = { version: 4, objects: [createRadioBodyToolCall().arguments] }
    const response = await app.inject({ method: "PUT", url: "/scene", payload: scene })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(scene)
  })

  it("returns 400 for invalid tool arguments", async () => {
    const toolCall = createRadioBodyToolCall()
    toolCall.arguments.geometry.width = -1

    const response = await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: toolCall,
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({
      success: false,
      error: {
        code: "INVALID_ARGUMENTS",
        retryable: false,
      },
    })
  })

  it("returns 409 for a stale scene version", async () => {
    await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: createRadioBodyToolCall(),
    })

    const staleToolCall = createRadioBodyToolCall()
    staleToolCall.id = "call-002"
    staleToolCall.arguments.id = "speaker-left"

    const response = await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: staleToolCall,
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({
      success: false,
      error: {
        code: "VERSION_CONFLICT",
        retryable: true,
      },
    })
  })

  it("returns 404 when update_transform targets a missing object", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/tools/execute",
      payload: {
        id: "call-transform-001",
        name: "update_transform",
        expectedSceneVersion: 0,
        arguments: {
          id: "missing-object",
          transform: {
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
        },
      },
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({
      success: false,
      error: {
        code: "OBJECT_NOT_FOUND",
        retryable: false,
      },
    })
  })
})
