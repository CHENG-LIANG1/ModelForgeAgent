import type { AgentRunResult, AgentStep, AgentTaskStatus } from '@modelforge/contracts'
import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  AttachmentPrimitive,
  ComposerPrimitive,
  MessagePartPrimitive,
  MessagePrimitive,
  QueueItemPrimitive,
  SimpleImageAttachmentAdapter,
  SuggestionPrimitive,
  ThreadPrimitive,
  groupPartByType,
  useLocalRuntime,
  type Attachment,
  type AttachmentAdapter,
  type PendingAttachment,
  type ChatModelAdapter,
  type SuggestionAdapter,
  type ThreadAssistantMessagePart,
  type ThreadMessage,
  type ThreadMessageLike,
} from '@assistant-ui/react'
import { Bot, Brain, Check, ChevronDown, ChevronRight, Copy, FastForward, ImagePlus, Pause, Pencil, Play, RefreshCw, SendHorizontal, Settings2, Sparkles, Square, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { ImageAttachment, ModelConfiguration } from '../api'
import type { Language } from '../i18n'
import { copy } from '../i18n'
import { Button } from './ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu'

interface ChatPanelProps {
  language: Language
  conversationTitle: string
  initialMessages: readonly ThreadMessageLike[]
  model: ModelConfiguration | null
  taskStatus: AgentTaskStatus | null
  onPauseTask: () => void
  onResumeTask: () => void
  onRunAgent: (goal: string, images: ImageAttachment[], signal: AbortSignal, conversationContext: string) => Promise<AgentRunResult>
  onMessagesChange: (messages: ThreadMessageLike[]) => void
  onModelChange: (id: string) => void
  onOpenModelSettings: () => void
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024

class ModelForgeImageAdapter implements AttachmentAdapter {
  private base = new SimpleImageAttachmentAdapter()
  private pending = new Set<string>()

  accept = 'image/jpeg,image/png,image/webp'

  async add({ file }: { file: File }) {
    if (file.size > MAX_IMAGE_BYTES) throw new Error('Image must be 5 MB or smaller')
    if (this.pending.size >= 3) throw new Error('You can attach up to 3 images')
    const attachment = await this.base.add({ file })
    this.pending.add(attachment.id)
    return attachment
  }

  async remove(attachment: Attachment) {
    this.pending.delete(attachment.id)
  }

  async send(attachment: PendingAttachment) {
    const completed = await this.base.send(attachment)
    this.pending.delete(attachment.id)
    return completed
  }
}

export function ChatPanel({ language, conversationTitle, initialMessages, model, taskStatus, onPauseTask, onResumeTask, onRunAgent, onMessagesChange, onModelChange, onOpenModelSettings }: ChatPanelProps) {
  const t = copy[language]
  const imageAdapter = useMemo(() => new ModelForgeImageAdapter(), [])
  const suggestionAdapter = useMemo<SuggestionAdapter>(() => ({
    async generate({ messages }) {
      const lastMessage = messages.at(-1)
      if (lastMessage?.role !== 'assistant' || lastMessage.status.type !== 'complete') return []
      return [{ prompt: t.followUpScale }, { prompt: t.followUpMaterial }, { prompt: t.followUpDetail }]
    },
  }), [t.followUpDetail, t.followUpMaterial, t.followUpScale])
  const chatModel = useMemo<ChatModelAdapter>(() => ({
    async *run({ messages, abortSignal }) {
      const userMessage = [...messages].reverse().find((message) => message.role === 'user')
      if (!userMessage) return

      const goal = userMessage.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n').trim()
      const persistedMessages = messages.map(toMessageLike)
      onMessagesChange(persistedMessages)
      const planningPart = { type: 'reasoning', text: t.planning } as const
      yield { content: [planningPart] }
      try {
        const result = await onRunAgent(goal, imagePartsToAttachments(userMessage), abortSignal, buildConversationContext(messages))
        const answer = result.status === 'completed' ? result.finalMessage : t.maxSteps
        const content: ThreadAssistantMessagePart[] = [planningPart, ...result.steps.map((step) => ({ type: 'reasoning' as const, text: describeAgentStep(step, language) })), { type: 'text', text: answer }]
        onMessagesChange([...persistedMessages, { role: 'assistant', content, status: { type: 'complete', reason: 'stop' } }])
        yield { content, metadata: { custom: { sceneObjectCount: result.scene.objects.length } } }
      } catch (error) {
        const cancelled = error instanceof DOMException && error.name === 'AbortError'
        onMessagesChange([...persistedMessages, { role: 'assistant', content: [], status: { type: 'incomplete', reason: cancelled ? 'cancelled' : 'error', error: { message: error instanceof Error ? error.message : t.runFailed } } }])
        throw error
      }
    },
  }), [language, onMessagesChange, onRunAgent, t.maxSteps, t.planning, t.runFailed])

  const runtime = useLocalRuntime(chatModel, { initialMessages, unstable_enableMessageQueue: true, adapters: { attachments: imageAdapter, suggestion: suggestionAdapter } })

  return (
    <section className="chat-panel">
      <header className="chat-header"><span>{conversationTitle}</span>{taskStatus !== null && <span className={`task-status is-${taskStatus}`}>{taskStatus === 'paused' ? t.paused : t.running}</span>}</header>
      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="aui-thread">
          <ThreadPrimitive.Viewport className="conversation aui-thread-viewport">
            <ThreadPrimitive.Empty><div className="welcome-message"><span><Sparkles size={19} /></span><h1>{t.greeting}</h1><p>{t.intro}</p></div></ThreadPrimitive.Empty>
            <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage: () => <AssistantMessage language={language} />, EditComposer: () => <EditComposer language={language} /> }} />
            <ThreadPrimitive.ViewportFooter className="aui-viewport-footer"><FollowUpSuggestions /></ThreadPrimitive.ViewportFooter>
          </ThreadPrimitive.Viewport>
          <Composer model={model} language={language} taskStatus={taskStatus} onPauseTask={onPauseTask} onResumeTask={onResumeTask} onModelChange={onModelChange} onOpenModelSettings={onOpenModelSettings} />
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </section>
  )
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="aui-message aui-user-message">
      <MessagePrimitive.Attachments>{() => <SentImageAttachment />}</MessagePrimitive.Attachments>
      <div className="aui-message-content"><MessagePrimitive.Parts /></div>
      <ActionBarPrimitive.Root className="aui-message-actions" autohide="not-last">
        <ActionBarPrimitive.Edit aria-label="Edit message"><Pencil size={13} /></ActionBarPrimitive.Edit>
        <ActionBarPrimitive.Copy aria-label="Copy message"><Copy size={13} /></ActionBarPrimitive.Copy>
      </ActionBarPrimitive.Root>
    </MessagePrimitive.Root>
  )
}

function AssistantMessage({ language }: { language: Language }) {
  const t = copy[language]
  return (
    <MessagePrimitive.Root className="aui-message aui-assistant-message">
      <span className="assistant-avatar"><Bot size={16} /></span>
      <div className="aui-assistant-body">
        <div className="aui-message-content"><AssistantMessageParts language={language} /></div>
        <MessagePrimitive.Error><div className="aui-message-error">{t.runFailed}</div></MessagePrimitive.Error>
        <ActionBarPrimitive.Root className="aui-message-actions" hideWhenRunning autohide="not-last">
          <ActionBarPrimitive.Copy aria-label="Copy response"><Copy size={13} /></ActionBarPrimitive.Copy>
          <ActionBarPrimitive.Reload aria-label="Retry"><RefreshCw size={13} /></ActionBarPrimitive.Reload>
        </ActionBarPrimitive.Root>
      </div>
    </MessagePrimitive.Root>
  )
}

function EditComposer({ language }: { language: Language }) {
  const t = copy[language]
  return (
    <ComposerPrimitive.Root className="aui-edit-composer">
      <ComposerPrimitive.Input aria-label={t.placeholder} />
      <div className="aui-edit-actions"><ComposerPrimitive.Cancel>{t.cancel}</ComposerPrimitive.Cancel><ComposerPrimitive.Send>{t.save}</ComposerPrimitive.Send></div>
    </ComposerPrimitive.Root>
  )
}

function Composer({ model, language, taskStatus, onPauseTask, onResumeTask, onModelChange, onOpenModelSettings }: { model: ModelConfiguration | null; language: Language; taskStatus: AgentTaskStatus | null; onPauseTask: () => void; onResumeTask: () => void; onModelChange: (id: string) => void; onOpenModelSettings: () => void }) {
  const t = copy[language]
  return (
    <div className="composer-wrap">
      <ComposerPrimitive.AttachmentDropzone className="aui-dropzone">
        <ComposerPrimitive.Root className="composer">
          <ComposerPrimitive.Queue>{() => <QueuedMessage language={language} />}</ComposerPrimitive.Queue>
          <ComposerPrimitive.Attachments>{() => <ComposerImageAttachment language={language} />}</ComposerPrimitive.Attachments>
          <ComposerPrimitive.Input className="aui-composer-input" placeholder={t.placeholder} maxLength={1400} submitMode="enter" />
          <div className="composer-actions">
            <ComposerPrimitive.AddAttachment className="aui-icon-button" aria-label={t.uploadImage} title={t.imageLimit}><ImagePlus size={18} /></ComposerPrimitive.AddAttachment>
            <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className="model-chip"><Bot size={15} />{model?.configured ? model.model : t.selectModel}<ChevronDown size={13} /><span className={model?.configured ? 'connected-dot' : 'missing-dot'} /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="model-menu">{model?.availableModels.map((item) => <DropdownMenuItem key={item.id} onSelect={() => onModelChange(item.id)}><span><Bot size={14} />{item.model}<small>{item.provider === 'kimi' ? 'Kimi' : 'OpenAI'}</small></span>{item.id === model.id && <Check size={15} />}</DropdownMenuItem>)}<div className="model-menu-separator" /><DropdownMenuItem onSelect={onOpenModelSettings}><span><Settings2 size={14} />{t.configureModels}</span></DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
            <ComposerPrimitive.Send className="aui-send-button" aria-label="Send"><SendHorizontal size={17} /></ComposerPrimitive.Send>
            <ThreadPrimitive.If running>
              {taskStatus === 'paused'
                ? <button type="button" className="aui-pause-button" aria-label={t.resumeTask} title={t.resumeTask} onClick={onResumeTask}><Play size={14} /></button>
                : <button type="button" className="aui-pause-button" aria-label={t.pauseTask} title={t.pauseTask} onClick={onPauseTask}><Pause size={14} /></button>}
              <ComposerPrimitive.Cancel className="aui-stop-button" aria-label="Stop"><Square size={13} /></ComposerPrimitive.Cancel>
            </ThreadPrimitive.If>
          </div>
        </ComposerPrimitive.Root>
      </ComposerPrimitive.AttachmentDropzone>
    </div>
  )
}

function QueuedMessage({ language }: { language: Language }) {
  const t = copy[language]
  return (
    <div className="aui-queue-item">
      <span className="aui-queue-label">{t.queued}</span>
      <QueueItemPrimitive.Text />
      <QueueItemPrimitive.Steer aria-label={t.runNext} title={t.runNext}><FastForward size={13} /></QueueItemPrimitive.Steer>
      <QueueItemPrimitive.Remove aria-label={t.removeQueued} title={t.removeQueued}><X size={13} /></QueueItemPrimitive.Remove>
    </div>
  )
}

function FollowUpSuggestions() {
  return (
    <div className="aui-followups">
      <ThreadPrimitive.Suggestions>{() => <SuggestionPrimitive.Trigger send><SuggestionPrimitive.Title /></SuggestionPrimitive.Trigger>}</ThreadPrimitive.Suggestions>
    </div>
  )
}

function AssistantMessageParts({ language }: { language: Language }) {
  return (
    <MessagePrimitive.GroupedParts groupBy={groupPartByType({ reasoning: ['group-reasoning'] })}>
      {({ part, children }) => {
        if (part.type === 'group-reasoning') return <ThinkingGroup language={language} running={part.status.type === 'running'}>{children}</ThinkingGroup>
        if (part.type === 'reasoning') return <MessagePartPrimitive.Text component="p" className="aui-reasoning-step" />
        if (part.type === 'text') return <MessagePartPrimitive.Text component="p" />
        if (part.type === 'image') return <MessagePartPrimitive.Image />
        return null
      }}
    </MessagePrimitive.GroupedParts>
  )
}

function ThinkingGroup({ language, running, children }: { language: Language; running: boolean; children: ReactNode }) {
  const t = copy[language]
  const [manuallyOpen, setManuallyOpen] = useState(false)
  const open = running || manuallyOpen
  return (
    <div className={`aui-thinking ${running ? 'is-running' : ''}`}>
      <button type="button" onClick={() => { if (!running) setManuallyOpen((value) => !value) }}><Brain size={14} /><span>{running ? t.thinkingActive : t.thinking}</span>{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
      {open && <div className="aui-thinking-content">{children}</div>}
    </div>
  )
}

function ComposerImageAttachment({ language }: { language: Language }) {
  const t = copy[language]
  return <AttachmentPrimitive.Root className="attachment"><AttachmentPrimitive.unstable_Thumb className="attachment-thumb" /><AttachmentPrimitive.Remove aria-label={t.removeImage}><X size={13} /></AttachmentPrimitive.Remove></AttachmentPrimitive.Root>
}

function SentImageAttachment() {
  return <AttachmentPrimitive.Root className="submitted-image"><AttachmentPrimitive.unstable_Thumb className="attachment-thumb" /><span><AttachmentPrimitive.Name /></span></AttachmentPrimitive.Root>
}

function describeAgentStep(step: AgentStep, language: Language) {
  if (step.reasoning?.trim()) return step.reasoning.trim().slice(0, 280)
  if (!step.toolResult.success) return language === 'zh' ? `第 ${step.iteration} 步未能应用，正在尝试修正。` : `Step ${step.iteration} could not be applied. Trying a correction.`

  const toolCall = isRecord(step.toolCall) ? step.toolCall : {}
  const toolName = typeof toolCall.name === 'string' ? toolCall.name : ''
  const argumentsValue = isRecord(toolCall.arguments) ? toolCall.arguments : {}
  const target = typeof argumentsValue.name === 'string' ? argumentsValue.name : typeof argumentsValue.id === 'string' ? argumentsValue.id : language === 'zh' ? '场景对象' : 'scene object'

  if (language === 'zh') {
    if (toolName === 'create_primitive') return `创建「${target}」并加入场景。`
    if (toolName === 'update_transform') return `调整「${target}」的位置、旋转或比例。`
    if (toolName === 'update_material') return `更新「${target}」的材质和配色。`
    return `完成第 ${step.iteration} 步场景调整。`
  }
  if (toolName === 'create_primitive') return `Created “${target}” and added it to the scene.`
  if (toolName === 'update_transform') return `Adjusted the position, rotation, or scale of “${target}”.`
  if (toolName === 'update_material') return `Updated the material and color of “${target}”.`
  return `Completed scene adjustment ${step.iteration}.`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function buildConversationContext(messages: readonly ThreadMessage[]) {
  return messages.slice(0, -1).slice(-4).map((message) => {
    const text = message.content.filter((part) => part.type === 'text').map((part) => part.text).join(' ').trim()
    return text ? `${message.role === 'user' ? 'User' : 'Assistant'}: ${text}` : ''
  }).filter(Boolean).join('\n').slice(-400)
}

function imagePartsToAttachments(message: ThreadMessage): ImageAttachment[] {
  return message.content.flatMap((part, index) => {
    if (part.type !== 'image' || !part.image.startsWith('data:image/')) return []
    const mimeType = part.image.slice(5, part.image.indexOf(';'))
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') return []
    return [{ id: crypto.randomUUID(), name: part.filename ?? `reference-${index + 1}`, mimeType: mimeType as ImageAttachment['mimeType'], size: dataUrlByteSize(part.image), dataUrl: part.image }]
  }).slice(0, 3)
}

function dataUrlByteSize(dataUrl: string) {
  const base64 = dataUrl.split(',')[1] ?? ''
  return Math.floor(base64.length * 0.75)
}

function toMessageLike(message: ThreadMessage): ThreadMessageLike {
  return { id: message.id, role: message.role, content: message.content, createdAt: message.createdAt, status: message.status, attachments: message.attachments }
}
