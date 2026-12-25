/**
 * A few named values in the room's own SQLite database. Each is one row, because
 * the free plan counts written rows.
 */
export class Store {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS saved (name TEXT PRIMARY KEY, value TEXT NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS used_ticket (once TEXT PRIMARY KEY, until INTEGER NOT NULL)')
  }

  get<T>(name: string): T | null {
    const row = this.sql.exec<{ value: string }>('SELECT value FROM saved WHERE name = ?', name).toArray()[0]
    return row ? (JSON.parse(row.value) as T) : null
  }
  set(name: string, value: unknown): void {
    this.sql.exec('INSERT OR REPLACE INTO saved (name, value) VALUES (?, ?)', name, JSON.stringify(value))
  }
  remove(name: string): void {
    this.sql.exec('DELETE FROM saved WHERE name = ?', name)
  }

  /** Returns false when the ticket was used before. */
  useTicket(once: string, until: number, now: number): boolean {
    this.sql.exec('DELETE FROM used_ticket WHERE until < ?', now)
    return this.sql.exec('INSERT OR IGNORE INTO used_ticket (once, until) VALUES (?, ?)', once, until).rowsWritten > 0
  }
}
