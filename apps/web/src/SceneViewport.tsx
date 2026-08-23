import { Canvas } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei/core/ContactShadows.js'
import { Edges } from '@react-three/drei/core/Edges.js'
import { GizmoHelper } from '@react-three/drei/core/GizmoHelper.js'
import { GizmoViewport } from '@react-three/drei/core/GizmoViewport.js'
import { Grid } from '@react-three/drei/core/Grid.js'
import { OrbitControls } from '@react-three/drei/core/OrbitControls.js'
import type { SceneObject, SceneState } from '@modelforge/contracts'
import { Suspense, useEffect, useState } from 'react'
import type { Language } from './i18n'
import { copy } from './i18n'
import { applyMaterialOverride, disposeObject, parseImportedAsset, type ImportedModelAsset } from './lib/model-import'

interface SceneViewportProps {
  scene: SceneState
  selectedId: string | null
  onSelect: (objectId: string | null) => void
  language: Language
  importedAssets: ImportedModelAsset[]
}

function ImportedModel({ object, asset, selected, onSelect }: { object: SceneObject; asset: ImportedModelAsset; selected: boolean; onSelect: () => void }) {
  const [model, setModel] = useState<Awaited<ReturnType<typeof parseImportedAsset>> | null>(null)

  useEffect(() => {
    let active = true
    let loaded: Awaited<ReturnType<typeof parseImportedAsset>> | null = null
    void parseImportedAsset(asset).then((nextModel) => {
      loaded = nextModel
      nextModel.traverse((child) => { if ('castShadow' in child) { child.castShadow = true; child.receiveShadow = true } })
      applyMaterialOverride(nextModel, object.material, asset.initialMaterial)
      if (active) setModel(nextModel)
      else disposeObject(nextModel)
    })
    return () => {
      active = false
      if (loaded) disposeObject(loaded)
    }
  }, [asset, object.material])

  if (!model) return null
  return (
    <group position={object.transform.position} rotation={object.transform.rotation} scale={object.transform.scale} onClick={(event) => { event.stopPropagation(); onSelect() }}>
      <primitive object={model} />
      {selected && <boxHelper args={[model, '#ff6a00']} />}
    </group>
  )
}

function Primitive({ object, selected, onSelect }: { object: SceneObject; selected: boolean; onSelect: () => void }) {
  const geometry = object.geometry
  return (
    <mesh castShadow receiveShadow position={object.transform.position} rotation={object.transform.rotation} scale={object.transform.scale}
      onClick={(event) => { event.stopPropagation(); onSelect() }}>
      {geometry.type === 'box' && <boxGeometry args={[geometry.width, geometry.height, geometry.depth]} />}
      {geometry.type === 'sphere' && <sphereGeometry args={[geometry.radius, 40, 24]} />}
      {geometry.type === 'cylinder' && <cylinderGeometry args={[geometry.radiusTop, geometry.radiusBottom, geometry.height, 40]} />}
      <meshStandardMaterial color={object.material.color} roughness={object.material.roughness} metalness={object.material.metalness} />
      {selected && <Edges color="#ff6a00" threshold={12} />}
    </mesh>
  )
}

function EmptyScene() {
  return (
    <mesh castShadow position={[0, 0.45, 0]}>
      <boxGeometry args={[2.8, 0.06, 1.8]} />
      <meshStandardMaterial color="#282a2d" roughness={0.8} />
    </mesh>
  )
}

export function SceneViewport({ scene, selectedId, onSelect, language, importedAssets }: SceneViewportProps) {
  const t = copy[language]
  return (
    <div className="viewport" aria-label="Interactive 3D scene viewport">
      <Canvas shadows camera={{ position: [6.5, 4.5, 7.5], fov: 42 }} dpr={[1, 1.75]} onPointerMissed={() => onSelect(null)}>
        <color attach="background" args={["#171819"]} />
        <fog attach="fog" args={["#171819", 14, 30]} />
        <ambientLight intensity={0.75} />
        <directionalLight castShadow position={[5, 8, 5]} intensity={2.4} shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-5, 3, -2]} intensity={0.8} color="#b5c8ff" />
        <Suspense fallback={null}>
          {scene.objects.length === 0 ? <EmptyScene /> : scene.objects.map((object) => {
            const asset = importedAssets.find((item) => item.objectId === object.id)
            return asset
              ? <ImportedModel key={object.id} object={object} asset={asset} selected={selectedId === object.id} onSelect={() => onSelect(object.id)} />
              : <Primitive key={object.id} object={object} selected={selectedId === object.id} onSelect={() => onSelect(object.id)} />
          })}
          <ContactShadows position={[0, -0.02, 0]} opacity={0.52} scale={18} blur={2.6} far={12} />
        </Suspense>
        <Grid position={[0, -0.04, 0]} args={[30, 30]} cellColor="#36383b" sectionColor="#505257" fadeDistance={22} fadeStrength={1.4} infiniteGrid />
        <OrbitControls makeDefault minDistance={2.5} maxDistance={24} />
        <GizmoHelper alignment="top-right" margin={[72, 72]}>
          <GizmoViewport labelColor="#d6d7d9" axisHeadScale={0.75} />
        </GizmoHelper>
      </Canvas>
      {scene.objects.length === 0 && (
        <div className="empty-scene"><span className="empty-scene__mark">MF</span><strong>{t.emptyScene}</strong></div>
      )}
      <div className="viewport-hint">{t.viewportHint}</div>
    </div>
  )
}
