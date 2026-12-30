import { timingSafeEqual } from 'node:crypto'
import { gatherFloodInput, upstreamClient } from '@/lib/server/floodCheck'
import { runCheck } from '@/lib/server/pushCheck'
import { redisStore } from '@/lib/server/pushStore'
import { webPushSender } from '@/lib/server/webPush'

// Lo llama el workflow programado (.github/workflows/flood-alerts.yml) con `Authorization: Bearer <CRON_SECRET>`
export const maxDuration = 60

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })

function authorized(header: string | null, secret: string): boolean {
  const given = Buffer.from(header ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  if (!secret) return reply(503, { error: { code: 'not_configured', message: 'Falta CRON_SECRET' } })
  if (!authorized(req.headers.get('authorization'), secret)) return reply(401, { error: { code: 'unauthorized', message: 'No autorizado' } })

  const store = redisStore()
  const send = webPushSender()
  const get = upstreamClient()
  if (!store || !send || !get) return reply(503, { error: { code: 'not_configured', message: 'Alertas sin configurar' } })

  try {
    const result = await runCheck({ store, send, gather: () => gatherFloodInput(get, Date.now()) })
    if ('skipped' in result) {
      console.log('alertas: otro chequeo en curso, se omite')
      return reply(200, result)
    }
    console.log(`alertas: nivel ${result.previous} → ${result.level}, aviso ${result.alert ?? 'no'}, umbral ${result.threshold}, enviados ${result.sent}`)
    return reply(200, result)
  } catch (err) {
    console.error('alertas: falló el chequeo', err instanceof Error ? err.message : err)
    return reply(500, { error: { code: 'check_failed', message: 'Falló el chequeo' } })
  }
}
