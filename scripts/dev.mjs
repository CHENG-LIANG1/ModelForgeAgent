import { spawn, spawnSync } from 'node:child_process'

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const contractsBuild = spawnSync(
  npmCommand,
  ['run', 'build', '--workspace', 'packages/contracts'],
  { stdio: 'inherit' },
)

if (contractsBuild.status !== 0) {
  process.exit(contractsBuild.status ?? 1)
}

const processes = [
  spawn(npmCommand, ['run', 'dev', '--workspace', 'services/agent'], {
    stdio: 'inherit',
    env: process.env,
  }),
  spawn(npmCommand, ['run', 'dev', '--workspace', 'apps/web'], {
    stdio: 'inherit',
    env: process.env,
  }),
]

let stopping = false

function stop(exitCode = 0) {
  if (stopping) return
  stopping = true
  for (const child of processes) child.kill('SIGTERM')
  process.exitCode = exitCode
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

for (const child of processes) {
  child.on('error', (error) => {
    console.error(error)
    stop(1)
  })
  child.on('exit', (code, signal) => {
    if (!stopping && signal === null && code !== 0) stop(code ?? 1)
  })
}
