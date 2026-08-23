# ModelForge Agent

ModelForge is a stateful 3D-building agent. A model decides one action at a time, the host validates and executes typed tools, and the resulting scene is rendered in an interactive Three.js editor.

## What makes it an agent

```text
User goal
  → K3 inspects the current scene and tool history
  → chooses one typed tool call
  → ToolExecutor validates and mutates SceneStore
  → result and new scene version return to K3
  → loop continues until K3 finishes or the step limit is reached
```

The model cannot directly change UI state. Every mutation passes through shared Zod contracts and optimistic scene-version checks.

## Run locally

Requirements: Node.js 24+ and npm. You can start the interface before configuring a model.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173), then use **Settings → Models** to configure the provider, model, base URL, and API key. The key is kept only in the current backend process and is never returned to the browser. Theme, language, and reusable instructions live in the same settings area.

The frontend proxies `/api` to the Fastify service on `127.0.0.1:3001`.

Optional model settings:

```bash
export KIMI_MODEL=k3
export KIMI_BASE_URL=https://api.kimi.com/coding/v1
export KIMI_TIMEOUT_MS=60000
```

You can also provide `KIMI_API_KEY` before startup if you prefer environment-based configuration.

## Verify

```bash
npm run check
```

This builds the shared contracts and frontend, type-checks the backend, runs both test suites, and lints the web app.

## Architecture

- `apps/web`: React, Vite, React Three Fiber editor.
- `services/agent`: Fastify API, K3 adapter, Agent Loop, ToolExecutor, in-memory SceneStore.
- `packages/contracts`: shared Zod schemas and TypeScript types.
- `docs`: learning notes and visual implementation reference.

MVP tools: `create_primitive`, `update_transform`, and `update_material`. Supported geometry: box, sphere, and cylinder. Scene persistence is intentionally in-memory for this version.
