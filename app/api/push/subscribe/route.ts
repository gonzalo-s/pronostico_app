import { isPushEndpoint, subscriptionSchema } from '@/lib/server/pushSubscription'
import { redisStore } from '@/lib/server/pushStore'

const MAX_BODY = 4096
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
const error = (status: number, code: string, message: string) => reply(status, { error: { code, message } })

async function readJson(req: Request): Promise<unknown> {
  const text = await req.text()
  if (text.length > MAX_BODY) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Registra el teléfono para recibir alertas de crecida */
export async function POST(req: Request): Promise<Response> {
  const store = redisStore()
  if (!store || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return error(503, 'not_configured', 'Alertas no disponibles')
  const parsed = subscriptionSchema.safeParse(await readJson(req))
  if (!parsed.success) return error(400, 'bad_request', 'Suscripción inválida')
  try {
    if ((await store.add(parsed.data)) === 'full') return error(503, 'full', 'Cupo de alertas completo')
  } catch {
    console.error('alertas: no se pudo guardar la suscripción')
    return error(502, 'store_error', 'No se pudo guardar la suscripción')
  }
  return reply(201, { ok: true })
}

/** Da de baja el teléfono */
export async function DELETE(req: Request): Promise<Response> {
  const store = redisStore()
  if (!store) return error(503, 'not_configured', 'Alertas no disponibles')
  const body = await readJson(req)
  const endpoint = body && typeof body === 'object' && 'endpoint' in body ? body.endpoint : null
  if (typeof endpoint !== 'string' || !isPushEndpoint(endpoint)) return error(400, 'bad_request', 'Suscripción inválida')
  try {
    await store.remove(endpoint)
  } catch {
    return error(502, 'store_error', 'No se pudo dar de baja')
  }
  return new Response(null, { status: 204 })
}
