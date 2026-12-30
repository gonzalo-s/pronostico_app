import type { Query } from '@tanstack/react-query'
import { FRESH_DATA_MINUTES } from '@/lib/cacheWindow'

/**
 * Refresco alineado al reloj: la app vuelve a pedir los datos en vivo una vez por ingesta de la API, 30 s después de
 * que vence la caché del proxy (minutos 8 y 38) más hasta 30 s al azar. Así, tenga la app 1 o 1000 usuarios, todos
 * renuevan la caché dentro de la ventana en que la base de datos ya está despierta por la ingesta (:05/:35) y el
 * chequeo push (:07/:37), y el resto del tiempo reciben la caché sin tocar la base. Refrescar más seguido no trae
 * datos más nuevos: solo cambian con cada ingesta.
 */
export const REFRESH_DELAY_MS = 30_000
export const REFRESH_JITTER_MS = 30_000

/** Opciones de React Query para consultas en vivo: las marca para el refresco alineado (`components/LiveRefresh`). */
export const liveQuery = { meta: { live: true } } as const

export const isLiveQuery = (query: Query): boolean => query.meta?.live === true

/** Instante (ms) del próximo refresco estrictamente posterior a `now`, sin el azar. */
export function nextRefreshAt(now: number): number {
  const hour = Math.floor(now / 3_600_000) * 3_600_000
  const marks = [0, 1].flatMap((h) => FRESH_DATA_MINUTES.map((m) => hour + h * 3_600_000 + m * 60_000 + REFRESH_DELAY_MS))
  return marks.find((t) => t > now) as number
}

/** Milisegundos hasta el próximo refresco, con `jitter` (0 a 1) para repartir los pedidos de los usuarios. */
export function msUntilNextRefresh(now: number, jitter: number = Math.random()): number {
  return nextRefreshAt(now) - now + Math.floor(jitter * REFRESH_JITTER_MS)
}
