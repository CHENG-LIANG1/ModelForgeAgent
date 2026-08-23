import type { SceneObject, SceneState } from '@modelforge/contracts'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { applyMaterialOverride, parseImportedAsset, type ImportedModelAsset } from './model-import'

export async function downloadSceneAsGlb(scene: SceneState, importedAssets: ImportedModelAsset[] = [], filename = 'modelforge-scene.glb') {
  const group = await buildSceneGroup(scene, importedAssets)
  const exporter = new GLTFExporter()

  try {
    const data = await exporter.parseAsync(group, { binary: true, onlyVisible: true })
    if (!(data instanceof ArrayBuffer)) throw new Error('GLB exporter returned JSON instead of binary data')
    downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), filename)
  } finally {
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      child.geometry.dispose()
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.forEach((material) => material.dispose())
    })
  }
}

export function sceneToThreeCode(scene: SceneState, importedAssets: ImportedModelAsset[] = []): string {
  const objectBlocks = scene.objects.map((object, index) => {
    const asset = importedAssets.find((item) => item.objectId === object.id)
    return asset ? importedObjectToCode(object, asset, index) : objectToCode(object, index)
  }).join('\n\n')
  const loaderImports = loaderImportLines(importedAssets)
  return `import * as THREE from 'three'${loaderImports ? `\n${loaderImports}` : ''}

export async function createModelForgeScene() {
  const group = new THREE.Group()
  group.name = 'ModelForgeScene'

${indent(objectBlocks, 2)}

  return group
}
`
}

async function buildSceneGroup(scene: SceneState, importedAssets: ImportedModelAsset[]) {
  const group = new THREE.Group()
  group.name = 'ModelForgeScene'

  for (const object of scene.objects) {
    const asset = importedAssets.find((item) => item.objectId === object.id)
    const content = asset
      ? await parseImportedAsset(asset)
      : new THREE.Mesh(createGeometry(object), new THREE.MeshStandardMaterial({ color: object.material.color, roughness: object.material.roughness, metalness: object.material.metalness }))
    if (asset) applyMaterialOverride(content, object.material, asset.initialMaterial)
    content.name = object.name
    content.position.fromArray(object.transform.position)
    content.rotation.fromArray(object.transform.rotation)
    content.scale.fromArray(object.transform.scale)
    content.userData.modelForgeId = object.id
    group.add(content)
  }

  return group
}

function createGeometry(object: SceneObject): THREE.BufferGeometry {
  const geometry = object.geometry
  if (geometry.type === 'box') return new THREE.BoxGeometry(geometry.width, geometry.height, geometry.depth)
  if (geometry.type === 'sphere') return new THREE.SphereGeometry(geometry.radius, 40, 24)
  return new THREE.CylinderGeometry(geometry.radiusTop, geometry.radiusBottom, geometry.height, 40)
}

function objectToCode(object: SceneObject, index: number) {
  const variable = `mesh${index + 1}`
  const geometry = geometryToCode(object)
  return `const ${variable} = new THREE.Mesh(
  ${geometry},
  new THREE.MeshStandardMaterial({
    color: ${JSON.stringify(object.material.color)},
    roughness: ${object.material.roughness},
    metalness: ${object.material.metalness},
  }),
)
${variable}.name = ${JSON.stringify(object.name)}
${variable}.position.set(${object.transform.position.join(', ')})
${variable}.rotation.set(${object.transform.rotation.join(', ')})
${variable}.scale.set(${object.transform.scale.join(', ')})
${variable}.userData.modelForgeId = ${JSON.stringify(object.id)}
group.add(${variable})`
}

function importedObjectToCode(object: SceneObject, asset: ImportedModelAsset, index: number) {
  const variable = `mesh${index + 1}`
  const sourceVariable = `source${index + 1}`
  const url = JSON.stringify(`/models/${asset.name}`)
  let loadExpression: string
  if (asset.format === 'glb' || asset.format === 'gltf') loadExpression = `(await new GLTFLoader().loadAsync(${url})).scene`
  else if (asset.format === 'obj') loadExpression = `await new OBJLoader().loadAsync(${url})`
  else if (asset.format === 'fbx') loadExpression = `await new FBXLoader().loadAsync(${url})`
  else loadExpression = `new THREE.Mesh(await new STLLoader().loadAsync(${url}), new THREE.MeshStandardMaterial())`

  return `const ${sourceVariable} = ${loadExpression}
const bounds${index + 1} = new THREE.Box3().setFromObject(${sourceVariable})
${sourceVariable}.position.sub(bounds${index + 1}.getCenter(new THREE.Vector3()))
const ${variable} = new THREE.Group()
${variable}.add(${sourceVariable})
${variable}.name = ${JSON.stringify(object.name)}
${variable}.position.set(${object.transform.position.join(', ')})
${variable}.rotation.set(${object.transform.rotation.join(', ')})
${variable}.scale.set(${object.transform.scale.join(', ')})
${variable}.traverse((child) => {
  if (!child.isMesh) return
  const materials = Array.isArray(child.material) ? child.material : [child.material]
  for (const material of materials) {
    if (material.color) material.color.set(${JSON.stringify(object.material.color)})
    if ('roughness' in material) material.roughness = ${object.material.roughness}
    if ('metalness' in material) material.metalness = ${object.material.metalness}
  }
})
${variable}.userData.modelForgeId = ${JSON.stringify(object.id)}
group.add(${variable})`
}

function loaderImportLines(assets: ImportedModelAsset[]) {
  const formats = new Set(assets.map((asset) => asset.format))
  const imports: string[] = []
  if (formats.has('glb') || formats.has('gltf')) imports.push("import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'")
  if (formats.has('obj')) imports.push("import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'")
  if (formats.has('stl')) imports.push("import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'")
  if (formats.has('fbx')) imports.push("import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'")
  return imports.join('\n')
}

function geometryToCode(object: SceneObject) {
  const geometry = object.geometry
  if (geometry.type === 'box') return `new THREE.BoxGeometry(${geometry.width}, ${geometry.height}, ${geometry.depth})`
  if (geometry.type === 'sphere') return `new THREE.SphereGeometry(${geometry.radius}, 40, 24)`
  return `new THREE.CylinderGeometry(${geometry.radiusTop}, ${geometry.radiusBottom}, ${geometry.height}, 40)`
}

function indent(value: string, spaces: number) {
  const prefix = ' '.repeat(spaces)
  return value.split('\n').map((line) => `${prefix}${line}`).join('\n')
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
