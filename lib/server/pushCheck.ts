import { FLOOD, evaluateFlood, type FloodInput, type Level } from '@/lib/flood'
import {
  crossThreshold, decideLevel, levelMessage, thresholdMessage, type AlertKind, type AlertMessage, type LevelState, type Side,
} from '@/lib/pushAlert'
import type { Prefs } from '@/lib/pushPrefs'
import type { Subscription } from './pushSubscription'

/** Un teléfono suscripto, sus preferencias y de qué lado de su umbral quedó la última lectura */
export interface Entry {
  sub: Subscription
  prefs: Prefs
  side?: Side
}

export interface PushStore {
  /** Alta o actualización; 'full' si se llegó al tope de suscripciones */
  save(entry: { sub: Subscription; prefs: Prefs }): Promise<'added' | 'full'>
  remove(endpoint: string): Promise<void>
  all(): Promise<Entry[]>
  setSide(endpoint: string, side: Side): Promise<void>
  /** Último aviso de nivel enviado (null si nunca hubo) */
  getLevelState(): Promise<LevelState | null>
  setLevelState(state: LevelState): Promise<void>
  /** Candado corto: dos programadores (GitHub y Vercel) no deben chequear a la vez y duplicar avisos */
  lock(): Promise<boolean>
  unlock(): Promise<void>
}

export type Send = (sub: Subscription, payload: string) => Promise<void>

export interface CheckResult {
  previous: Level | null
  level: Level | null
  alert: AlertKind | null
  /** Avisos de umbral propio enviados en esta corrida */
  threshold: number
  sent: number
  removed: number
  failed: number
}

// 404/410: el navegador dio de baja la suscripción (app desinstalada, permiso revocado)
const isGone = (err: unknown) => {
  const status = (err as { statusCode?: number } | null)?.statusCode
  return status === 404 || status === 410
}

/** Lectura actual del río en San Fernando, solo si es reciente */
function freshRiver(input: FloodInput, now: number) {
  const current = input.river.current
  if (!current) return null
  const age = now - Date.parse(current.updated_at)
  return Number.isFinite(age) && age <= FLOOD.staleHours * 3600_000 ? current : null
}

type CheckDeps = { store: PushStore; gather: () => Promise<FloodInput>; send: Send; now?: number }

/** Evalúa la crecida y el umbral propio de cada teléfono, avisa lo que corresponda y guarda el estado */
export async function runCheck(deps: CheckDeps): Promise<CheckResult | { skipped: true }> {
  if (!(await deps.store.lock())) return { skipped: true }
  try {
    return await check(deps)
  } finally {
    await deps.store.unlock()
  }
}

async function check(deps: CheckDeps): Promise<CheckResult> {
  const { store, gather, send, now = Date.now() } = deps
  const input = await gather()
  const result = evaluateFlood(input)
  const before = await store.getLevelState()
  const { alert, state } = decideLevel(before, result.level, now)
  const levelMsg = alert ? levelMessage(alert, result) : null
  const river = freshRiver(input, now)

  const jobs: { sub: Subscription; message: AlertMessage }[] = []
  let threshold = 0
  for (const entry of await store.all()) {
    if (levelMsg && entry.prefs.levelAlerts) jobs.push({ sub: entry.sub, message: levelMsg })
    const t = entry.prefs.threshold
    if (!t.enabled || !river) continue
    const { side, crossed } = crossThreshold(entry.side, river.height_m, t.meters)
    if (side !== entry.side) await store.setSide(entry.sub.endpoint, side)
    if ((crossed === 'up' && t.up) || (crossed === 'down' && t.down)) {
      jobs.push({ sub: entry.sub, message: thresholdMessage(crossed, river, t.meters) })
      threshold++
    }
  }

  const outcomes = await Promise.allSettled(jobs.map((j) => send(j.sub, JSON.stringify(j.message))))
  let sent = 0
  let failed = 0
  const gone = new Set<string>()
  outcomes.forEach((o, i) => {
    if (o.status === 'fulfilled') sent++
    else if (isGone(o.reason)) gone.add(jobs[i].sub.endpoint)
    else failed++
  })
  for (const endpoint of gone) await store.remove(endpoint)

  if (state && state !== before) await store.setLevelState(state)
  return { previous: before?.level ?? null, level: result.level, alert, threshold, sent, removed: gone.size, failed }
}
