import { ArrowLeft, Bot, Check, Eye, EyeOff, FileText, Languages, Monitor, Moon, Palette, Pencil, Plus, Save, Sun, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { ModelConfiguration, ModelConfigurationInput } from '../api'
import type { Language } from '../i18n'
import { copy, interpolate } from '../i18n'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { Input } from './ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Textarea } from './ui/textarea'

export type ThemePreference = 'system' | 'light' | 'dark'
type SettingsSection = 'general' | 'models' | 'instructions'

interface SettingsPageProps {
  language: Language
  theme: ThemePreference
  presetPrompt: string
  model: ModelConfiguration | null
  initialSection: SettingsSection
  onBack: () => void
  onLanguageChange: (language: Language) => void
  onThemeChange: (theme: ThemePreference) => void
  onPresetPromptChange: (prompt: string) => void
  onSaveModel: (input: ModelConfigurationInput) => Promise<void>
  onUpdateModel: (id: string, input: Omit<ModelConfigurationInput, 'apiKey'> & { apiKey?: string }) => Promise<void>
  onDeleteModel: (id: string) => Promise<void>
  onActivateModel: (id: string) => Promise<void>
}

const DEFAULT_PROMPT = 'Prefer simple primitives, keep proportions balanced, and use descriptive object names.'

export function SettingsPage({ language, theme, presetPrompt, model, initialSection, onBack, onLanguageChange, onThemeChange, onPresetPromptChange, onSaveModel, onUpdateModel, onDeleteModel, onActivateModel }: SettingsPageProps) {
  const t = copy[language]
  const [section, setSection] = useState<SettingsSection>(initialSection)
  const [provider, setProvider] = useState<ModelConfigurationInput['provider']>(model?.provider ?? 'kimi')
  const [modelId, setModelId] = useState(model?.model ?? 'k3')
  const [baseURL, setBaseURL] = useState(model?.baseURL ?? 'https://api.kimi.com/coding/v1')
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [showModelForm, setShowModelForm] = useState(model?.availableModels.length === 0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)

  async function saveModel() {
    if ((!editingId && !apiKey.trim()) || !modelId.trim() || !baseURL.trim()) return
    setIsSaving(true)
    setSaved(false)
    try {
      if (editingId) {
        await onUpdateModel(editingId, { provider, model: modelId.trim(), baseURL: baseURL.trim(), ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) })
      } else {
        await onSaveModel({ provider, model: modelId.trim(), baseURL: baseURL.trim(), apiKey: apiKey.trim() })
      }
      setApiKey('')
      setSaved(true)
    } finally {
      setIsSaving(false)
    }
  }

  function startCreateModel() {
    setEditingId(null); setProvider('kimi'); setModelId('k3'); setBaseURL('https://api.kimi.com/coding/v1'); setApiKey(''); setSaved(false); setShowModelForm(true)
  }

  function startEditModel(id: string) {
    const item = model?.availableModels.find((candidate) => candidate.id === id)
    if (!item) return
    setEditingId(id); setProvider(item.provider); setModelId(item.model); setBaseURL(item.baseURL); setApiKey(''); setSaved(false); setShowModelForm(true)
  }

  async function confirmDeleteModel() {
    if (!pendingDeleteId) return
    await onDeleteModel(pendingDeleteId)
    if (editingId === pendingDeleteId) { setEditingId(null); setShowModelForm(false) }
    setPendingDeleteId(null)
  }

  return (
    <section className="settings-page">
      <header className="settings-header"><Button variant="ghost" size="icon" onClick={onBack} aria-label={t.back}><ArrowLeft size={18} /></Button><h1>{t.settings}</h1></header>
      <div className="settings-layout">
        <nav className="settings-tabs">
          <button className={section === 'general' ? 'active' : ''} type="button" onClick={() => setSection('general')}><Palette size={17} />{t.general}</button>
          <button className={section === 'models' ? 'active' : ''} type="button" onClick={() => setSection('models')}><Bot size={17} />{t.models}</button>
          <button className={section === 'instructions' ? 'active' : ''} type="button" onClick={() => setSection('instructions')}><FileText size={17} />{t.instructions}</button>
        </nav>

        <div className="settings-content">
          {section === 'general' && <div className="settings-section"><div className="settings-title"><h2>{t.general}</h2></div>
            <SettingRow icon={<Palette size={17} />} label={t.appearance} hint={t.appearanceHint}>
              <div className="theme-options">
                <button className={theme === 'system' ? 'active' : ''} type="button" onClick={() => onThemeChange('system')}><Monitor size={15} />{t.system}</button>
                <button className={theme === 'light' ? 'active' : ''} type="button" onClick={() => onThemeChange('light')}><Sun size={15} />{t.light}</button>
                <button className={theme === 'dark' ? 'active' : ''} type="button" onClick={() => onThemeChange('dark')}><Moon size={15} />{t.dark}</button>
              </div>
            </SettingRow>
            <SettingRow icon={<Languages size={17} />} label={t.language} hint={t.languageHint}>
              <Select value={language} onValueChange={(value) => onLanguageChange(value as Language)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="zh">中文</SelectItem><SelectItem value="en">English</SelectItem></SelectContent></Select>
            </SettingRow>
          </div>}

          {section === 'models' && <div className="settings-section">
            <div className="settings-title settings-title-row"><div><h2>{t.models}</h2><p>{t.modelsHint}</p></div><Button size="sm" onClick={startCreateModel}><Plus size={15} />{t.addModel}</Button></div>
            <div className="model-library-head"><span>{interpolate(t.modelCount, { count: model?.availableModels.length ?? 0 })}</span></div>
            <div className="model-library">
              {model?.availableModels.length ? model.availableModels.map((item) => <div className={`model-row ${item.id === model.id ? 'active' : ''}`} key={item.id}>
                <span className="model-row-icon"><Bot size={17} /></span>
                <div className="model-row-copy"><strong>{item.model}</strong><span>{item.provider === 'kimi' ? 'Kimi' : 'OpenAI-compatible'} · {item.baseURL}</span></div>
                {item.id === model.id ? <span className="active-model-label"><Check size={13} />{t.activeModel}</span> : <Button size="sm" variant="ghost" onClick={() => void onActivateModel(item.id)}>{t.useModel}</Button>}
                <Button size="icon" variant="ghost" aria-label={`${t.editModel}: ${item.model}`} onClick={() => startEditModel(item.id)}><Pencil size={15} /></Button>
                <Button size="icon" variant="ghost" aria-label={`${t.deleteModel}: ${item.model}`} onClick={() => setPendingDeleteId(item.id)}><Trash2 size={15} /></Button>
              </div>) : <div className="model-empty"><Bot size={19} /><span>{t.noModels}</span></div>}
            </div>

            {showModelForm && <div className="model-editor"><div className="model-editor-title"><h3>{editingId ? t.editModel : t.addModel}</h3><Button size="sm" variant="ghost" onClick={() => setShowModelForm(false)}>{t.cancel}</Button></div><div className="settings-form">
              <label><span>{t.provider}</span><Select value={provider} onValueChange={(value) => { const nextProvider = value as ModelConfigurationInput['provider']; setProvider(nextProvider); if (nextProvider === 'kimi' && !editingId) { setModelId('k3'); setBaseURL('https://api.kimi.com/coding/v1') } }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="kimi">Kimi</SelectItem><SelectItem value="openai-compatible">OpenAI-compatible</SelectItem></SelectContent></Select></label>
              <label><span>{t.model}</span><Input value={modelId} onChange={(event) => setModelId(event.target.value)} /></label>
              <label><span>{t.apiKey}</span><div className="password-input"><Input type={showKey ? 'text' : 'password'} value={apiKey} placeholder={editingId ? '••••••••••••••••' : ''} onChange={(event) => setApiKey(event.target.value)} /><Button size="icon" variant="ghost" type="button" onClick={() => setShowKey((visible) => !visible)} aria-label="Toggle API key visibility">{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</Button></div><small>{editingId ? t.optionalKeyHint : t.keyHint}</small></label>
              <label><span>{t.baseUrl}</span><Input value={baseURL} onChange={(event) => setBaseURL(event.target.value)} /></label>
              <div className="settings-save-row">{saved && <span className="saved-label">{t.saved}</span>}<Button onClick={() => void saveModel()} disabled={isSaving || !modelId.trim() || !baseURL.trim() || (!editingId && !apiKey.trim())}><Save size={15} />{isSaving ? t.saving : t.save}</Button></div>
            </div></div>}

            <Dialog open={pendingDeleteId !== null} onOpenChange={(open) => { if (!open) setPendingDeleteId(null) }}><DialogContent><DialogHeader><DialogTitle>{t.deleteModelTitle}</DialogTitle><DialogDescription>{t.deleteModelDescription}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setPendingDeleteId(null)}>{t.cancel}</Button><Button variant="destructive" onClick={() => void confirmDeleteModel()}><Trash2 size={15} />{t.deleteModel}</Button></DialogFooter></DialogContent></Dialog>
          </div>}

          {section === 'instructions' && <div className="settings-section"><div className="settings-title"><h2>{t.instructions}</h2><p>{t.instructionsHint}</p></div>
            <div className="settings-form instructions-form"><label><span>{t.promptLabel}</span><small>{t.promptHint}</small><Textarea value={presetPrompt} onChange={(event) => onPresetPromptChange(event.target.value)} /></label><div className="settings-save-row"><Button variant="outline" onClick={() => onPresetPromptChange(DEFAULT_PROMPT)}>{t.resetPrompt}</Button><span className="saved-label">{t.saved}</span></div></div>
          </div>}
        </div>
      </div>
    </section>
  )
}

function SettingRow({ icon, label, hint, children }: { icon: ReactNode; label: string; hint: string; children: ReactNode }) {
  return <div className="setting-row"><div className="setting-copy"><span>{icon}</span><div><strong>{label}</strong><p>{hint}</p></div></div><div className="setting-control">{children}</div></div>
}
