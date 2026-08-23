# Day 01 - ModelForge Agent 项目初始化与协议层

日期：2026-08-21

## 今日目标

从空文件夹开始搭建 ModelForge Agent，为后续实现真正的 3D Agent Loop 建立可靠的工程基础。

ModelForge Agent 的目标不是一次性调用模型生成 Scene JSON，而是让 Agent 能够持续执行：

```text
读取场景
→ 决定下一步工具调用
→ 校验工具参数
→ 修改 3D 场景
→ 保存执行结果
→ 渲染与检查
→ 根据观察结果继续修正或结束
```

V0 的首个验证任务是：通过结构化工具调用创建一台低多边形复古收音机。

## 今日完成内容

### 1. 确定技术方向

最终选择 Node.js + TypeScript 作为 Agent 后端，而不是 Python。

主要原因：

- 前端和 Three.js 工具执行器本身使用 TypeScript。
- 前端、后端和工具系统可以共享类型与 Zod Schema。
- 减少 Python 与 Node.js 之间同步 Scene DSL 的额外边界。
- 后续可以自然接入 BullMQ、Trigger.dev、LangGraph.js 等任务或 Agent 基础设施。
- 如果未来需要 Blender 深度建模，可单独增加 Python Blender Worker，而不必更换整个后端。

当前计划中的技术结构：

```text
apps/web             React + Vite + TypeScript + Three.js
services/agent       Node.js + TypeScript + Fastify
packages/contracts   Zod Schema + 共享 TypeScript 类型
```

### 2. 初始化 Monorepo

创建了以下顶层目录：

```text
modelforge-agent/
├── apps/
├── services/
├── packages/
└── docs/
```

根目录使用 npm Workspaces 管理多个包：

```json
{
  "private": true,
  "workspaces": [
    "apps/*",
    "services/*",
    "packages/*"
  ]
}
```

Workspaces 的作用：

- 在一个 Git 仓库中管理前端、后端和共享包。
- 从根目录统一安装和管理依赖。
- 自动链接本地包，不需要手动执行 `npm link`。
- 让前端和后端都能引用 `@modelforge/contracts`。

### 3. 创建并验证前端项目

使用 Vite 创建了 React + TypeScript 前端：

```text
apps/web
```

选择 Vite 的原因：

- 3D 渲染主要发生在浏览器，不依赖 SSR 或 SEO。
- 开发服务器和热更新适合 Three.js 场景调试。
- 前端只负责界面、场景预览和 Agent 事件展示，后端职责保持独立。

执行生产构建并通过：

```bash
npm --prefix apps/web run build
```

验证结果：TypeScript 检查和 Vite 构建均成功。

### 4. 初始化 Node.js Agent 后端

创建了后端 Workspace：

```text
services/agent
```

包名设置为：

```text
@modelforge/agent
```

当前已安装：

- `fastify`：提供 HTTP API。
- `typescript`：类型检查和编译。
- `tsx`：开发时直接运行 TypeScript。
- `@types/node`：Node.js API 类型。
- `@modelforge/contracts`：引用本地共享协议。

后端使用 ES Module：

```json
{
  "type": "module"
}
```

并已生成严格模式的 TypeScript 配置。后端源码目录尚未创建，这是下一步工作。

### 5. 理解并创建共享协议包

创建了：

```text
packages/contracts
```

包名：

```text
@modelforge/contracts
```

`contracts` 不是业务代码，而是前端、后端和 LLM 工具系统共同遵守的数据协议。

它负责定义：

- 数据字段叫什么。
- 字段是什么类型。
- 哪些值合法。
- 运行时如何拒绝错误的模型输出。

当前目录：

```text
packages/contracts/src/
├── index.ts
├── scene.ts
├── scene.test.ts
├── tools.ts
└── tools.test.ts
```

## 今日实现的核心协议

### SceneState

`scene.ts` 定义了第一版 3D 场景结构：

- `SceneState`
- `SceneObject`
- `Geometry`
- `Transform`
- `Material`
- `Vector3`

当前支持的基础几何体：

- Box
- Sphere
- Cylinder

当前约束包括：

- 坐标必须是有限数字，并限制在合理范围内。
- 几何尺寸和缩放必须大于零。
- 材质颜色必须是六位十六进制颜色。
- `roughness` 和 `metalness` 必须位于 `0～1`。
- 单个场景最多包含 500 个对象。
- 场景对象 ID 不允许重复。

一个核心设计原则：

> `SceneState` 是唯一真实状态，Three.js Scene 只是它的渲染结果。

这样可以实现事件回放、版本恢复、测试以及后续 Worker 崩溃后的任务恢复。

### ToolCall

`tools.ts` 定义了第一个 Agent 工具：

```text
create_primitive
```

一个 Tool Call 包含：

- `id`：唯一工具调用 ID，用于幂等。
- `name`：工具名称。
- `expectedSceneVersion`：调用方预期的场景版本。
- `arguments`：经过 Zod 校验的工具参数。

`expectedSceneVersion` 后续用于乐观并发控制：如果用户或另一个任务已经修改场景，旧版本 Tool Call 不能直接覆盖新场景。

### ToolResult

工具结果明确分为成功和失败：

```text
ToolSuccessResult
ToolFailureResult
```

失败结果必须包含：

- 错误码
- 错误信息
- 是否可以重试

当前错误码：

- `INVALID_ARGUMENTS`
- `VERSION_CONFLICT`
- `OBJECT_ALREADY_EXISTS`
- `INTERNAL_ERROR`

这种结构方便 Agent 判断应该修正参数、重新观察场景、重试，还是直接终止。

## TypeScript 类型与 Zod 的区别

TypeScript 类型只在编译阶段存在，代码运行后会被删除。LLM、HTTP 请求和数据库返回值都是外部数据，不能仅依赖 TypeScript。

Zod 用于运行时校验：

```ts
const result = ToolCallSchema.safeParse(modelOutput)
```

因此同一份协议同时提供：

- TypeScript 类型检查与自动补全。
- Zod 运行时数据验证。

## 测试与构建

协议包使用 Vitest。

当前测试：

- 合法 Box 场景可以通过校验。
- 重复对象 ID 会被拒绝。
- 合法 `create_primitive` Tool Call 可以通过校验。

当前验证结果：

```text
Test Files  2 passed (2)
Tests       3 passed (3)
```

协议包已经成功构建，并生成：

```text
dist/index.js
dist/index.d.ts
dist/scene.js
dist/scene.d.ts
dist/tools.js
dist/tools.d.ts
```

测试文件已通过 `tsconfig.json` 的 `exclude` 排除，不会进入正式构建产物。

## 今天遇到的问题

### zsh 展开 `*`

错误命令：

```bash
npm install --workspace services/agent @modelforge/contracts@*
```

zsh 报错：

```text
zsh: no matches found: @modelforge/contracts@*
```

原因：zsh 将 `*` 当成文件通配符，在命令交给 npm 之前就尝试展开。

修复：

```bash
npm install --workspace services/agent '@modelforge/contracts@*'
```

### 测试文件进入 `dist`

第一次构建时，`scene.test.ts` 和 `tools.test.ts` 也被 TypeScript 编译进了 `dist`。

修复方式：在 `packages/contracts/tsconfig.json` 中加入：

```jsonc
{
  "exclude": ["src/**/*.test.ts"]
}
```

随后删除旧的可生成产物并重新构建，最终 `dist` 中只保留正式协议文件。

## 对 Agent Loop 的初步理解

Agent Loop 是业务核心，不等于调用模型 API，也不等于 Trigger.dev。

```text
Agent Loop：决定如何观察、调用工具、处理结果和结束任务。
任务平台：负责队列、重试、并发、持久执行和监控。
```

ModelForge 后续的最小循环：

```text
加载 SceneState
→ 模型生成 Tool Call
→ Zod 校验
→ 检查 Scene Version
→ 幂等执行工具
→ 保存 Tool Result
→ 渲染并生成 Observation
→ 继续下一步或 finish
```

当前决定：先自行实现最小 Agent Loop，不立即引入 Trigger.dev 或 LangGraph。只有工具执行和循环逻辑稳定后，再选择任务基础设施。

## 下一步

下一次从下面这条操作继续：

```bash
mkdir -p services/agent/src
```

接下来将实现：

1. Agent 后端最小 Fastify Server。
2. 内存版 `SceneStore`。
3. 第一个真正执行场景修改的 `create_primitive` Tool Executor。
4. Tool Call 的版本检查与幂等处理。
5. 暂时不接 LLM，先用固定 Tool Call 验证执行链路。

## Day 01 总结

今天没有急着调用模型，而是先完成了最重要的底层工作：

- 确定 Node.js + TypeScript 技术路线。
- 建立 Monorepo。
- 验证 React 前端构建。
- 初始化 Fastify Agent 后端。
- 创建可共享、可运行时验证的 3D 场景协议。
- 定义第一版工具调用和结果协议。
- 建立测试和干净的构建流程。

当前项目已经具备实现第一个真实 3D 工具执行器的基础。
