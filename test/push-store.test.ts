import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFS } from '@/lib/pushPrefs'

// Redis en memoria; como el cliente de Upstash, devuelve el JSON ya parseado
const data = new Map<string, unknown>()
const hashes = new Map<string, Map<string, unknown>>()
const back = (v: unknown) => (typeof v === 'string' && /^[[{]/.test(v) ? JSON.parse(v) : v)
const hash = (k: string) => hashes.get(k) ?? hashes.set(k, new Map()).get(k)!
vi.mock('@upstash/redis', () => ({
  Redis: class {
    async get(k: string) { return data.has(k) ? back(data.get(k)) : null }
    async set(k: string, v: unknown, o?: { nx?: boolean }) { if (o?.nx && data.has(k)) return null; data.set(k, v); return 'OK' }
    async del(k: string) { data.delete(k) }
    async hget(k: string, f: string) { return hash(k).has(f) ? back(hash(k).get(f)) : null }
    async hset(k: string, o: Record<string, unknown>) { for (const [f, v] of Object.entries(o)) hash(k).set(f, v) }
    async hlen(k: string) { return hash(k).size }
    async hdel(k: string, f: string) { hash(k).delete(f) }
    async hgetall(k: string) { return hash(k).size ? Object.fromEntries([...hash(k)].map(([f, v]) => [f, back(v)])) : null }
  },
}))

const { redisStore, parseEntry } = await import('@/lib/server/pushStore')

const sub = { endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: 'p', auth: 'a' } }
const withThreshold = (meters: number) => ({ ...DEFAULT_PREFS, threshold: { enabled: true, meters, up: true, down: true } })

beforeEach(() => {
  data.clear()
  hashes.clear()
  vi.stubEnv('KV_REST_API_URL', 'https://redis.test')
  vi.stubEnv('KV_REST_API_TOKEN', 't')
})

describe('redisStore', () => {
  it('sin variables: null', () => {
    vi.stubEnv('KV_REST_API_URL', '')
    expect(redisStore()).toBeNull()
  })

  it('entrada del formato anterior (solo la suscripción): preferencias por defecto', async () => {
    hash('push:subs').set(sub.endpoint, JSON.stringify(sub))
    expect(await redisStore()!.all()).toEqual([{ sub, prefs: DEFAULT_PREFS, side: undefined }])
  })

  it('guarda preferencias; conserva el lado solo si el umbral no cambió', async () => {
    const store = redisStore()!
    await store.save({ sub, prefs: withThreshold(2) })
    await store.setSide(sub.endpoint, 'above')
    await store.save({ sub, prefs: { ...withThreshold(2), levelAlerts: false } })
    expect((await store.all())[0]).toMatchObject({ side: 'above', prefs: { levelAlerts: false } })
    await store.save({ sub, prefs: withThreshold(2.5) })
    expect((await store.all())[0].side).toBeUndefined()
  })

  it('migra el nivel del formato anterior una sola vez', async () => {
    data.set('push:level', 3)
    const store = redisStore(() => 1000)!
    expect(await store.getLevelState()).toEqual({ kind: 'rise', level: 3, at: 1000 })
    expect(data.has('push:level')).toBe(false)
    expect(await redisStore(() => 9999)!.getLevelState()).toEqual({ kind: 'rise', level: 3, at: 1000 })
  })

  it('nivel anterior bajo o ausente: sin estado', async () => {
    expect(await redisStore()!.getLevelState()).toBeNull()
    data.set('push:level', 1)
    expect(await redisStore()!.getLevelState()).toBeNull()
  })
})

describe('candado', () => {
  it('uno a la vez', async () => {
    const store = redisStore()!
    expect(await store.lock()).toBe(true)
    expect(await store.lock()).toBe(false)
    await store.unlock()
    expect(await store.lock()).toBe(true)
  })
})

describe('parseEntry', () => {
  it('descarta basura', () => {
    expect(parseEntry('no json')).toBeNull()
    expect(parseEntry({ sub: { endpoint: 'https://evil.example.com' } })).toBeNull()
  })
})
