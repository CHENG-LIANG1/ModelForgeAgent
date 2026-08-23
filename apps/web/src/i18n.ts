export type Language = 'zh' | 'en'

export const copy = {
  zh: {
    newScene: '新建场景', recent: '最近', settings: '设置', language: '语言', chinese: '中文', english: 'English',
    greeting: '想创建什么？', intro: '描述一个物体或完整场景，我会规划并逐步搭建。', placeholder: '描述你想创建的 3D 场景…',
    scene: '场景', objects: '个对象', reset: '重置场景', expand: '全屏查看', modelSettings: '模型设置',
    provider: '服务商', model: '模型', apiKey: 'API Key', baseUrl: '接口地址', advanced: '高级设置',
    cancel: '取消', save: '保存', saving: '保存中…', configured: '已连接', notConfigured: '配置模型',
    keyHint: 'Key 只保存在当前后端进程内，不会返回浏览器。', runFailed: '任务未完成', configureFirst: '请先配置模型，然后重新发送。',
    working: '正在构建场景…', built: '已搭建 {count} 个场景对象', completed: '场景已完成', maxSteps: '任务达到步数上限。',
    emptyHistory: '还没有其他场景', demoRadio: '复古收音机', demoCabin: '低多边形小屋', demoPedestal: '产品展台', justNow: '刚刚',
    modelSaved: '模型配置已保存', showDetails: '查看过程', hideDetails: '收起过程', clearConversation: '开始新的对话',
    general: '通用', models: '模型', instructions: '预置 Prompt', appearance: '外观', appearanceHint: '选择界面的显示主题。', system: '跟随系统', light: '浅色', dark: '深色',
    languageHint: '选择界面语言。', modelsHint: '配置模型服务和访问凭证。', instructionsHint: '这段内容会自动添加到每个新任务。',
    promptLabel: '预置 Prompt', promptHint: '让 Agent 默认遵循你的建模偏好。', resetPrompt: '恢复默认', saved: '已保存', back: '返回', emptyScene: '场景会在这里出现', viewportHint: '拖动旋转 · 滚轮缩放',
    selectModel: '选择模型', configureModels: '配置模型', uploadImage: '上传参考图', dropImages: '拖入图片作为参考', removeImage: '移除图片', imageLimit: '最多 3 张，每张不超过 5 MB',
    addModel: '添加模型', editModel: '编辑模型', deleteModel: '删除模型', activeModel: '当前使用', useModel: '设为当前', noModels: '还没有配置模型', modelCount: '{count} 个模型', optionalKeyHint: '留空将继续使用原 API Key。', deleteModelTitle: '删除模型？', deleteModelDescription: '删除后无法恢复；API Key 也会从当前后端进程中移除。',
    conversationActions: '对话操作', renameConversation: '重命名', pinConversation: '置顶', unpinConversation: '取消置顶', deleteConversation: '删除对话', conversationName: '对话名称', deleteConversationTitle: '删除这条对话？', deleteConversationDescription: '对话记录和对应场景将从当前会话中移除。',
    exportModel: '导出 GLB', exporting: '正在导出…', copyCode: '复制 Three.js 代码', copied: '已复制', thinking: '思考过程', thinkingActive: '正在思考…', queued: '排队中', runNext: '优先执行', removeQueued: '移出队列', followUpScale: '把主体放大并调整构图', followUpMaterial: '优化材质和配色', followUpDetail: '继续补充场景细节', planning: '正在分析需求并检查当前场景。',
    importModel: '导入 3D 模型', importing: '正在导入…', importFailed: '导入失败', importHint: '支持自包含 GLB、GLTF、OBJ、STL、FBX，最大 30 MB', pauseTask: '暂停任务', resumeTask: '继续任务', paused: '已暂停', running: '运行中',
  },
  en: {
    newScene: 'New scene', recent: 'Recent', settings: 'Settings', language: 'Language', chinese: '中文', english: 'English',
    greeting: 'What would you like to create?', intro: 'Describe an object or a complete scene. I’ll plan it and build it step by step.', placeholder: 'Describe the 3D scene you want to create…',
    scene: 'Scene', objects: 'objects', reset: 'Reset scene', expand: 'Open fullscreen', modelSettings: 'Model settings',
    provider: 'Provider', model: 'Model', apiKey: 'API key', baseUrl: 'Base URL', advanced: 'Advanced',
    cancel: 'Cancel', save: 'Save', saving: 'Saving…', configured: 'Connected', notConfigured: 'Configure model',
    keyHint: 'The key stays in the current backend process and is never returned to the browser.', runFailed: 'The task did not finish', configureFirst: 'Configure a model, then send your request again.',
    working: 'Building your scene…', built: 'Built {count} scene objects', completed: 'Scene completed', maxSteps: 'The task reached its step limit.',
    emptyHistory: 'No other scenes yet', demoRadio: 'Retro radio', demoCabin: 'Low-poly cabin', demoPedestal: 'Product pedestal', justNow: 'Just now',
    modelSaved: 'Model settings saved', showDetails: 'Show activity', hideDetails: 'Hide activity', clearConversation: 'Start a new conversation',
    general: 'General', models: 'Models', instructions: 'Instructions', appearance: 'Appearance', appearanceHint: 'Choose how the interface looks.', system: 'System', light: 'Light', dark: 'Dark',
    languageHint: 'Choose the interface language.', modelsHint: 'Configure your model provider and credentials.', instructionsHint: 'This text is added to every new task.',
    promptLabel: 'Preset prompt', promptHint: 'Set the modeling preferences the agent should follow.', resetPrompt: 'Reset default', saved: 'Saved', back: 'Back', emptyScene: 'Your scene will appear here', viewportHint: 'Drag to orbit · Scroll to zoom',
    selectModel: 'Select model', configureModels: 'Configure models', uploadImage: 'Upload reference', dropImages: 'Drop images to add references', removeImage: 'Remove image', imageLimit: 'Up to 3 images, 5 MB each',
    addModel: 'Add model', editModel: 'Edit model', deleteModel: 'Delete model', activeModel: 'Active', useModel: 'Set active', noModels: 'No models configured', modelCount: '{count} models', optionalKeyHint: 'Leave blank to keep the existing API key.', deleteModelTitle: 'Delete model?', deleteModelDescription: 'This cannot be undone. Its API key will also be removed from the current backend process.',
    conversationActions: 'Conversation actions', renameConversation: 'Rename', pinConversation: 'Pin', unpinConversation: 'Unpin', deleteConversation: 'Delete conversation', conversationName: 'Conversation name', deleteConversationTitle: 'Delete this conversation?', deleteConversationDescription: 'Its messages and scene will be removed from the current session.',
    exportModel: 'Export GLB', exporting: 'Exporting…', copyCode: 'Copy Three.js code', copied: 'Copied', thinking: 'Thinking process', thinkingActive: 'Thinking…', queued: 'Queued', runNext: 'Run next', removeQueued: 'Remove from queue', followUpScale: 'Scale the subject and refine composition', followUpMaterial: 'Improve materials and colors', followUpDetail: 'Continue adding scene details', planning: 'Analyzing the request and checking the current scene.',
    importModel: 'Import 3D model', importing: 'Importing…', importFailed: 'Import failed', importHint: 'Supports self-contained GLB, GLTF, OBJ, STL, FBX up to 30 MB', pauseTask: 'Pause task', resumeTask: 'Resume task', paused: 'Paused', running: 'Running',
  },
} as const

export function interpolate(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((result, [key, value]) => result.replace(`{${key}}`, String(value)), template)
}
