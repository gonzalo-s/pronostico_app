/** Datos que cambian durante el día: se vuelven a pedir solos mientras la pantalla está visible */
export const LIVE_REFRESH_MS = 5 * 60_000

/** Opciones de React Query para consultas en vivo (con la app en segundo plano no consume datos) */
export const liveQuery = { refetchInterval: LIVE_REFRESH_MS, refetchIntervalInBackground: false } as const
