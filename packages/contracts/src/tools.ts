import { z } from "zod"

import { SceneObjectSchema } from "./scene.js"

export const ToolErrorCodeSchema = z.enum([
  "INVALID_ARGUMENTS",
  "VERSION_CONFLICT",
  "OBJECT_ALREADY_EXISTS",
  "INTERNAL_ERROR",
])

export const ToolErrorSchema = z
  .object({
    code: ToolErrorCodeSchema,
    message: z.string().min(1).max(500),
    retryable: z.boolean(),
  })
  .strict()

export const CreatePrimitiveArgumentsSchema = SceneObjectSchema

export const CreatePrimitiveToolCallSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.literal("create_primitive"),
    expectedSceneVersion: z.number().int().nonnegative(),
    arguments: CreatePrimitiveArgumentsSchema,
  })
  .strict()

export const ToolCallSchema = CreatePrimitiveToolCallSchema

export const ToolSuccessResultSchema = z
  .object({
    toolCallId: z.string().min(1).max(100),
    success: z.literal(true),
    sceneVersion: z.number().int().nonnegative(),
    changedObjectIds: z.array(z.string().min(1).max(100)),
  })
  .strict()

export const ToolFailureResultSchema = z
  .object({
    toolCallId: z.string().min(1).max(100),
    success: z.literal(false),
    sceneVersion: z.number().int().nonnegative(),
    changedObjectIds: z.array(z.string()).max(0),
    error: ToolErrorSchema,
  })
  .strict()

export const ToolResultSchema = z.discriminatedUnion("success", [
  ToolSuccessResultSchema,
  ToolFailureResultSchema,
])

export type ToolErrorCode = z.infer<typeof ToolErrorCodeSchema>
export type ToolError = z.infer<typeof ToolErrorSchema>
export type CreatePrimitiveArguments = z.infer<
  typeof CreatePrimitiveArgumentsSchema
>
export type CreatePrimitiveToolCall = z.infer<
  typeof CreatePrimitiveToolCallSchema
>
export type ToolCall = z.infer<typeof ToolCallSchema>
export type ToolSuccessResult = z.infer<typeof ToolSuccessResultSchema>
export type ToolFailureResult = z.infer<typeof ToolFailureResultSchema>
export type ToolResult = z.infer<typeof ToolResultSchema>