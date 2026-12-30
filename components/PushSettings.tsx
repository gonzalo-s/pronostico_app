'use client'

import { useEffect, useState } from 'react'
import { useRiverCurrent, useRiverStation } from '@/features/river/hooks'
import { formatHeight } from '@/lib/format'
import { base64UrlToBytes, isIosBrowserTab, pushSupported } from '@/lib/pushClient'
import { DEFAULT_PREFS, prefsSchema, type Prefs } from '@/lib/pushPrefs'

type Status = 'checking' | 'unsupported' | 'install' | 'off' | 'on' | 'working' | 'denied' | 'error'

const ENDPOINT = '/api/push/subscribe'
const PREFS_KEY = 'pronostico:pushPrefs'

function loadPrefs(): Prefs {
  try {
    const parsed = prefsSchema.safeParse(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null'))
    return parsed.success ? parsed.data : DEFAULT_PREFS
  } catch {
    return DEFAULT_PREFS
  }
}

function storePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // sin almacenamiento: el servidor igual tiene las preferencias
  }
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('sin service worker')
  return reg
}

async function sendPrefs(sub: PushSubscription, prefs: Prefs): Promise<boolean> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), prefs }),
  })
  return res.ok
}

/** Lectura actual y niveles oficiales del río, como referencia para elegir el umbral */
function RiverReference() {
  const { station } = useRiverStation()
  const current = useRiverCurrent(station?.id ?? null).data?.data
  if (!current) return null
  const parts = [`Ahora ${formatHeight(current.height_m)}`]
  if (current.levels?.alert_m != null) parts.push(`Alerta ${formatHeight(current.levels.alert_m)}`)
  if (current.levels?.evacuation_m != null) parts.push(`Evacuación ${formatHeight(current.levels.evacuation_m)}`)
  return <p className="muted">{parts.join(' · ')}</p>
}

export function PushSettings() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const [status, setStatus] = useState<Status>('checking')
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS)
  const [saved, setSaved] = useState<string>('')

  useEffect(() => {
    if (!publicKey) return
    setPrefs(loadPrefs())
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

  const t = prefs.threshold
  const thresholdInvalid = t.enabled && (!t.up && !t.down)
  const setThreshold = (patch: Partial<Prefs['threshold']>) => {
    setSaved('')
    setPrefs((p) => ({ ...p, threshold: { ...p.threshold, ...patch } }))
  }

  async function enable() {
    setStatus('working')
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setStatus('denied')
      const reg = await registration()
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey!) })
      if (!(await sendPrefs(sub, prefs))) {
        await sub.unsubscribe().catch(() => {})
        return setStatus('error')
      }
      storePrefs(prefs)
      setStatus('on')
    } catch {
      setStatus('error')
    }
  }

  async function save() {
    setSaved('')
    try {
      const sub = await (await registration()).pushManager.getSubscription()
      if (!sub) return setStatus('off')
      if (!(await sendPrefs(sub, prefs))) return setSaved('No se pudieron guardar. Probá de nuevo.')
      storePrefs(prefs)
      setSaved('Preferencias guardadas.')
    } catch {
      setSaved('No se pudieron guardar. Probá de nuevo.')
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
      <p>Avisos en este teléfono sobre San Fernando, Tigre y Victoria.</p>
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

      {status === 'on' && (
        <fieldset className="push-prefs">
          <legend className="sr-only">Qué avisar</legend>
          <label className="push-prefs__option">
            <input
              type="checkbox"
              checked={prefs.levelAlerts}
              onChange={(e) => {
                setSaved('')
                setPrefs((p) => ({ ...p, levelAlerts: e.target.checked }))
              }}
            />
            <span>
              Evaluación de crecida (incluye pronóstico)
              <span className="muted push-prefs__hint">Cuando sube a Moderado o más, y cuando vuelve a bajar.</span>
            </span>
          </label>
          <label className="push-prefs__option">
            <input type="checkbox" checked={t.enabled} onChange={(e) => setThreshold({ enabled: e.target.checked })} />
            <span>
              Mi umbral del río (San Fernando, INA)
              <span className="muted push-prefs__hint">Solo con alturas medidas, no con el pronóstico.</span>
            </span>
          </label>
          {t.enabled && (
            <div className="push-prefs__threshold">
              <RiverReference />
              <label className="push-prefs__height">
                Altura del umbral (m)
                <input
                  type="number"
                  inputMode="decimal"
                  className="search"
                  min={0}
                  max={15}
                  step={0.05}
                  value={Number.isFinite(t.meters) ? t.meters : ''}
                  onChange={(e) => setThreshold({ meters: e.target.valueAsNumber })}
                />
              </label>
              <label className="push-prefs__option">
                <input type="checkbox" checked={t.up} onChange={(e) => setThreshold({ up: e.target.checked })} />
                <span>Avisar cuando sube</span>
              </label>
              <label className="push-prefs__option">
                <input type="checkbox" checked={t.down} onChange={(e) => setThreshold({ down: e.target.checked })} />
                <span>Avisar cuando baja</span>
              </label>
              <p className="muted">Para avisar que bajó, tiene que quedar 10 cm por debajo del umbral.</p>
              {thresholdInvalid && <p className="muted">Elegí cuándo avisar: cuando sube, cuando baja o ambos.</p>}
            </div>
          )}
          <button
            className="settings-button"
            onClick={() => void save()}
            disabled={thresholdInvalid || (t.enabled && !(t.meters >= 0 && t.meters <= 15))}
          >
            Guardar preferencias
          </button>
          <p role="status" className="muted">{saved}</p>
        </fieldset>
      )}

      <div className="share-actions">
        {(status === 'off' || status === 'denied' || status === 'error') && (
          <button className="settings-button" onClick={() => void enable()}>Activar alertas</button>
        )}
        {status === 'on' && (
          <button className="settings-button" onClick={() => void disable()}>Desactivar alertas</button>
        )}
        {status === 'working' && <button className="settings-button" disabled>Un momento…</button>}
      </div>
      <p className="muted">Es una evaluación orientativa: no reemplaza los avisos del SMN, el SHN ni Defensa Civil.</p>
    </section>
  )
}
