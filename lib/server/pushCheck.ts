import { evaluateFlood, type FloodInput, type Level } from '@/lib/flood'
import { alertMessage, decideAlert, type AlertKind } from '@/lib/pushAlert'
import type { Subscription } from './pushSubscription'

export interface PushStore {
  /** 'full' si se llegó al tope de suscripciones */
  add(sub: Subscription): Promise<'added' | 'full'>
  remove(endpoint: string): Promise<void>
  all(): Promise<Subscription[]>
  /** Último nivel evaluado (0 si nunca se evaluó) */
  getLevel(): Promise<Level>
  setLevel(level: Level): Promise<void>
}

export type Send = (sub: Subscription, payload: string) => Promise<void>

export interface CheckResult {
  previous: Level
  level: Level | null
  alert: AlertKind | null
  sent: number
  removed: number
  failed: number
}

// 404/410: el navegador dio de baja la suscripción (app desinstalada, permiso revocado)
const isGone = (err: unknown) => {
  const status = (err as { statusCode?: number } | null)?.statusCode
  return status === 404 || status === 410
}

/** Evalúa la crecida, avisa si corresponde y guarda el nivel para la próxima corrida */
export async function runCheck(deps: { store: PushStore; gather: () => Promise<FloodInput>; send: Send }): Promise<CheckResult> {
  const { store, gather, send } = deps
  const result = evaluateFlood(await gather())
  const previous = await store.getLevel()
  const alert = decideAlert(previous, result.level)
  let sent = 0
  let removed = 0
  let failed = 0

  if (alert) {
    const payload = JSON.stringify(alertMessage(alert, result))
    const subs = await store.all()
    const outcomes = await Promise.allSettled(subs.map((sub) => send(sub, payload)))
    for (const [i, outcome] of outcomes.entries()) {
      if (outcome.status === 'fulfilled') sent++
      else if (isGone(outcome.reason)) {
        await store.remove(subs[i].endpoint)
        removed++
      } else failed++
    }
  }
  if (result.level !== null) await store.setLevel(result.level)
  return { previous, level: result.level, alert, sent, removed, failed }
}
