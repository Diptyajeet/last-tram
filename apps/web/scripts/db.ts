/**
 * Creates or updates the tables of a real database. Safe to run again.
 *   DATABASE_URL=postgres://... pnpm --filter @last-tram/web db:deploy
 * On your own computer the site does this by itself.
 */
import { openPostgres } from '../src/server/db/index'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL to the database you want to prepare.')
const { migrate, close } = await openPostgres(url, 1)
try {
  await migrate()
  console.log(`Ready: ${new URL(url).hostname}`)
} finally {
  await close()
}
