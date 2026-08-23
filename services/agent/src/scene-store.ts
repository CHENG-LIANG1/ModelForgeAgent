import {
  SceneStateSchema,
  type Material,
  type SceneObject,
  type SceneState,
  type Transform,
  type ToolErrorCode,
} from "@modelforge/contracts"

export class SceneStoreError extends Error {
  constructor(
    public readonly code: ToolErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "SceneStoreError"
  }
}

export class SceneStore {
  private state: SceneState = SceneStateSchema.parse({
    version: 0,
    objects: [],
  })

  getSnapshot(): SceneState {
    return structuredClone(this.state)
  }

  reset(): SceneState {
    this.state = SceneStateSchema.parse({
      version: 0,
      objects: [],
    })

    return this.getSnapshot()
  }

  replace(scene: unknown): SceneState {
    this.state = SceneStateSchema.parse(scene)
    return this.getSnapshot()
  }

  private assertVersion(expectedSceneVersion: number): void {
    if (expectedSceneVersion !== this.state.version) {
      throw new SceneStoreError(
        "VERSION_CONFLICT",
        `Expected scene version ${expectedSceneVersion}, current version is ${this.state.version}`,
      )
    }
  }

  private updateObject(
    objectId: string,
    expectedSceneVersion: number,
    update: (object: SceneObject) => SceneObject,
  ): SceneState {
    this.assertVersion(expectedSceneVersion)

    const objectExists = this.state.objects.some(
      (object) => object.id === objectId,
    )

    if (!objectExists) {
      throw new SceneStoreError(
        "OBJECT_NOT_FOUND",
        `Object not found: ${objectId}`,
      )
    }

    this.state = SceneStateSchema.parse({
      version: this.state.version + 1,
      objects: this.state.objects.map((object) =>
        object.id === objectId ? update(object) : object,
      ),
    })

    return this.getSnapshot()
  }

  addObject(
    object: SceneObject,
    expectedSceneVersion: number,
  ): SceneState {
    this.assertVersion(expectedSceneVersion)

    const objectAlreadyExists = this.state.objects.some(
      (existingObject) => existingObject.id === object.id,
    )

    if (objectAlreadyExists) {
      throw new SceneStoreError(
        "OBJECT_ALREADY_EXISTS",
        `Object already exists: ${object.id}`,
      )
    }

    this.state = SceneStateSchema.parse({
      version: this.state.version + 1,
      objects: [...this.state.objects, object],
    })

    return this.getSnapshot()
  }

  updateTransform(
    objectId: string,
    transform: Transform,
    expectedSceneVersion: number,
  ): SceneState {
    return this.updateObject(
      objectId,
      expectedSceneVersion,
      (object) => ({
        ...object,
        transform,
      }),
    )
  }

  updateMaterial(
    objectId: string,
    material: Material,
    expectedSceneVersion: number,
  ): SceneState {
    return this.updateObject(
      objectId,
      expectedSceneVersion,
      (object) => ({
        ...object,
        material,
      }),
    )
  }
}
