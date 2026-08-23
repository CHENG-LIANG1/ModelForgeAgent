/**
 * ModelForge Agent HTTP 服务启动入口。
 *
 * 作用：
 * - 创建 Fastify 应用。
 * - 从进程环境创建 Kimi 模型客户端。
 * - 读取 HOST 和 PORT 环境变量。
 * - 启动 HTTP 监听。
 * - 在启动失败时记录错误并返回非零退出码。
 *
 * 路由和领域依赖统一在 app.ts 中组装。
 */

import { buildApp } from "./app.js"
import { createModelClientFromEnv } from "./model-config.js"

const modelClient = createModelClientFromEnv()
const app = buildApp({
  ...(modelClient === undefined ? {} : { modelClient }),
})

const port = Number(process.env.PORT ?? 3001)
const host = process.env.HOST ?? "127.0.0.1"

try {
  await app.listen({
    port,
    host,
  })
} catch (error) {
  app.log.error(error)
  process.exitCode = 1
}
