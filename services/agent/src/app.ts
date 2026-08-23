/**
 * ModelForge Agent 的 Fastify 应用定义。
 *
 * 作用：
 * - 创建 Fastify 实例。
 * - 初始化 SceneStore 和 ToolExecutor。
 * - 注册健康检查、场景读取、工具执行和 Agent 接口。
 * - 将领域错误映射为对应的 HTTP 状态码。
 *
 * 本文件只负责组装应用，不负责监听端口。
 * 这样测试时可以使用 Fastify inject，无需启动真实服务器。
 */

import Fastify, { type FastifyInstance } from "fastify"

import type { ToolErrorCode } from "@modelforge/contracts"

import { registerAgentRoutes } from "./agent-routes.js"
import type { ModelClient } from "./agent-loop.js"
import { AgentTaskManager } from "./agent-task-manager.js"
import { ModelRuntime } from "./model-runtime.js"
import { SceneStore } from "./scene-store.js"
import { ToolExecutor } from "./tool-executor.js"

export interface BuildAppOptions {
  logger?: boolean
  modelClient?: ModelClient
}

function statusCodeForToolError(code: ToolErrorCode): number {
  switch (code) {
    case "INVALID_ARGUMENTS":
      return 400

    case "VERSION_CONFLICT":
    case "OBJECT_ALREADY_EXISTS":
      return 409

    case "OBJECT_NOT_FOUND":
      return 404

    case "INTERNAL_ERROR":
      return 500
  }
}

export function buildApp(
  options: BuildAppOptions = {},
): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 20 * 1024 * 1024,
  })

  const sceneStore = new SceneStore()
  const toolExecutor = new ToolExecutor(sceneStore)
  const modelRuntime = new ModelRuntime(options.modelClient)
  const taskManager = new AgentTaskManager(
    () => modelRuntime.getClient(),
    sceneStore,
    toolExecutor,
  )

  registerAgentRoutes(app, {
    getModelClient: () => modelRuntime.getClient(),
    sceneStore,
    toolExecutor,
    taskManager,
  })

  app.get("/health", async () => {
    return {
      status: "ok",
      service: "modelforge-agent",
      modelConfigured: modelRuntime.getClient() !== undefined,
    }
  })

  app.get("/model/config", async () => {
    return modelRuntime.getConfiguration()
  })

  app.put("/model/config", async (request, reply) => {
    try {
      return reply.code(200).send(modelRuntime.configure(request.body))
    } catch {
      return reply.code(400).send({
        success: false,
        error: {
          code: "INVALID_MODEL_CONFIGURATION",
          message: "Model configuration is invalid",
        },
      })
    }
  })

  app.put("/model/active", async (request, reply) => {
    try {
      return reply.code(200).send(modelRuntime.activate(request.body))
    } catch {
      return reply.code(404).send({
        success: false,
        error: { code: "MODEL_NOT_FOUND", message: "Configured model was not found" },
      })
    }
  })

  app.put("/models/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string }
      return reply.code(200).send(modelRuntime.update(id, request.body))
    } catch {
      return reply.code(400).send({
        success: false,
        error: { code: "MODEL_UPDATE_FAILED", message: "Model configuration could not be updated" },
      })
    }
  })

  app.delete("/models/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string }
      return reply.code(200).send(modelRuntime.remove(id))
    } catch {
      return reply.code(404).send({
        success: false,
        error: { code: "MODEL_NOT_FOUND", message: "Configured model was not found" },
      })
    }
  })

  app.get("/scene", async () => {
    return sceneStore.getSnapshot()
  })

  app.post("/scene/reset", async (_request, reply) => {
    toolExecutor.reset()
    return reply.code(200).send(sceneStore.reset())
  })

  app.put("/scene", async (request, reply) => {
    try {
      toolExecutor.reset()
      return reply.code(200).send(sceneStore.replace(request.body))
    } catch {
      return reply.code(400).send({
        success: false,
        error: { code: "INVALID_SCENE", message: "Scene snapshot is invalid" },
      })
    }
  })

  app.post("/tools/execute", async (request, reply) => {
    const result = toolExecutor.execute(request.body)

    if (!result.success) {
      return reply
        .code(statusCodeForToolError(result.error.code))
        .send(result)
    }

    return reply.code(200).send(result)
  })

  return app
}
