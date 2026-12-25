/** Runs once when the server starts. Wrong settings stop it here, and not in the middle of a game. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./server/env')).env()
}
