import type {
  AgentRunRequest,
  AgentRunResult,
  AgentTaskSnapshot,
} from "@modelforge/contracts"

import { AgentLoop, type ModelClient } from "./agent-loop.js"
import { SceneStore } from "./scene-store.js"
import { ToolExecutor } from "./tool-executor.js"

interface AgentTaskRecord {
  id: string
  status: AgentTaskSnapshot["status"]
  createdAt: string
  updatedAt: string
  stepCount: number
  controller: AbortController
  pauseGate: PauseGate
  request: AgentRunRequest
  modelClient: ModelClient
  result?: AgentRunResult
  error?: string
}

class PauseGate {
  private paused = false
  private waiters = new Set<() => void>()

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
    for (const resolve of this.waiters) resolve()
    this.waiters.clear()
  }

  async wait(signal: AbortSignal): Promise<boolean> {
    while (this.paused && !signal.aborted) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          signal.removeEventListener("abort", finish)
          this.waiters.delete(finish)
          resolve()
        }
        this.waiters.add(finish)
        signal.addEventListener("abort", finish, { once: true })
      })
    }
    return !signal.aborted
  }
}

export class AgentTaskManager {
  private readonly tasks = new Map<string, AgentTaskRecord>()

  constructor(
    private readonly getModelClient: () => ModelClient | undefined,
    private readonly sceneStore: SceneStore,
    private readonly toolExecutor: ToolExecutor,
  ) {}

  create(request: AgentRunRequest): AgentTaskSnapshot | undefined {
    const modelClient = this.getModelClient()
    if (modelClient === undefined) return undefined

    const now = new Date().toISOString()
    const task: AgentTaskRecord = {
      id: crypto.randomUUID(),
      status: "running",
      createdAt: now,
      updatedAt: now,
      stepCount: 0,
      controller: new AbortController(),
      pauseGate: new PauseGate(),
      request: structuredClone(request),
      modelClient,
    }

    this.tasks.set(task.id, task)
    void this.execute(task)
    return this.snapshot(task)
  }

  get(id: string): AgentTaskSnapshot | undefined {
    const task = this.tasks.get(id)
    return task === undefined ? undefined : this.snapshot(task)
  }

  pause(id: string): AgentTaskSnapshot | undefined {
    const task = this.tasks.get(id)
    if (task === undefined) return undefined
    if (task.status === "running") {
      task.status = "paused"
      task.updatedAt = new Date().toISOString()
      task.pauseGate.pause()
    }
    return this.snapshot(task)
  }

  resume(id: string): AgentTaskSnapshot | undefined {
    const task = this.tasks.get(id)
    if (task === undefined) return undefined
    if (task.status === "paused") {
      task.status = "running"
      task.updatedAt = new Date().toISOString()
      task.pauseGate.resume()
    }
    return this.snapshot(task)
  }

  cancel(id: string): AgentTaskSnapshot | undefined {
    const task = this.tasks.get(id)
    if (task === undefined) return undefined
    if (task.status === "running" || task.status === "paused") {
      task.status = "cancelled"
      task.updatedAt = new Date().toISOString()
      task.controller.abort()
      task.pauseGate.resume()
    }
    return this.snapshot(task)
  }

  private async execute(task: AgentTaskRecord): Promise<void> {
    const agentLoop = new AgentLoop(
      task.modelClient,
      this.sceneStore,
      this.toolExecutor,
    )

    try {
      const result = await agentLoop.run(task.request.goal, {
        maxIterations: task.request.maxIterations,
        images: task.request.images,
        signal: task.controller.signal,
        waitUntilRunnable: () => task.pauseGate.wait(task.controller.signal),
        onStep: () => {
          task.stepCount += 1
          task.updatedAt = new Date().toISOString()
        },
      })

      task.result = result
      if (task.status !== "cancelled") {
        task.status = result.status === "aborted" ? "cancelled" : "completed"
      }
      task.updatedAt = new Date().toISOString()
    } catch (error) {
      task.status = "failed"
      task.error = error instanceof Error ? error.message : "Agent task failed"
      task.updatedAt = new Date().toISOString()
    }
  }

  private snapshot(task: AgentTaskRecord): AgentTaskSnapshot {
    return {
      id: task.id,
      status: task.status,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      stepCount: task.stepCount,
      ...(task.result === undefined ? {} : { result: structuredClone(task.result) }),
      ...(task.error === undefined ? {} : { error: task.error }),
    }
  }
}
