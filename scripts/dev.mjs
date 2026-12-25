/**
 * Starts the whole game on this computer: the website, the rooms, and a database
 * in the folder .data. No accounts, no keys, no Docker.
 *
 *   node scripts/dev.mjs                 development, with a local sign-in
 *   node scripts/dev.mjs --production    the result of "pnpm build", without the local sign-in
 *   --port=3000 --rooms-port=8787        other ports
 *   --memory                             start with an empty database and keep nothing
 *   --test                               also opens the one-minute test route, and insists on the port
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { removeFolder, stopTree } from './stop.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const has = (name) => process.argv.includes(`--${name}`)
const option = (name, fallback) => Number(process.argv.find((each) => each.startsWith(`--${name}=`))?.split('=')[1] ?? fallback)

const isFree = (port, host) => new Promise((resolve) => {
  const probe = createServer()
  probe.once('error', () => resolve(false))
  probe.listen({ port, host }, () => probe.close(() => resolve(true)))
})
async function freePort(port) {
  while (!(await isFree(port, '::')) || !(await isFree(port, '127.0.0.1'))) port++
  return port
}

/** Secrets for this computer only. They are made once, so that you stay signed in. */
function localSecrets() {
  const file = join(root, '.data', 'local-secrets.json')
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  mkdirSync(dirname(file), { recursive: true })
  const secrets = { auth: randomBytes(32).toString('hex'), room: randomBytes(32).toString('hex') }
  writeFileSync(file, JSON.stringify(secrets))
  return secrets
}
// Settings of your own, for example Google keys, go into the file .env.
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'))

// Tests know their port beforehand, so another program there is an error and not a reason to move.
if (has('test') && !(await isFree(option('port', 3000), '127.0.0.1'))) throw new Error(`Port ${option('port', 3000)} is in use.`)
const [port, roomsPort] = [await freePort(option('port', 3000)), await freePort(option('rooms-port', 8787))]
const secrets = localSecrets()
const isProduction = has('production')
const own = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''))
const env = {
  NEXT_TELEMETRY_DISABLED: '1',
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_HIDE_BANNER: 'true',
  ...own,
  AUTH_SECRET: own.AUTH_SECRET ?? secrets.auth,
  ROOM_SECRET: own.ROOM_SECRET ?? secrets.room,
  SITE_URL: `http://localhost:${port}`,
  ROOMS_URL: `http://localhost:${roomsPort}`,
  LOCAL_DB: has('memory') ? 'memory' : '.data/db',
  LOCAL_PRODUCTION: '1',
  TEST_LOGIN: isProduction ? '0' : '1',
}

/** With --memory the rooms still need a folder. It is new each time and removed at the end. */
const roomsFolder = join(root, '.data', has('memory') ? `rooms-${process.pid}` : 'rooms')
if (has('memory')) process.on('exit', () => removeFolder(roomsFolder))

const children = []
function run(folder, script, args) {
  const cwd = join(root, 'apps', folder)
  const child = spawn(process.execPath, [join(cwd, 'node_modules', ...script), ...args], { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] })
  child.on('exit', (code) => stop(code ?? 1))
  children.push(child)
}
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  children.forEach(stopTree)
  process.exitCode = code
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

console.log(`\n  Last Tram: http://localhost:${port}\n`)
run('rooms', ['wrangler', 'bin', 'wrangler.js'], ['dev', `--port=${roomsPort}`, '--ip=127.0.0.1', '--var', `ROOM_SECRET:${env.ROOM_SECRET}`, '--var', `WEB_URL:${env.SITE_URL}`,
  ...(has('test') ? ['--var', 'TEST_ROUTES:1'] : []), '--show-interactive-dev-session=false', '--log-level=warn', '--persist-to', roomsFolder])
run('web', ['next', 'dist', 'bin', 'next'], [isProduction ? 'start' : 'dev', '-p', String(port), '-H', 'localhost'])
