import { z } from "zod"

const CoordinateSchema = z.number().finite().min(-1000).max(1000)
const DimensionSchema = z.number().finite().positive().max(1000)

export const Vector3Schema = z.tuple([
  CoordinateSchema,
  CoordinateSchema,
  CoordinateSchema,
])

export const Scale3Schema = z.tuple([
  DimensionSchema,
  DimensionSchema,
  DimensionSchema,
])

export const TransformSchema = z
  .object({
    position: Vector3Schema,
    rotation: Vector3Schema,
    scale: Scale3Schema,
  })
  .strict()

export const GeometrySchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("box"),
      width: DimensionSchema,
      height: DimensionSchema,
      depth: DimensionSchema,
    })
    .strict(),

  z
    .object({
      type: z.literal("sphere"),
      radius: DimensionSchema,
    })
    .strict(),

  z
    .object({
      type: z.literal("cylinder"),
      radiusTop: DimensionSchema,
      radiusBottom: DimensionSchema,
      height: DimensionSchema,
    })
    .strict(),
])

export const MaterialSchema = z
  .object({
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    roughness: z.number().min(0).max(1),
    metalness: z.number().min(0).max(1),
  })
  .strict()

export const SceneObjectSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/),
    name: z.string().min(1).max(100),
    parentId: z.string().min(1).max(100).optional(),
    geometry: GeometrySchema,
    transform: TransformSchema,
    material: MaterialSchema,
  })
  .strict()

export const SceneStateSchema = z
  .object({
    version: z.number().int().nonnegative(),
    objects: z.array(SceneObjectSchema).max(500),
  })
  .strict()
  .superRefine((scene, context) => {
    const objectIds = new Set<string>()

    scene.objects.forEach((object, index) => {
      if (objectIds.has(object.id)) {
        context.addIssue({
          code: "custom",
          path: ["objects", index, "id"],
          message: `Duplicate object id: ${object.id}`,
        })
      }

      objectIds.add(object.id)
    })
  })

export type Vector3 = z.infer<typeof Vector3Schema>
export type Transform = z.infer<typeof TransformSchema>
export type Geometry = z.infer<typeof GeometrySchema>
export type Material = z.infer<typeof MaterialSchema>
export type SceneObject = z.infer<typeof SceneObjectSchema>
export type SceneState = z.infer<typeof SceneStateSchema>