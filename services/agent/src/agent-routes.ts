import {
  AgentRunRequestSchema,
  AgentRunResultSchema,
} from "@modelforge/contracts"
import type { FastifyInstance } from "fastify"

import { AgentLoop, type ModelClient } from "./agent-loop.js"
import { AgentTaskManager } from "./agent-task-manager.js"
import { SceneStore } from "./scene-store.js"
import { ToolExecutor } from "./tool-executor.js"

export interface AgentRouteDependencies {
  getModelClient: () => ModelClient | undefined
  sceneStore: SceneStore
  toolExecutor: ToolExecutor
  taskManager: AgentTaskManager
}

function describeError(error: unknown): {
  name: string
  message: string
} {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    }
  }

  return {
    name: "UnknownError",
    message: "Unknown model execution error",
  }
}

export function registerAgentRoutes(
  app: FastifyInstance,
  dependencies: AgentRouteDependencies,
): void {
  app.post("/agent/tasks", async (request, reply) => {
    const parsedRequest = AgentRunRequestSchema.safeParse(request.body)
    if (!parsedRequest.success) {
      return reply.code(400).send({
        success: false,
        error: { code: "INVALID_AGENT_REQUEST", message: "Agent request validation failed", issues: parsedRequest.error.issues },
      })
    }

    const task = dependencies.taskManager.create(parsedRequest.data)
    if (task === undefined) {
      return reply.code(503).send({
        success: false,
        error: { code: "MODEL_NOT_CONFIGURED", message: "Configure a model before running the Agent" },
      })
    }
    return reply.code(202).send(task)
  })

  app.get("/agent/tasks/:id", async (request, reply) => {
    const { id } = request.params as { id: string }
    const task = dependencies.taskManager.get(id)
    return task === undefined
      ? reply.code(404).send({ success: false, error: { code: "TASK_NOT_FOUND", message: "Agent task was not found" } })
      : reply.code(200).send(task)
  })

  for (const action of ["pause", "resume", "cancel"] as const) {
    app.post(`/agent/tasks/:id/${action}`, async (request, reply) => {
      const { id } = request.params as { id: string }
      const task = dependencies.taskManager[action](id)
      return task === undefined
        ? reply.code(404).send({ success: false, error: { code: "TASK_NOT_FOUND", message: "Agent task was not found" } })
        : reply.code(200).send(task)
    })
  }

  app.post("/agent/run", async (request, reply) => {
    const parsedRequest = AgentRunRequestSchema.safeParse(
      request.body,
    )

    if (!parsedRequest.success) {
      return reply.code(400).send({
        success: false,
        error: {
          code: "INVALID_AGENT_REQUEST",
          message: "Agent request validation failed",
          issues: parsedRequest.error.issues,
        },
      })
    }

    const modelClient = dependencies.getModelClient()

    if (modelClient === undefined) {
      return reply.code(503).send({
        success: false,
        error: {
          code: "MODEL_NOT_CONFIGURED",
          message:
            "Set KIMI_API_KEY before running the Agent",
        },
      })
    }

    const agentLoop = new AgentLoop(
      modelClient,
      dependencies.sceneStore,
      dependencies.toolExecutor,
    )

    let result: Awaited<ReturnType<AgentLoop["run"]>>

    try {
      result = await agentLoop.run(parsedRequest.data.goal, {
        maxIterations: parsedRequest.data.maxIterations,
        images: parsedRequest.data.images,
        onStep(step) {
          request.log.info(
            {
              iteration: step.iteration,
              toolCallId: step.toolResult.toolCallId,
              toolSuccess: step.toolResult.success,
              sceneVersion: step.toolResult.sceneVersion,
            },
            "Agent step completed",
          )
        },
      })
    } catch (error) {
      const details = describeError(error)

      // 只记录错误类型和消息，绝不记录客户端配置或请求头。
      request.log.error(
        {
          errorName: details.name,
          errorMessage: details.message,
        },
        "Agent model execution failed",
      )

      return reply.code(502).send({
        success: false,
        error: {
          code: "MODEL_EXECUTION_FAILED",
          message: "The model could not complete this Agent run",
        },
      })
    }

    const parsedResult = AgentRunResultSchema.safeParse(result)

    if (!parsedResult.success) {
      request.log.error(
        {
          issues: parsedResult.error.issues,
        },
        "Agent produced an invalid result",
      )

      return reply.code(500).send({
        success: false,
        error: {
          code: "INVALID_AGENT_RESULT",
          message: "Agent result validation failed",
        },
      })
    }

    return reply.code(200).send(parsedResult.data)
  })
}
