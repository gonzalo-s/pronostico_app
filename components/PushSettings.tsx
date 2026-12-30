'use client'

import { useEffect, useState } from 'react'
import { base64UrlToBytes, isIosBrowserTab, pushSupported } from '@/lib/pushClient'

type Status = 'checking' | 'unsupported' | 'install' | 'off' | 'on' | 'working' | 'denied' | 'error'

const ENDPOINT = '/api/push/subscribe'

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('sin service worker')
  return reg
}

export function PushSettings() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const [status, setStatus] = useState<Status>('checking')

  useEffect(() => {
    if (!publicKey) return
    if (isIosBrowserTab()) return setStatus('install')
    if (!pushSupported()) return setStatus('unsupported')
    let alive = true
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager.getSubscription() ?? null)
      .then((sub) => alive && setStatus(sub ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off'))
      .catch(() => alive && setStatus('off'))
    return () => {
      alive = false
    }
  }, [publicKey])

  if (!publicKey) return null

  async function enable() {
    setStatus('working')
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setStatus('denied')
      const reg = await registration()
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey!) })
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      })
      if (!res.ok) {
        await sub.unsubscribe().catch(() => {})
        return setStatus('error')
      }
      setStatus('on')
    } catch {
      setStatus('error')
    }
  }

  async function disable() {
    setStatus('working')
    try {
      const sub = await (await registration()).pushManager.getSubscription()
      if (sub) {
        await fetch(ENDPOINT, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {})
        await sub.unsubscribe()
      }
      setStatus('off')
    } catch {
      setStatus('error')
    }
  }

  return (
    <section className="card" aria-labelledby="push-title">
      <h2 id="push-title" className="card__title">Alertas de crecida</h2>
      <p>
        Te avisamos cuando la evaluación de crecida de San Fernando, Tigre y Victoria sube a Moderado o más, y cuando vuelve a
        bajar.
      </p>
      <p role="status" className="muted">
        {status === 'checking' && 'Comprobando…'}
        {status === 'install' &&
          'En iPhone, primero instalá la app: en Safari tocá Compartir y elegí «Agregar a pantalla de inicio». Después activá las alertas desde la app instalada.'}
        {status === 'unsupported' && 'Este navegador no admite notificaciones.'}
        {status === 'on' && 'Alertas activadas en este teléfono.'}
        {status === 'denied' &&
          'Bloqueaste las notificaciones para esta app. Habilitalas en los ajustes del navegador o del teléfono y volvé a intentar.'}
        {status === 'error' && 'No se pudieron activar las alertas. Probá de nuevo más tarde.'}
      </p>
      {(status === 'off' || status === 'denied' || status === 'error') && (
        <button className="settings-button" onClick={() => void enable()}>Activar alertas</button>
      )}
      {status === 'on' && (
        <button className="settings-button" onClick={() => void disable()}>Desactivar alertas</button>
      )}
      {status === 'working' && <button className="settings-button" disabled>Un momento…</button>}
      <p className="muted">Es una evaluación orientativa: no reemplaza los avisos del SMN, el SHN ni Defensa Civil.</p>
    </section>
  )
}
