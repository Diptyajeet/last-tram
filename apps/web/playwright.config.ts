import { defineConfig, devices } from '@playwright/test'

const port = 3417
/** Starts the whole game with an empty database, the local sign-in and the one-minute route. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  // Runs are played in real time, so they need a computer that is not too busy.
  workers: process.env.CI ? 1 : 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // The first visit of a page also compiles it.
  expect: { timeout: 20_000 },
  use: {
    actionTimeout: 15_000, baseURL: `http://localhost:${port}`,
    // Several browsers share one computer here, often without a graphics card.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${port}`, localStorage: [{ name: 'last-tram-settings', value: '{"quality":"low"}' }] }] },
    // A trace records every step, which is too much work for the small computers of GitHub.
    trace: process.env.CI ? 'off' : 'retain-on-failure', screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } } },
    // The engine of Safari. Touches need a tool that only Chromium has.
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 720 } }, grepInvert: /thumb|by touch/ },
  ],
  webServer: { command: `node ../../scripts/dev.mjs --memory --test --port=${port} --rooms-port=8917`, url: `http://localhost:${port}`, timeout: 90_000, stdout: 'ignore', stderr: 'pipe' },
})
