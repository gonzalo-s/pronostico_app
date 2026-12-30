import { secondsUntilFreshData } from '@/lib/cacheWindow'
import { HISTORY_ROUTE, historyQuery, isAllowedPath, nearestQuery } from '@/lib/proxyAllowlist'

const UPSTREAM_TIMEOUT_MS = 10_000
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }
// La caché vence justo después de cada ingesta de la API (ver lib/cacheWindow.ts): entre ingestas los datos no
// cambian, y así los pedidos de la app no despiertan la base de datos. Sin stale-while-revalidate: la app refresca
// una vez por ingesta (lib/liveRefresh.ts) y ese pedido tiene que traer el dato nuevo, no el anterior.
// Los 404 ("sin datos", p. ej. el pronóstico de marea) también se cachean: si no, cada refresco llega a la base.
const cacheControl = (now: number) => `public, s-maxage=${secondsUntilFreshData(now)}`

function errorResponse(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ error: { code, message } }), { status, headers: JSON_HEADERS })
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params
  const route = path.join('/')
  if (!isAllowedPath(route)) return errorResponse(404, 'not_found', 'Ruta no encontrada')

  let query = ''
  if (route === 'stations/nearest') {
    const q = nearestQuery(new URL(req.url).searchParams)
    if (q === null) return errorResponse(400, 'bad_request', 'Coordenadas inválidas')
    query = `?${q}`
  } else if (HISTORY_ROUTE.test(route)) {
    const q = historyQuery(new URL(req.url).searchParams, Date.now())
    if (q === null) return errorResponse(400, 'bad_request', 'Período inválido')
    query = `?${q}`
  }

  const base = process.env.SMN_API_URL
  const apiKey = process.env.SMN_API_KEY
  if (!base || !apiKey) {
    console.error('proxy: faltan SMN_API_URL o SMN_API_KEY')
    return errorResponse(500, 'config_error', 'Servicio mal configurado')
  }

  try {
    const upstream = await fetch(`${base}/v1/${route}${query}`, {
      headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: 'no-store',
      redirect: 'error',
    })
    if (upstream.status === 200) {
      return new Response(await upstream.text(), {
        status: 200,
        headers: { ...JSON_HEADERS, 'cache-control': cacheControl(Date.now()) },
      })
    }
    if (upstream.status === 404) {
      return new Response(await upstream.text(), {
        status: 404,
        headers: { ...JSON_HEADERS, 'cache-control': cacheControl(Date.now()) },
      })
    }
    console.error(`proxy: upstream respondió ${upstream.status} para ${route}`)
  } catch {
    console.error(`proxy: fallo de red para ${route}`)
  }
  return errorResponse(502, 'upstream_error', 'No se pudo obtener datos del servicio')
}
