import { z } from "zod"

import {
  MaterialSchema,
  SceneObjectSchema,
  TransformSchema,
} from "./scene.js"

export const ToolErrorCodeSchema = z.enum([
  "INVALID_ARGUMENTS",
  "VERSION_CONFLICT",
  "OBJECT_ALREADY_EXISTS",
  "OBJECT_NOT_FOUND",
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

export const UpdateTransformArgumentsSchema = z
  .object({
    id: SceneObjectSchema.shape.id,
    transform: TransformSchema,
  })
  .strict()

export const UpdateTransformToolCallSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.literal("update_transform"),
    expectedSceneVersion: z.number().int().nonnegative(),
    arguments: UpdateTransformArgumentsSchema,
  })
  .strict()

export const UpdateMaterialArgumentsSchema = z
  .object({
    id: SceneObjectSchema.shape.id,
    material: MaterialSchema,
  })
  .strict()

export const UpdateMaterialToolCallSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.literal("update_material"),
    expectedSceneVersion: z.number().int().nonnegative(),
    arguments: UpdateMaterialArgumentsSchema,
  })
  .strict()

export const ToolCallSchema = z.discriminatedUnion("name", [
  CreatePrimitiveToolCallSchema,
  UpdateTransformToolCallSchema,
  UpdateMaterialToolCallSchema,
])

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
export type UpdateTransformArguments = z.infer<
  typeof UpdateTransformArgumentsSchema
>
export type UpdateTransformToolCall = z.infer<
  typeof UpdateTransformToolCallSchema
>
export type UpdateMaterialArguments = z.infer<
  typeof UpdateMaterialArgumentsSchema
>
export type UpdateMaterialToolCall = z.infer<
  typeof UpdateMaterialToolCallSchema
>
export type ToolCall = z.infer<typeof ToolCallSchema>
export type ToolSuccessResult = z.infer<typeof ToolSuccessResultSchema>
export type ToolFailureResult = z.infer<typeof ToolFailureResultSchema>
export type ToolResult = z.infer<typeof ToolResultSchema>
