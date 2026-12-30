'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { isLiveQuery, msUntilNextRefresh } from '@/lib/liveRefresh'

/**
 * Vuelve a pedir las consultas en vivo una vez por ingesta (ver lib/liveRefresh.ts). Con la pantalla oculta no pide
 * nada; si se perdió un refresco mientras estaba oculta, lo hace al volver a primer plano. Invalidar (y no solo
 * refrescar) marca también las consultas de las otras pantallas, que se piden al abrirlas.
 */
export function LiveRefresh() {
  const client = useQueryClient()

  useEffect(() => {
    let timer: number | undefined
    let missed = false
    const refresh = () => void client.invalidateQueries({ predicate: isLiveQuery })
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') refresh()
        else missed = true
        schedule()
      }, msUntilNextRefresh(Date.now()))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && missed) {
        missed = false
        refresh()
      }
    }
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [client])

  return null
}
