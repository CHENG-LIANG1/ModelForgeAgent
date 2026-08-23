import type { Material, SceneObject } from '@modelforge/contracts'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'

export type ImportedModelFormat = 'glb' | 'gltf' | 'obj' | 'stl' | 'fbx'

export interface ImportedModelAsset {
  id: string
  objectId: string
  name: string
  format: ImportedModelFormat
  dataUrl: string
  initialMaterial: Material
}

const SUPPORTED_EXTENSIONS = new Set<ImportedModelFormat>(['glb', 'gltf', 'obj', 'stl', 'fbx'])
const MAX_MODEL_BYTES = 30 * 1024 * 1024

export async function importModelFile(file: File): Promise<{ asset: ImportedModelAsset; sceneObject: SceneObject }> {
  const format = extensionOf(file.name)
  if (!SUPPORTED_EXTENSIONS.has(format as ImportedModelFormat)) throw new Error('Supported formats: GLB, GLTF, OBJ, STL, FBX')
  if (file.size > MAX_MODEL_BYTES) throw new Error('Model file must be 30 MB or smaller')

  const objectId = `import-${crypto.randomUUID()}`
  const asset: ImportedModelAsset = {
    id: crypto.randomUUID(),
    objectId,
    name: file.name,
    format: format as ImportedModelFormat,
    dataUrl: await readFileAsDataUrl(file),
    initialMaterial: { color: '#b8bcc6', roughness: 0.65, metalness: 0.05 },
  }
  const model = await parseImportedAsset(asset)
  const bounds = new THREE.Box3().setFromObject(model)
  if (bounds.isEmpty()) throw new Error('The model does not contain any visible mesh')

  const size = bounds.getSize(new THREE.Vector3())
  const initialMaterial = readFirstMaterial(model) ?? asset.initialMaterial
  asset.initialMaterial = initialMaterial
  disposeObject(model)

  return {
    asset,
    sceneObject: {
      id: objectId,
      name: (file.name.replace(/\.[^.]+$/, '') || 'Imported model').slice(0, 100),
      geometry: {
        type: 'box',
        width: positiveDimension(size.x),
        height: positiveDimension(size.y),
        depth: positiveDimension(size.z),
      },
      transform: {
        position: [0, positiveDimension(size.y) / 2, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      material: initialMaterial,
    },
  }
}

export async function parseImportedAsset(asset: ImportedModelAsset): Promise<THREE.Group> {
  const buffer = dataUrlToArrayBuffer(asset.dataUrl)
  let content: THREE.Object3D

  if (asset.format === 'glb') {
    content = (await parseGltf(buffer)).scene
  } else if (asset.format === 'gltf') {
    content = (await parseGltf(new TextDecoder().decode(buffer))).scene
  } else if (asset.format === 'obj') {
    content = new OBJLoader().parse(new TextDecoder().decode(buffer))
  } else if (asset.format === 'stl') {
    const geometry = new STLLoader().parse(buffer)
    geometry.computeVertexNormals()
    content = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: asset.initialMaterial.color, roughness: asset.initialMaterial.roughness, metalness: asset.initialMaterial.metalness }))
  } else {
    content = new FBXLoader().parse(buffer, '')
  }

  const bounds = new THREE.Box3().setFromObject(content)
  if (bounds.isEmpty()) throw new Error('The model does not contain any visible mesh')
  const center = bounds.getCenter(new THREE.Vector3())
  const wrapper = new THREE.Group()
  wrapper.name = asset.name
  content.position.sub(center)
  wrapper.add(content)
  return wrapper
}

export function applyMaterialOverride(object: THREE.Object3D, material: Material, initialMaterial: Material) {
  if (sameMaterial(material, initialMaterial)) return
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    const source = Array.isArray(child.material) ? child.material : [child.material]
    child.material = source.map((item) => {
      const clone = item.clone()
      if ('color' in clone && clone.color instanceof THREE.Color) clone.color.set(material.color)
      if ('roughness' in clone && typeof clone.roughness === 'number') clone.roughness = material.roughness
      if ('metalness' in clone && typeof clone.metalness === 'number') clone.metalness = material.metalness
      clone.needsUpdate = true
      return clone
    })
  })
}

export function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    child.geometry.dispose()
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => material.dispose())
  })
}

function parseGltf(data: ArrayBuffer | string) {
  return new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    new GLTFLoader().parse(data, '', (gltf) => resolve({ scene: gltf.scene }), reject)
  })
}

function readFirstMaterial(object: THREE.Object3D): Material | null {
  let result: Material | null = null
  object.traverse((child) => {
    if (result || !(child instanceof THREE.Mesh)) return
    const material = Array.isArray(child.material) ? child.material[0] : child.material
    if (!(material instanceof THREE.MeshStandardMaterial)) return
    result = { color: `#${material.color.getHexString()}`, roughness: material.roughness, metalness: material.metalness }
  })
  return result
}

function sameMaterial(left: Material, right: Material) {
  return left.color.toLowerCase() === right.color.toLowerCase() && left.roughness === right.roughness && left.metalness === right.metalness
}

function extensionOf(filename: string) {
  return filename.split('.').at(-1)?.toLowerCase() ?? ''
}

function positiveDimension(value: number) {
  return Math.min(1000, Math.max(0.001, Number.isFinite(value) ? value : 1))
}

function dataUrlToArrayBuffer(dataUrl: string) {
  const base64 = dataUrl.split(',')[1]
  if (!base64) throw new Error('Invalid model file data')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
