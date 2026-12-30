import { Redis } from '@upstash/redis'
import type { LevelState } from '@/lib/pushAlert'
import { DEFAULT_PREFS, prefsSchema } from '@/lib/pushPrefs'
import type { Entry, PushStore } from './pushCheck'
import { subscriptionSchema } from './pushSubscription'

const SUBS = 'push:subs' // hash: endpoint → { sub, prefs, side } (JSON)
const LEVEL_STATE = 'push:levelState' // último aviso de nivel enviado (JSON)
const LOCK = 'push:lock' // un chequeo a la vez
const LEGACY_LEVEL = 'push:level' // formato anterior: solo el último nivel evaluado
// Tope para no agotar el plan gratuito si alguien registra suscripciones en masa
export const MAX_SUBSCRIPTIONS = 1000

const json = (value: unknown): unknown => {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/** Lee una entrada; acepta el formato anterior (solo la suscripción, con las preferencias por defecto) */
export function parseEntry(value: unknown): Entry | null {
  const raw = json(value)
  const legacy = subscriptionSchema.safeParse(raw)
  if (legacy.success) return { sub: legacy.data, prefs: DEFAULT_PREFS }
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const sub = subscriptionSchema.safeParse(r.sub)
  if (!sub.success) return null
  const prefs = prefsSchema.safeParse(r.prefs)
  const side = r.side === 'above' || r.side === 'below' ? r.side : undefined
  return { sub: sub.data, prefs: prefs.success ? prefs.data : DEFAULT_PREFS, side }
}

/**
 * Suscripciones y último aviso en Upstash Redis. Acepta las variables que crea la integración de
 * Vercel (KV_REST_API_*) o las de Upstash (UPSTASH_REDIS_REST_*); null si no hay ninguna.
 */
export function redisStore(now: () => number = Date.now): PushStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  const redis = new Redis({ url, token })
  const write = (entry: Entry) => redis.hset(SUBS, { [entry.sub.endpoint]: JSON.stringify(entry) })

  return {
    async save({ sub, prefs }) {
      const previous = parseEntry(await redis.hget(SUBS, sub.endpoint))
      if (!previous && (await redis.hlen(SUBS)) >= MAX_SUBSCRIPTIONS) return 'full'
      // El lado del umbral solo sigue valiendo si el umbral no cambió
      const same = previous?.prefs.threshold.enabled && prefs.threshold.enabled && previous.prefs.threshold.meters === prefs.threshold.meters
      await write({ sub, prefs, side: same ? previous.side : undefined })
      return 'added'
    },
    async remove(endpoint) {
      await redis.hdel(SUBS, endpoint)
    },
    async all() {
      const hash = (await redis.hgetall<Record<string, unknown>>(SUBS)) ?? {}
      return Object.values(hash).flatMap((v) => {
        const entry = parseEntry(v)
        return entry ? [entry] : []
      })
    },
    async setSide(endpoint, side) {
      const entry = parseEntry(await redis.hget(SUBS, endpoint))
      if (entry) await write({ ...entry, side })
    },
    async getLevelState() {
      const raw = json(await redis.get(LEVEL_STATE)) as Partial<LevelState> | null
      if (raw && (raw.kind === 'rise' || raw.kind === 'clear') && typeof raw.level === 'number' && typeof raw.at === 'number') {
        return raw as LevelState
      }
      // Migración desde el formato anterior: si ya se había avisado Moderado o más, cuenta como aviso enviado ahora
      const legacy = Number(await redis.get(LEGACY_LEVEL))
      if (!Number.isInteger(legacy) || legacy < 2 || legacy > 4) return null
      const state: LevelState = { kind: 'rise', level: legacy as LevelState['level'], at: now() }
      await redis.set(LEVEL_STATE, JSON.stringify(state))
      await redis.del(LEGACY_LEVEL)
      return state
    },
    async setLevelState(state) {
      await redis.set(LEVEL_STATE, JSON.stringify(state))
    },
    async lock() {
      // Vence solo (2 min) por si un chequeo se corta sin liberar
      return (await redis.set(LOCK, '1', { nx: true, ex: 120 })) === 'OK'
    },
    async unlock() {
      await redis.del(LOCK)
    },
  }
}
