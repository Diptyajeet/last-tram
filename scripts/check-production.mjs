/**
 * Builds the website as a server would, and checks what must be true of the result:
 * it refuses to start with the test sign-in or without its secrets, it has no test
 * sign-in, and the home page stays small and free of 3D.
 *   node scripts/check-production.mjs            builds first
 *   node scripts/check-production.mjs --built    uses the build that is there
 */
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { stopTree } from './stop.mjs'

const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web')
const next = join(web, 'node_modules', 'next', 'dist', 'bin', 'next')
const PORT = 3431
const clean = { ...process.env, NEXT_DIST: '.next-check', NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' }
for (const name of ['TEST_LOGIN', 'LOCAL_PRODUCTION', 'AUTH_SECRET', 'ROOM_SECRET', 'DATABASE_URL']) delete clean[name]
const local = { ...clean, LOCAL_PRODUCTION: '1', LOCAL_DB: 'memory', SITE_URL: `http://localhost:${PORT}` }

const failed = []
const check = (name, isGood, detail = '') => { console.log(`${isGood ? 'ok  ' : 'FAIL'} ${name} ${detail}`); if (!isGood) failed.push(name) }

/** Starts the build and waits until it answers or ends. */
async function start(env) {
  const child = spawn(process.execPath, [next, 'start', '-p', String(PORT), '-H', 'localhost'], { cwd: web, env })
  let output = ''
  child.stdout.on('data', (d) => { output += d })
  child.stderr.on('data', (d) => { output += d })
  for (let i = 0; i < 60; i++) {
    await new Promise((done) => setTimeout(done, 250))
    if (child.exitCode !== null) return { child, output, isUp: false }
    const answer = await fetch(`http://localhost:${PORT}/api/rpc/me`, { method: 'POST', body: '{}', headers: { origin: `http://localhost:${PORT}` } }).catch(() => null)
    if (answer) return { child, output, isUp: answer.ok }
  }
  return { child, output, isUp: false }
}

if (!process.argv.includes('--built')) {
  const build = spawnSync(process.execPath, [next, 'build'], { cwd: web, env: local, encoding: 'utf8' })
  if (build.status !== 0) { console.error(build.stdout, build.stderr); process.exit(1) }
}

const testing = await start({ ...local, TEST_LOGIN: '1' })
check('refuses to start with TEST_LOGIN=1', !testing.isUp && testing.output.includes('TEST_LOGIN is on'))
stopTree(testing.child)
const bare = await start(clean)
check('refuses to start without its secrets', !bare.isUp && bare.output.includes('AUTH_SECRET'))
stopTree(bare.child)

const site = await start(local)
try {
  check('starts with good settings', site.isUp)
  const at = (path, init) => fetch(`http://localhost:${PORT}${path}`, init)
  check('has no test sign-in', (await at('/api/test-login', { method: 'POST', body: '{"name":"x"}' })).status === 404)
  check('refuses questions from other websites', (await at('/api/rpc/me', { method: 'POST', body: '{}', headers: { origin: 'https://elsewhere.example' } })).status === 403)
  const page = await at('/')
  check('sends the security headers', page.headers.get('content-security-policy')?.includes("frame-ancestors 'none'") && page.headers.get('x-content-type-options') === 'nosniff')
  const html = await page.text()
  const files = [...new Set([...html.matchAll(/\/_next\/static\/[^"\\]+?\.js/g)].map((m) => m[0]))]
  let size = 0, has3d = false
  for (const file of files) { const code = await (await at(file)).text(); size += gzipSync(code).length; has3d ||= code.includes('WebGLRenderer') }
  check('home page JavaScript is below 200 KB', size > 0 && size < 200_000, `${Math.round(size / 1000)} KB compressed in ${files.length} files`)
  check('home page has no 3D code', !has3d)
} finally { stopTree(site.child) }
process.exitCode = failed.length ? 1 : 0
