import type { ZodType } from 'zod'
import { ZONE } from '@/lib/elnino'
import type { FloodInput } from '@/lib/flood'
import { RIVER_STATION_NAME, TIDE_STATION_ID, UPSTREAM_NAMES } from '@/lib/floodSources'
import { historyQuery } from '@/lib/proxyAllowlist'
import { findRiverStation } from '@/lib/rivers'
import {
  forecastResponse, historyResponse, riverCurrentResponse, riverForecastResponse, riverStationsResponse,
  stationsResponse, tideCurrentResponse, tideForecastResponse,
} from '@/lib/schemas'
import { nearestTo } from '@/lib/stations'

/** Pide una ruta de la API (`/v1/<route>`) y la valida; null si no hay datos o falla */
export type UpstreamGet = <T>(route: string, schema: ZodType<T>) => Promise<T | null>

/** Las mismas fuentes que usa la pantalla Crecida, pedidas desde el servidor */
export async function gatherFloodInput(get: UpstreamGet, now: number): Promise<FloodInput> {
  const [tideCurrent, tideForecast, riverStations, smnStations] = await Promise.all([
    get(`tides/stations/${TIDE_STATION_ID}/current`, tideCurrentResponse),
    get(`tides/stations/${TIDE_STATION_ID}/forecast`, tideForecastResponse),
    get('rivers/stations', riverStationsResponse),
    get('stations', stationsResponse),
  ])

  const rivers = riverStations?.data ?? []
  const river = findRiverStation(rivers, RIVER_STATION_NAME)
  const upstreamStations = UPSTREAM_NAMES.flatMap((name) => {
    const s = findRiverStation(rivers, name)
    return s ? [s] : []
  })
  const smn = smnStations ? nearestTo(smnStations.data, ZONE.lat, ZONE.lon) : undefined
  const week = historyQuery(new URLSearchParams({ range: '7d' }), now)

  const [riverCurrent, riverForecast, forecast, history, upstream] = await Promise.all([
    river ? get(`rivers/stations/${river.id}/current`, riverCurrentResponse) : null,
    river?.has_forecast ? get(`rivers/stations/${river.id}/forecast`, riverForecastResponse) : null,
    smn ? get(`stations/${smn.id}/forecast`, forecastResponse) : null,
    smn && week ? get(`stations/${smn.id}/history?${week}`, historyResponse) : null,
    Promise.all(upstreamStations.map((s) => get(`rivers/stations/${s.id}/current`, riverCurrentResponse))),
  ])

  return {
    now,
    tide: { current: tideCurrent?.data ?? null, events: tideForecast?.data.events ?? null },
    river: { current: riverCurrent?.data ?? null, forecast: riverForecast?.data ?? null },
    wind: { history: history?.data ?? null, steps: forecast?.data.steps ?? null },
    upstream: upstreamStations.flatMap((s, i) => {
      const current = upstream[i]?.data
      return current ? [{ name: s.name, current }] : []
    }),
  }
}

const UPSTREAM_TIMEOUT_MS = 10_000

/** Cliente de la API con la clave del servidor; null si falta la configuración */
export function upstreamClient(): UpstreamGet | null {
  const base = process.env.SMN_API_URL
  const apiKey = process.env.SMN_API_KEY
  if (!base || !apiKey) return null
  return async (route, schema) => {
    try {
      const res = await fetch(`${base}/v1/${route}`, {
        headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        cache: 'no-store',
        redirect: 'error',
      })
      if (!res.ok) return null
      const parsed = schema.safeParse(await res.json())
      if (!parsed.success) console.error(`alertas: respuesta inválida de ${route.split('?')[0]}`)
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }
}
