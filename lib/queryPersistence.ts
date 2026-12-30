import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { removeOldestQuery, type PersistQueryClientOptions } from '@tanstack/react-query-persist-client'

export const PERSIST_KEY = 'pronostico:queries'
/** Lo guardado sirve hasta un día; las consultas deben vivir en memoria al menos lo mismo (gcTime) */
export const PERSIST_MAX_AGE_MS = 24 * 3600_000

function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null // modo privado o WebView sin almacenamiento
  }
}

/**
 * Guarda en el teléfono las últimas respuestas buenas: al abrir la app se muestran al instante
 * y se refrescan en segundo plano. `buster` (la versión de la app) descarta lo guardado por otra
 * versión, por si cambió el formato de los datos. Si no entra en el almacenamiento, borra las más viejas.
 */
export function persistOptions(
  buster: string,
  storage: Storage | null = browserStorage(),
): Omit<PersistQueryClientOptions, 'queryClient'> {
  return {
    persister: createAsyncStoragePersister({ storage, key: PERSIST_KEY, throttleTime: 1000, retry: removeOldestQuery }),
    maxAge: PERSIST_MAX_AGE_MS,
    buster,
  }
}
