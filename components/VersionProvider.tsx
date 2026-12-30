'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { version } from '@/package.json'
import { Banner } from '@/components/ui/Banner'

type Status = 'checking' | 'current' | 'available' | 'error'
const VersionContext = createContext<{ status: Status; check: () => Promise<void> } | null>(null)

export function VersionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('checking')
  const check = useCallback(async () => {
    try {
      const response = await fetch('/api/version', { cache: 'no-store' })
      if (!response.ok) throw new Error('version request failed')
      const data: unknown = await response.json()
      if (!data || typeof data !== 'object' || !('build' in data) || typeof data.build !== 'string' || !data.build) throw new Error('invalid version')
      setStatus(data.build === process.env.NEXT_PUBLIC_BUILD_ID ? 'current' : 'available')
    } catch {
      setStatus((previous) => previous === 'available' ? previous : 'error')
    }
  }, [])

  useEffect(() => {
    void check()
    // Cada 30 min: solo sirve para avisar de una versión nueva y cada chequeo es una función de Vercel por usuario.
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void check() }, 30 * 60_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void check() }
    const onOnline = () => { void check() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [check])

  return (
    <VersionContext.Provider value={{ status, check }}>
      {status === 'available' && (
        <div className="update-banner">
          <Banner tone="warn" retryLabel="Actualizar" onRetry={() => window.location.reload()}>Hay una nueva versión de la app. Recargá para actualizarla.</Banner>
        </div>
      )}
      {children}
    </VersionContext.Provider>
  )
}

export function VersionSettings() {
  const context = useContext(VersionContext)
  if (!context) return null
  const { status, check } = context
  return (
    <section className="card" aria-labelledby="version-title">
      <h2 id="version-title" className="card__title">Versión de la app</h2>
      <p>Versión {version}</p>
      <p role="status" className="muted">
        {status === 'checking' && 'Buscando actualizaciones…'}
        {status === 'current' && 'La app está actualizada.'}
        {status === 'available' && 'Hay una nueva versión disponible.'}
        {status === 'error' && 'No se pudo comprobar si hay actualizaciones. Revisá tu conexión e intentá de nuevo.'}
      </p>
      {status === 'available'
        ? <button className="settings-button" onClick={() => window.location.reload()}>Actualizar ahora</button>
        : <button className="settings-button" onClick={() => void check()}>Buscar actualizaciones</button>}
    </section>
  )
}
