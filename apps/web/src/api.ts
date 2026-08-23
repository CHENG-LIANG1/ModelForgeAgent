import type { AgentRunResult, AgentTaskSnapshot, SceneState } from '@modelforge/contracts'

export interface HealthStatus {
  status: 'ok'
  service: string
  modelConfigured: boolean
}

export interface ModelConfiguration {
  id: string
  provider: 'kimi' | 'openai-compatible'
  model: string
  baseURL: string
  configured: boolean
  availableModels: Array<{ id: string; provider: ModelConfiguration['provider']; model: string; baseURL: string }>
}

export interface ImageAttachment {
  id: string
  name: string
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  size: number
  dataUrl: string
}

export interface ModelConfigurationInput {
  provider: ModelConfiguration['provider']
  model: string
  baseURL: string
  apiKey: string
}

interface ApiErrorBody {
  error?: { code?: string; message?: string }
}

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & ApiErrorBody
  if (!response.ok) {
    throw new Error(body.error?.message ?? `Request failed (${response.status})`)
  }
  return body
}

export async function getHealth(): Promise<HealthStatus> {
  return readJson<HealthStatus>(await fetch('/api/health'))
}

export async function getScene(): Promise<SceneState> {
  return readJson<SceneState>(await fetch('/api/scene'))
}

export async function getModelConfiguration(): Promise<ModelConfiguration> {
  return readJson<ModelConfiguration>(await fetch('/api/model/config'))
}

export async function saveModelConfiguration(input: ModelConfigurationInput): Promise<ModelConfiguration> {
  return readJson<ModelConfiguration>(await fetch('/api/model/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }))
}

export async function activateModel(id: string): Promise<ModelConfiguration> {
  return readJson<ModelConfiguration>(await fetch('/api/model/active', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
  }))
}

export async function updateModelConfiguration(id: string, input: Omit<ModelConfigurationInput, 'apiKey'> & { apiKey?: string }): Promise<ModelConfiguration> {
  return readJson<ModelConfiguration>(await fetch(`/api/models/${encodeURIComponent(id)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  }))
}

export async function deleteModelConfiguration(id: string): Promise<ModelConfiguration> {
  return readJson<ModelConfiguration>(await fetch(`/api/models/${encodeURIComponent(id)}`, { method: 'DELETE' }))
}

export async function startAgentTask(goal: string, maxIterations: number, images: ImageAttachment[] = []): Promise<AgentTaskSnapshot> {
  return readJson<AgentTaskSnapshot>(await fetch('/api/agent/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal, maxIterations, images: images.map(({ name, mimeType, dataUrl }) => ({ name, mimeType, dataUrl })) }),
  }))
}

export async function getAgentTask(id: string, signal?: AbortSignal): Promise<AgentTaskSnapshot> {
  return readJson<AgentTaskSnapshot>(await fetch(`/api/agent/tasks/${encodeURIComponent(id)}`, { signal }))
}

export async function pauseAgentTask(id: string): Promise<AgentTaskSnapshot> {
  return updateAgentTask(id, 'pause')
}

export async function resumeAgentTask(id: string): Promise<AgentTaskSnapshot> {
  return updateAgentTask(id, 'resume')
}

export async function cancelAgentTask(id: string): Promise<AgentTaskSnapshot> {
  return updateAgentTask(id, 'cancel')
}

async function updateAgentTask(id: string, action: 'pause' | 'resume' | 'cancel'): Promise<AgentTaskSnapshot> {
  return readJson<AgentTaskSnapshot>(await fetch(`/api/agent/tasks/${encodeURIComponent(id)}/${action}`, { method: 'POST' }))
}

export async function runAgent(
  goal: string,
  maxIterations: number,
  images: ImageAttachment[] = [],
  signal?: AbortSignal,
  onTaskChange?: (task: AgentTaskSnapshot) => void,
): Promise<AgentRunResult> {
  const started = await startAgentTask(goal, maxIterations, images)
  onTaskChange?.(started)

  try {
    let task = started
    while (task.status === 'running' || task.status === 'paused') {
      await waitForPoll(signal)
      task = await getAgentTask(task.id, signal)
      onTaskChange?.(task)
    }

    if (task.status === 'completed' && task.result !== undefined) return task.result
    if (task.status === 'cancelled') throw new DOMException('Agent task cancelled', 'AbortError')
    throw new Error(task.error ?? 'Agent task failed')
  } catch (error) {
    if (signal?.aborted) {
      await cancelAgentTask(started.id).catch(() => undefined)
      throw new DOMException('Agent task cancelled', 'AbortError')
    }
    throw error
  }
}

function waitForPoll(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Agent task cancelled', 'AbortError'))
      return
    }
    const timer = window.setTimeout(finish, 300)
    function finish() {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    function abort() {
      window.clearTimeout(timer)
      reject(new DOMException('Agent task cancelled', 'AbortError'))
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

export async function replaceScene(scene: SceneState): Promise<SceneState> {
  return readJson<SceneState>(await fetch('/api/scene', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(scene),
  }))
}

export async function resetScene(): Promise<SceneState> {
  return readJson<SceneState>(await fetch('/api/scene/reset', { method: 'POST' }))
}
