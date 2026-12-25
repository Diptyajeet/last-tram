import type { CallName, InputOf, OutputOf } from '@/server/api'

export class ApiError extends Error {
  constructor(readonly code: string) { super(code) }
}

/** Asks the website something. Only the types come from the server's code, and none of the code itself. */
export async function ask<N extends CallName>(name: N, input: InputOf<N>): Promise<OutputOf<N>> {
  let response: Response
  try {
    response = await fetch(`/api/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  } catch { throw new ApiError('offline') }
  const body = (await response.json().catch(() => ({ error: 'broken' }))) as { error?: string } | null
  if (!response.ok) throw new ApiError(body?.error ?? 'broken')
  return body as OutputOf<N>
}
