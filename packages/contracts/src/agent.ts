/**
 * Agent HTTP 接口的共享数据契约。
 *
 * 这个文件同时提供：
 * - Zod Schema：运行时校验外部 JSON。
 * - TypeScript 类型：编译时约束前后端代码。
 */

import { z } from "zod"

import { SceneStateSchema } from "./scene.js"
import { ToolResultSchema } from "./tools.js"

export const AgentImageSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    dataUrl: z
      .string()
      .max(7_500_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,/),
  })
  .strict()

/**
 * POST /agent/run 的请求体。
 */
export const AgentRunRequestSchema = z
  .object({
    /**
     * trim() 会删除首尾空格，
     * 防止只有空格的字符串通过校验。
     */
    goal: z
      .string()
      .trim()
      .min(1, "Agent goal cannot be empty")
      .max(
        4000,
        "Agent goal cannot exceed 4000 characters",
      ),

    /**
     * 限制 Agent 循环次数，避免无限调用模型。
     *
     * 客户端可以不传；Zod 解析后会自动补成 10。
     */
    maxIterations: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(10),

    /** Optional visual references supplied by the user. */
    images: z.array(AgentImageSchema).max(3).default([]),
  })
  .strict()

/**
 * Agent 每一轮工具调用的公开执行记录。
 */
export const AgentStepSchema = z
  .object({
    iteration: z.number().int().min(1).max(50),

    /**
     * Tool Call 来自外部模型，在 ToolExecutor 执行前不能信任，
     * 所以这里保留为 unknown。
     */
    toolCall: z.unknown(),

    /**
     * ToolResult 已经经过 contracts 包中的 Zod Schema 校验。
     */
    toolResult: ToolResultSchema,

    /**
     * 模型可以提供简短的步骤说明。
     * 不要求暴露模型内部思维过程。
     */
    reasoning: z.string().min(1).max(2000).optional(),
  })
  .strict()

/**
 * 三种响应都会包含最新场景和完整执行步骤。
 */
const AgentRunResultBaseSchema = z
  .object({
    scene: SceneStateSchema,
    steps: z.array(AgentStepSchema).max(50),
  })
  .strict()

/**
 * 模型主动结束任务。
 */
export const AgentCompletedRunSchema =
  AgentRunResultBaseSchema.extend({
    status: z.literal("completed"),
    finalMessage: z.string().min(1).max(5000),
  }).strict()

/**
 * 模型在规定轮数内没有主动结束。
 */
export const AgentMaxIterationsRunSchema =
  AgentRunResultBaseSchema.extend({
    status: z.literal("max_iterations"),
  }).strict()

/**
 * 调用方主动取消任务。
 */
export const AgentAbortedRunSchema =
  AgentRunResultBaseSchema.extend({
    status: z.literal("aborted"),
  }).strict()

/**
 * discriminatedUnion 使用 status 快速判断具体响应类型。
 */
export const AgentRunResultSchema =
  z.discriminatedUnion("status", [
    AgentCompletedRunSchema,
    AgentMaxIterationsRunSchema,
    AgentAbortedRunSchema,
  ])

/**
 * input 类型表示进入 Zod 解析前允许的数据。
 * 因为存在 default，maxIterations 可以省略。
 */
export type AgentRunRequestInput = z.input<
  typeof AgentRunRequestSchema
>

/**
 * output 类型表示通过 Zod 解析后的数据。
 * 此时 maxIterations 一定存在。
 */
export type AgentRunRequest = z.output<
  typeof AgentRunRequestSchema
>

export type AgentImage = z.infer<typeof AgentImageSchema>

export type AgentStep = z.infer<
  typeof AgentStepSchema
>

export type AgentCompletedRun = z.infer<
  typeof AgentCompletedRunSchema
>

export type AgentMaxIterationsRun = z.infer<
  typeof AgentMaxIterationsRunSchema
>

export type AgentAbortedRun = z.infer<
  typeof AgentAbortedRunSchema
>

export type AgentRunResult = z.infer<
  typeof AgentRunResultSchema
>

/** Public lifecycle state for a resumable Agent task. */
export const AgentTaskStatusSchema = z.enum([
  "running",
  "paused",
  "completed",
  "failed",
  "cancelled",
])

/** Polling response used by the web client to render task controls. */
export const AgentTaskSnapshotSchema = z
  .object({
    id: z.string().uuid(),
    status: AgentTaskStatusSchema,
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    stepCount: z.number().int().min(0).max(50),
    result: AgentRunResultSchema.optional(),
    error: z.string().min(1).max(5000).optional(),
  })
  .strict()

export type AgentTaskStatus = z.infer<
  typeof AgentTaskStatusSchema
>

export type AgentTaskSnapshot = z.infer<
  typeof AgentTaskSnapshotSchema
>
