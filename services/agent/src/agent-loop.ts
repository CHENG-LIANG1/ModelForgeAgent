import type {
  AgentRunResult,
  AgentImage,
  AgentStep,
  SceneState,
} from "@modelforge/contracts"

export type {
  AgentRunResult,
  AgentStep,
} from "@modelforge/contracts"

import { SceneStore } from "./scene-store.js"
import { ToolExecutor } from "./tool-executor.js"

/**
 * 每一轮发送给模型的完整上下文。
 *
 * 模型不仅需要知道用户最初的目标，还需要看到当前场景和之前的执行记录，
 * 才能判断下一步应该调用什么工具，以及任务是否已经完成。
 */
export interface AgentModelInput {
  /** 用户想要 Agent 完成的最终目标。 */
  goal: string
  /** 当前是第几轮，从 1 开始。 */
  iteration: number
  /** 调用模型前的场景快照。 */
  scene: SceneState
  /** 之前所有工具调用及其结果。 */
  history: AgentStep[]
  /** 用户随任务提供的视觉参考。 */
  images: AgentImage[]
}

/**
 * 模型每轮只能做出两类决定：
 * - tool_call：继续调用工具修改场景。
 * - finish：不再调用工具，结束本次 Agent 任务。
 */
export type AgentDecision =
  | {
      type: "tool_call"
      /** 先保留为 unknown，交给 ToolExecutor 使用 Zod 做运行时校验。 */
      toolCall: unknown
      /** 模型对本次决定的可选说明，可用于调试和展示执行轨迹。 */
      reasoning?: string
    }
  | {
      type: "finish"
      /** Agent 完成任务后返回给用户的最终说明。 */
      message: string
    }

/**
 * 模型供应商的统一接口。
 *
 * AgentLoop 只依赖这个接口，不直接依赖 OpenAI、Claude 或本地模型。
 * 测试时可以传入 FakeModelClient，从而避免真实网络请求和 API 费用。
 */
export interface ModelClient {
  decide(input: AgentModelInput): Promise<AgentDecision>
}

/** 控制一次 Agent 运行行为的可选参数。 */
export interface AgentRunOptions {
  /** 最大循环次数，用于防止模型陷入无限工具调用。 */
  maxIterations?: number
  /** Node 标准取消信号，外部可以用 AbortController 中止任务。 */
  signal?: AbortSignal
  /** 每执行完一步触发一次，后续可用于日志或 SSE 实时进度推送。 */
  onStep?: (step: AgentStep) => void
  /** Optional image references sent to the model on every planning turn. */
  images?: AgentImage[]
  /**
   * Cooperative pause checkpoint supplied by the task manager.
   * Returning false stops the run as an aborted task.
   */
  waitUntilRunnable?: () => Promise<boolean>
}

/**
 * Agent 核心循环调度器。
 *
 * 它本身不负责理解自然语言，也不直接修改场景：
 * ModelClient 负责做决定，ToolExecutor 负责执行工具，
 * SceneStore 负责保存场景，AgentLoop 只负责协调三者。
 */
export class AgentLoop {
  constructor(
    private readonly modelClient: ModelClient,
    private readonly sceneStore: SceneStore,
    private readonly toolExecutor: ToolExecutor,
  ) {}

  async run(
    goal: string,
    options: AgentRunOptions = {},
  ): Promise<AgentRunResult> {
    // 去掉首尾空白，避免把只有空格的字符串当作有效目标。
    const normalizedGoal = goal.trim()

    if (normalizedGoal.length === 0) {
      throw new Error("Agent goal cannot be empty")
    }

    // 调用方没有指定时，默认最多执行 10 轮。
    const maxIterations = options.maxIterations ?? 10

    // 同时限制类型和范围，避免无限循环或异常大的 API 消耗。
    if (
      !Number.isInteger(maxIterations) ||
      maxIterations < 1 ||
      maxIterations > 50
    ) {
      throw new Error(
        "maxIterations must be an integer between 1 and 50",
      )
    }

    // steps 只属于本次 run() 调用，不会与其他 Agent 任务共享。
    const steps: AgentStep[] = []

    const abortedResult = (): AgentRunResult => ({
      status: "aborted",
      scene: this.sceneStore.getSnapshot(),
      steps: structuredClone(steps),
    })

    const canContinue = async (): Promise<boolean> => {
      if (options.signal?.aborted) return false
      if (options.waitUntilRunnable !== undefined) {
        const runnable = await options.waitUntilRunnable()
        if (!runnable) return false
      }
      return !options.signal?.aborted
    }

    for (
      let iteration = 1;
      iteration <= maxIterations;
      iteration += 1
    ) {
      // 在调用模型前检查一次取消状态，已取消时不再产生新的模型请求。
      if (!(await canContinue())) return abortedResult()

      // await 只暂停当前 run()，不会阻塞整个 Node.js 进程处理其他任务。
      const decision = await this.modelClient.decide({
        goal: normalizedGoal,
        iteration,
        // 每轮都读取最新快照，让模型看到上一轮工具造成的场景变化。
        scene: this.sceneStore.getSnapshot(),
        // 传入副本，防止模型客户端意外修改 Agent 内部的历史数组。
        history: structuredClone(steps),
        images: structuredClone(options.images ?? []),
      })

      // 模型请求期间也可能收到取消信号，所以返回后需要再次检查。
      // Pause requested during the model call takes effect before a tool can
      // mutate the scene. Resuming continues with this exact decision.
      if (!(await canContinue())) return abortedResult()

      // finish 是联合类型的判别字段；进入该分支后 TypeScript 知道 message 存在。
      if (decision.type === "finish") {
        return {
          status: "completed",
          finalMessage: decision.message,
          scene: this.sceneStore.getSnapshot(),
          steps: structuredClone(steps),
        }
      }

      // toolCall 来自外部模型，不能直接信任；ToolExecutor 会负责解析和校验。
      const toolResult = this.toolExecutor.execute(
        decision.toolCall,
      )

      // 同时记录成功和失败结果，使模型下一轮能根据错误决定是否修正重试。
      const step: AgentStep = {
        iteration,
        toolCall: structuredClone(decision.toolCall),
        toolResult,
        ...(decision.reasoning === undefined
          ? {}
          : { reasoning: decision.reasoning }),
      }

      steps.push(step)
      // 给回调传副本，防止回调代码修改内部步骤记录。
      options.onStep?.(structuredClone(step))
    }

    // 循环耗尽但模型没有 finish 时，返回明确状态，而不是悄悄假装完成。
    return {
      status: "max_iterations",
      scene: this.sceneStore.getSnapshot(),
      steps: structuredClone(steps),
    }
  }
}
