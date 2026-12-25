import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { env } from '../env'
import * as schema from './schema'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>
export * as t from './schema'

/** The top folder of the project, found from wherever the app was started. */
export function root(): string {
  let at = process.cwd()
  while (!existsSync(resolve(at, 'pnpm-workspace.yaml')) && dirname(at) !== at) at = dirname(at)
  return at
}
const migrations = () => ({ migrationsFolder: resolve(root(), 'apps/web/drizzle') })

export interface Opened { db: Db; close: () => Promise<void>; migrate: () => Promise<void> }

/** Postgres on a server. */
export async function openPostgres(url: string, max = 5): Promise<Opened> {
  const [{ Pool }, { drizzle }, { migrate }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres'), import('drizzle-orm/node-postgres/migrator')])
  const pool = new Pool({ connectionString: url, max })
  // A cut connection is replaced at the next query. Without a listener Node would end the whole process.
  pool.on('error', (error) => console.warn(`A quiet database connection was cut: ${error.message}`))
  const db = drizzle(pool, { schema })
  return { db: db as unknown as Db, close: () => pool.end(), migrate: () => migrate(db, migrations()) }
}

/** Postgres inside this process, for local work and tests. Without a folder it lives in memory. */
export async function openLocal(folder?: string): Promise<Opened> {
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([import('@electric-sql/pglite'), import('drizzle-orm/pglite'), import('drizzle-orm/pglite/migrator')])
  if (folder) await mkdir(dirname(folder), { recursive: true })
  const client = await PGlite.create(folder ? { dataDir: folder } : {})
  const db = drizzle(client, { schema })
  return { db: db as unknown as Db, close: () => client.close(), migrate: () => migrate(db, migrations()) }
}

const holder = globalThis as unknown as { lastTramDb?: Promise<Db> }

/** One database for the whole process, also while modules reload in development. */
export function getDb(): Promise<Db> {
  return (holder.lastTramDb ??= (async () => {
    const { DATABASE_URL, LOCAL_DB } = env()
    if (DATABASE_URL) return (await openPostgres(DATABASE_URL)).db
    const local = await openLocal(LOCAL_DB === 'memory' ? undefined : resolve(root(), LOCAL_DB))
    await local.migrate()
    return local.db
  })().catch((error: unknown) => {
    holder.lastTramDb = undefined
    throw error
  }))
}
