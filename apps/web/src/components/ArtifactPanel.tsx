import type { SceneState } from '@modelforge/contracts'
import { Box, Check, Copy as CopyIcon, Download, LoaderCircle, Maximize2, RotateCcw, Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import type { Language } from '../i18n'
import { copy } from '../i18n'
import { downloadSceneAsGlb, sceneToThreeCode } from '../lib/scene-export'
import type { ImportedModelAsset } from '../lib/model-import'
import { SceneViewport } from '../SceneViewport'
import { Button } from './ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'

interface ArtifactPanelProps {
  language: Language
  scene: SceneState
  selectedId: string | null
  isResetting: boolean
  onSelect: (id: string | null) => void
  onReset: () => void
  importedAssets: ImportedModelAsset[]
  onImportModel: (file: File) => Promise<void>
}

export function ArtifactPanel({ language, scene, selectedId, isResetting, onSelect, onReset, importedAssets, onImportModel }: ArtifactPanelProps) {
  const t = copy[language]
  const panelRef = useRef<HTMLElement>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const selected = scene.objects.find((object) => object.id === selectedId)

  async function exportModel() {
    if (scene.objects.length === 0 || isExporting) return
    setIsExporting(true)
    try { await downloadSceneAsGlb(scene, importedAssets) } finally { setIsExporting(false) }
  }

  async function copyCode() {
    if (scene.objects.length === 0) return
    const code = sceneToThreeCode(scene, importedAssets)
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = code
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.append(textarea)
      textarea.select()
      document.execCommand('copy')
      textarea.remove()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  async function importFile(file: File) {
    if (isImporting) return
    setIsImporting(true)
    setImportError(null)
    try { await onImportModel(file) } catch (error) { setImportError(error instanceof Error ? error.message : t.importFailed) } finally { setIsImporting(false) }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void importFile(file)
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file) void importFile(file)
  }

  return (
    <section className="artifact-panel" ref={panelRef} onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
      <header className="artifact-toolbar">
        <div><Box size={16} /><strong>{t.scene}</strong><span>{scene.objects.length} {t.objects}</span></div>
        <div>
          <input ref={fileInputRef} className="sr-only" type="file" accept=".glb,.gltf,.obj,.stl,.fbx" onChange={handleFileChange} />
          <Tooltip><TooltipTrigger asChild><Button size="icon" variant="ghost" disabled={isImporting || isResetting} onClick={() => fileInputRef.current?.click()} aria-label={t.importModel}>{isImporting ? <LoaderCircle className="spin" size={16} /> : <Upload size={16} />}</Button></TooltipTrigger><TooltipContent>{isImporting ? t.importing : t.importHint}</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Button size="icon" variant="ghost" disabled={scene.objects.length === 0} onClick={() => void copyCode()} aria-label={t.copyCode}>{copied ? <Check size={16} /> : <CopyIcon size={16} />}</Button></TooltipTrigger><TooltipContent>{copied ? t.copied : t.copyCode}</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Button size="icon" variant="ghost" disabled={scene.objects.length === 0 || isExporting} onClick={() => void exportModel()} aria-label={t.exportModel}>{isExporting ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}</Button></TooltipTrigger><TooltipContent>{isExporting ? t.exporting : t.exportModel}</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Button size="icon" variant="ghost" disabled={scene.objects.length === 0 || isResetting} onClick={onReset} aria-label={t.reset}><RotateCcw size={16} /></Button></TooltipTrigger><TooltipContent>{t.reset}</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Button size="icon" variant="ghost" onClick={() => void panelRef.current?.requestFullscreen()} aria-label={t.expand}><Maximize2 size={16} /></Button></TooltipTrigger><TooltipContent>{t.expand}</TooltipContent></Tooltip>
        </div>
      </header>
      <SceneViewport scene={scene} selectedId={selectedId} onSelect={onSelect} language={language} importedAssets={importedAssets} />
      {selected && <div className="selected-object-label"><Box size={13} />{selected.name}</div>}
      {importError && <button className="import-error" type="button" title={importError} onClick={() => setImportError(null)}>{t.importFailed}: {importError}</button>}
    </section>
  )
}
