import { Redis } from '@upstash/redis'
import type { Level } from '@/lib/flood'
import type { PushStore } from './pushCheck'
import { subscriptionSchema, type Subscription } from './pushSubscription'

const SUBS = 'push:subs' // hash: endpoint → suscripción (JSON)
const LEVEL = 'push:level' // último nivel de crecida evaluado
// Tope para no agotar el plan gratuito si alguien registra suscripciones en masa
export const MAX_SUBSCRIPTIONS = 1000

function parse(value: unknown): Subscription | null {
  try {
    const parsed = subscriptionSchema.safeParse(typeof value === 'string' ? JSON.parse(value) : value)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/**
 * Suscripciones y último nivel en Upstash Redis. Acepta las variables que crea la integración de
 * Vercel (KV_REST_API_*) o las de Upstash (UPSTASH_REDIS_REST_*); null si no hay ninguna.
 */
export function redisStore(): PushStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  const redis = new Redis({ url, token })
  return {
    async add(sub) {
      const known = (await redis.hexists(SUBS, sub.endpoint)) === 1
      if (!known && (await redis.hlen(SUBS)) >= MAX_SUBSCRIPTIONS) return 'full'
      await redis.hset(SUBS, { [sub.endpoint]: JSON.stringify(sub) })
      return 'added'
    },
    async remove(endpoint) {
      await redis.hdel(SUBS, endpoint)
    },
    async all() {
      const hash = (await redis.hgetall<Record<string, unknown>>(SUBS)) ?? {}
      return Object.values(hash).flatMap((v) => {
        const sub = parse(v)
        return sub ? [sub] : []
      })
    },
    async getLevel() {
      const v = Number(await redis.get(LEVEL))
      return (Number.isInteger(v) && v >= 0 && v <= 4 ? v : 0) as Level
    },
    async setLevel(level) {
      await redis.set(LEVEL, level)
    },
  }
}
