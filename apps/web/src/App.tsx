import type { AgentRunResult, AgentTaskSnapshot, SceneState } from '@modelforge/contracts'
import type { ThreadMessageLike } from '@assistant-ui/react'
import { useEffect, useState } from 'react'
import './App.css'
import { activateModel, deleteModelConfiguration, getModelConfiguration, getScene, pauseAgentTask, replaceScene, resetScene, resumeAgentTask, runAgent, saveModelConfiguration, updateModelConfiguration, type ImageAttachment, type ModelConfiguration, type ModelConfigurationInput } from './api'
import { AppSidebar } from './components/AppSidebar'
import { ArtifactPanel } from './components/ArtifactPanel'
import { ChatPanel } from './components/ChatPanel'
import { SettingsPage, type ThemePreference } from './components/SettingsPage'
import { TooltipProvider } from './components/ui/tooltip'
import { copy, type Language } from './i18n'
import { importModelFile, type ImportedModelAsset } from './lib/model-import'

const EMPTY_SCENE: SceneState = { version: 0, objects: [] }
const DEFAULT_PROMPT = 'Prefer simple primitives, keep proportions balanced, and use descriptive object names.'

interface Conversation {
  id: string
  title: string
  updatedLabel: string
  goal: string
  submittedGoal: string
  result: AgentRunResult | null
  scene: SceneState
  attachments: ImageAttachment[]
  submittedAttachments: ImageAttachment[]
  error: string | null
  pinned: boolean
  messages: ThreadMessageLike[]
  importedAssets: ImportedModelAsset[]
}

function readLanguage(): Language { return localStorage.getItem('modelforge-language') === 'en' ? 'en' : 'zh' }
function readTheme(): ThemePreference { const value = localStorage.getItem('modelforge-theme'); return value === 'light' || value === 'dark' ? value : 'system' }

function initialConversations(language: Language): Conversation[] {
  const t = copy[language]
  const create = (id: string, title: string, updatedLabel: string): Conversation => ({ id, title, updatedLabel, goal: '', submittedGoal: '', result: null, scene: EMPTY_SCENE, attachments: [], submittedAttachments: [], error: null, pinned: false, messages: [], importedAssets: [] })
  return [create('current', t.newScene, t.justNow), create('demo-cabin', t.demoCabin, '2h'), create('demo-pedestal', t.demoPedestal, '3h')]
}

function App() {
  const initialLanguage = readLanguage()
  const [view, setView] = useState<'workspace' | 'settings'>('workspace')
  const [settingsSection, setSettingsSection] = useState<'general' | 'models' | 'instructions'>('general')
  const [language, setLanguage] = useState<Language>(initialLanguage)
  const [theme, setTheme] = useState<ThemePreference>(readTheme)
  const [presetPrompt, setPresetPrompt] = useState(() => localStorage.getItem('modelforge-preset-prompt') ?? DEFAULT_PROMPT)
  const [conversations, setConversations] = useState<Conversation[]>(() => initialConversations(initialLanguage))
  const [activeConversationId, setActiveConversationId] = useState('current')
  const [model, setModel] = useState<ModelConfiguration | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [activeTask, setActiveTask] = useState<Pick<AgentTaskSnapshot, 'id' | 'status'> | null>(null)
  const [isResetting, setIsResetting] = useState(false)

  const activeConversation = conversations.find((item) => item.id === activeConversationId) ?? conversations[0]!

  function updateConversation(id: string, patch: Partial<Conversation>) {
    setConversations((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item))
  }

  useEffect(() => {
    Promise.all([getScene(), getModelConfiguration()]).then(([nextScene, nextModel]) => {
      updateConversation('current', { scene: nextScene })
      setModel(nextModel)
      setSelectedId(nextScene.objects[0]?.id ?? null)
    }).catch((requestError: unknown) => updateConversation('current', { error: requestError instanceof Error ? requestError.message : 'Backend unavailable' }))
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => { const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme; document.documentElement.dataset.theme = resolved; document.documentElement.style.colorScheme = resolved }
    applyTheme(); media.addEventListener('change', applyTheme); localStorage.setItem('modelforge-theme', theme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  function changeLanguage(nextLanguage: Language) { setLanguage(nextLanguage); localStorage.setItem('modelforge-language', nextLanguage) }
  function changePresetPrompt(prompt: string) { setPresetPrompt(prompt); localStorage.setItem('modelforge-preset-prompt', prompt) }

  async function handleAgentRun(conversationId: string, goal: string, images: ImageAttachment[], signal: AbortSignal, conversationContext: string) {
    const normalizedGoal = goal.trim()
    if (!normalizedGoal) throw new Error('Agent goal cannot be empty')
    updateConversation(conversationId, { submittedGoal: normalizedGoal, submittedAttachments: images, title: normalizedGoal.slice(0, 34), updatedLabel: copy[language].justNow, error: null, result: null })
    setIsRunning(true)
    try {
      const instruction = presetPrompt.trim().slice(0, 400)
      const context = conversationContext.trim().slice(-400)
      const request = context ? `Recent conversation:\n${context}\n\nCurrent request: ${normalizedGoal}` : normalizedGoal
      const completeGoal = instruction ? `${instruction}\n\nRequest: ${request}` : request
      const nextResult = await runAgent(completeGoal, 20, images, signal, (task) => {
        setActiveTask({ id: task.id, status: task.status })
      })
      updateConversation(conversationId, { result: nextResult, scene: nextResult.scene })
      setSelectedId(nextResult.scene.objects.at(-1)?.id ?? null)
      return nextResult
    } catch (requestError) {
      updateConversation(conversationId, { error: requestError instanceof Error ? requestError.message : 'Agent run failed' })
      throw requestError
    } finally {
      setIsRunning(false)
      setActiveTask(null)
    }
  }

  async function handlePauseTask() {
    if (activeTask === null || activeTask.status !== 'running') return
    const task = await pauseAgentTask(activeTask.id)
    setActiveTask({ id: task.id, status: task.status })
  }

  async function handleResumeTask() {
    if (activeTask === null || activeTask.status !== 'paused') return
    const task = await resumeAgentTask(activeTask.id)
    setActiveTask({ id: task.id, status: task.status })
  }

  async function handleNewConversation() {
    if (isRunning || isResetting) return
    setIsResetting(true)
    try {
      const scene = await resetScene()
      const id = crypto.randomUUID()
      const conversation: Conversation = { id, title: copy[language].newScene, updatedLabel: copy[language].justNow, goal: '', submittedGoal: '', result: null, scene, attachments: [], submittedAttachments: [], error: null, pinned: false, messages: [], importedAssets: [] }
      setConversations((items) => [conversation, ...items].slice(0, 20))
      setActiveConversationId(id)
      setSelectedId(null)
      setView('workspace')
    } finally { setIsResetting(false) }
  }

  async function handleReset() {
    if (isRunning || isResetting) return
    setIsResetting(true)
    updateConversation(activeConversation.id, { error: null })
    try {
      const scene = await resetScene()
      updateConversation(activeConversation.id, { scene, importedAssets: [] })
      setSelectedId(null)
    } catch (requestError) {
      updateConversation(activeConversation.id, { error: requestError instanceof Error ? requestError.message : 'Scene reset failed' })
    } finally { setIsResetting(false) }
  }

  async function openConversation(id: string) {
    if (isRunning || isResetting || id === activeConversationId) { setView('workspace'); return }
    const target = conversations.find((item) => item.id === id)
    if (!target) return
    setIsResetting(true)
    try {
      const scene = await replaceScene(target.scene)
      setActiveConversationId(id)
      updateConversation(id, { scene })
      setSelectedId(scene.objects[0]?.id ?? null)
      setView('workspace')
    } finally { setIsResetting(false) }
  }

  async function handleSaveModel(input: ModelConfigurationInput) { setModel(await saveModelConfiguration(input)) }
  async function handleUpdateModel(id: string, input: Omit<ModelConfigurationInput, 'apiKey'> & { apiKey?: string }) { setModel(await updateModelConfiguration(id, input)) }
  async function handleDeleteModel(id: string) { setModel(await deleteModelConfiguration(id)) }
  async function handleModelChange(id: string) { if (id !== model?.id) setModel(await activateModel(id)) }
  function openModelSettings() { setSettingsSection('models'); setView('settings') }

  async function handleImportModel(file: File) {
    const { asset, sceneObject } = await importModelFile(file)
    const nextScene = await replaceScene({ version: activeConversation.scene.version + 1, objects: [...activeConversation.scene.objects, sceneObject] })
    updateConversation(activeConversation.id, { scene: nextScene, importedAssets: [...activeConversation.importedAssets, asset], updatedLabel: copy[language].justNow })
    setSelectedId(sceneObject.id)
  }

  function renameConversation(id: string, title: string) { updateConversation(id, { title }) }
  function togglePinConversation(id: string) { setConversations((items) => items.map((item) => item.id === id ? { ...item, pinned: !item.pinned } : item)) }

  async function deleteConversation(id: string) {
    const remaining = conversations.filter((item) => item.id !== id)
    if (remaining.length === 0) {
      const scene = await resetScene()
      const replacement: Conversation = { id: crypto.randomUUID(), title: copy[language].newScene, updatedLabel: copy[language].justNow, goal: '', submittedGoal: '', result: null, scene, attachments: [], submittedAttachments: [], error: null, pinned: false, messages: [], importedAssets: [] }
      setConversations([replacement]); setActiveConversationId(replacement.id); setSelectedId(null); setView('workspace'); return
    }
    setConversations(remaining)
    if (activeConversationId === id) {
      const next = remaining[0]!
      const scene = await replaceScene(next.scene)
      setActiveConversationId(next.id); updateConversation(next.id, { scene }); setSelectedId(scene.objects[0]?.id ?? null); setView('workspace')
    }
  }

  const sidebarConversations = [...conversations].sort((a, b) => Number(b.pinned) - Number(a.pinned))

  return (
    <TooltipProvider delayDuration={350}>
      <main className="app-shell">
        <AppSidebar language={language} view={view} conversations={sidebarConversations.map(({ id, title, updatedLabel, pinned }) => ({ id, title, updatedLabel, pinned }))} activeConversationId={activeConversationId} onNewScene={() => void handleNewConversation()} onOpenSettings={() => { setSettingsSection('general'); setView('settings') }} onOpenWorkspace={() => setView('workspace')} onOpenConversation={(id) => void openConversation(id)} onRenameConversation={renameConversation} onTogglePinConversation={togglePinConversation} onDeleteConversation={deleteConversation} />
        {view === 'settings' ? (
          <SettingsPage language={language} theme={theme} presetPrompt={presetPrompt} model={model} initialSection={settingsSection} onBack={() => setView('workspace')} onLanguageChange={changeLanguage} onThemeChange={setTheme} onPresetPromptChange={changePresetPrompt} onSaveModel={handleSaveModel} onUpdateModel={handleUpdateModel} onDeleteModel={handleDeleteModel} onActivateModel={handleModelChange} />
        ) : (
          <div className="agent-workspace">
            <ChatPanel key={activeConversation.id} language={language} conversationTitle={activeConversation.title} initialMessages={activeConversation.messages} model={model} taskStatus={activeTask?.status ?? null} onPauseTask={() => void handlePauseTask()} onResumeTask={() => void handleResumeTask()} onRunAgent={(goal, images, signal, conversationContext) => handleAgentRun(activeConversation.id, goal, images, signal, conversationContext)} onMessagesChange={(messages) => updateConversation(activeConversation.id, { messages })} onModelChange={(id) => void handleModelChange(id)} onOpenModelSettings={openModelSettings} />
            <ArtifactPanel language={language} scene={activeConversation.scene} selectedId={selectedId} isResetting={isResetting} onSelect={setSelectedId} onReset={() => void handleReset()} importedAssets={activeConversation.importedAssets} onImportModel={handleImportModel} />
          </div>
        )}
      </main>
    </TooltipProvider>
  )
}

export default App
