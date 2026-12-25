import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { testTimeout: 100_000 },
  plugins: [cloudflareTest({
    wrangler: { configPath: './wrangler.jsonc' },
    miniflare: { bindings: { ROOM_SECRET: 'only-for-tests', WEB_URL: 'https://app.test', TEST_ROUTES: '1' } },
  })],
})
