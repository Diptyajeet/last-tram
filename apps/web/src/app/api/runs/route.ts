import { isSigned } from '@last-tram/protocol'
import { getDb } from '@/server/db/index'
import { env } from '@/server/env'
import { recordRun, reportSchema } from '@/server/runs'

/** Results from the rooms. Only a room knows the secret, so nobody else can send one. */
export async function POST(request: Request): Promise<Response> {
  const body = await request.text()
  if (body.length > 20_000 || !(await isSigned('result', body, request.headers.get('x-signature') ?? '', env().ROOM_SECRET))) return Response.json({ error: 'not allowed' }, { status: 401 })
  const report = reportSchema.safeParse(JSON.parse(body))
  if (!report.success) return Response.json({ error: 'invalid' }, { status: 400 })
  return Response.json({ result: await recordRun(await getDb(), report.data) })
}
