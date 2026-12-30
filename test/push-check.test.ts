import { describe, expect, it, vi } from 'vitest'
import type { FloodInput } from '@/lib/flood'
import type { LevelState, Side } from '@/lib/pushAlert'
import { DEFAULT_PREFS, type Prefs } from '@/lib/pushPrefs'
import { runCheck, type Entry, type PushStore } from '@/lib/server/pushCheck'

const NOW = Date.parse('2026-12-30T12:00:00Z')
const iso = (h: number) => new Date(NOW + h * 3600_000).toISOString()

function memoryStore(entries: Entry[], levelState: LevelState | null = null) {
  const s = {
    entries: entries.map((e) => ({ ...e })),
    levelState,
    save: vi.fn(async () => 'added' as const),
    remove: vi.fn(async (endpoint: string) => void (s.entries = s.entries.filter((e) => e.sub.endpoint !== endpoint))),
    all: vi.fn(async () => s.entries.map((e) => ({ ...e }))),
    setSide: vi.fn(async (endpoint: string, side: Side) => {
      const e = s.entries.find((x) => x.sub.endpoint === endpoint)
      if (e) e.side = side
    }),
    getLevelState: vi.fn(async () => s.levelState),
    setLevelState: vi.fn(async (st: LevelState) => void (s.levelState = st)),
    locked: false,
    lock: vi.fn(async () => (s.locked ? false : (s.locked = true))),
    unlock: vi.fn(async () => void (s.locked = false)),
  }
  return s satisfies PushStore
}

const entry = (name: string, prefs: Partial<Prefs> = {}, side?: Side): Entry => ({
  sub: { endpoint: `https://fcm.googleapis.com/${name}`, keys: { p256dh: 'p', auth: 'a' } },
  prefs: { ...DEFAULT_PREFS, ...prefs },
  side,
})
const threshold = (meters: number, up = true, down = true) => ({ threshold: { enabled: true, meters, up, down } })

const riverNow = (height_m: number, hoursAgo = 1) => ({
  id: 5, name: 'San Fernando', river: 'Luján', at: iso(-hoursAgo), height_m, updated_at: iso(-hoursAgo), change_24h_m: 0,
  thresholds: null, level_band: 'normal' as const, levels: { alert_m: 3, evacuation_m: 3.5, low_water_m: null }, official_level: 'normal' as const,
})
const input = (over: Partial<FloodInput> = {}): FloodInput => ({
  now: NOW,
  tide: { current: null, events: null },
  river: { current: riverNow(1.6), forecast: null },
  wind: { history: null, steps: null },
  upstream: [],
  ...over,
})
// Marea 3 m ahora → nivel 3
const highTide = (): Partial<FloodInput> => ({
  tide: { current: { id: 2, name: 'SF', at: iso(-0.5), height_m: 3, updated_at: iso(-0.5), trend: 'steady', change_m_per_hour: 0 }, events: [] },
})

const okSend = () => vi.fn(async (_sub: unknown, _payload: string) => {})
const sentTo = (send: ReturnType<typeof vi.fn>) =>
  send.mock.calls.map(([sub, payload]) => `${(sub as { endpoint: string }).endpoint.split('/').pop()}:${JSON.parse(payload as string).tag}`)

describe('runCheck', () => {
  it('nivel Moderado+: avisa solo a quienes tienen activada la evaluación', async () => {
    const store = memoryStore([entry('a'), entry('b', { levelAlerts: false })])
    const send = okSend()
    const r = await runCheck({ store, gather: async () => input(highTide()), send, now: NOW })
    expect(r).toMatchObject({ level: 3, alert: 'rise', sent: 1 })
    expect(sentTo(send)).toEqual(['a:crecida'])
    expect(store.levelState).toEqual({ kind: 'rise', level: 3, at: NOW })
  })

  it('mismo nivel ya avisado: no envía ni reescribe el estado', async () => {
    const store = memoryStore([entry('a')], { kind: 'rise', level: 3, at: NOW - 3600_000 })
    const send = okSend()
    expect(await runCheck({ store, gather: async () => input(highTide()), send, now: NOW })).toMatchObject({ alert: null })
    expect(send).not.toHaveBeenCalled()
    expect(store.setLevelState).not.toHaveBeenCalled()
  })

  it('umbral propio: avisa al cruzar hacia arriba y guarda el lado', async () => {
    const store = memoryStore([entry('a', threshold(1.5), 'below'), entry('b', threshold(2), 'below')])
    const send = okSend()
    await runCheck({ store, gather: async () => input(), send, now: NOW })
    expect(sentTo(send)).toEqual(['a:umbral'])
    expect(JSON.parse(send.mock.calls[0][1]).title).toBe('Río sobre tu umbral: 1,60 m')
    expect(store.entries.map((e) => e.side)).toEqual(['above', 'below'])
  })

  it('umbral propio: bajada solo si la pidió; el lado se actualiza igual', async () => {
    const store = memoryStore([entry('a', threshold(2, true, true), 'above'), entry('b', threshold(2, true, false), 'above')])
    const send = okSend()
    await runCheck({ store, gather: async () => input(), send, now: NOW })
    expect(sentTo(send)).toEqual(['a:umbral'])
    expect(store.entries.map((e) => e.side)).toEqual(['below', 'below'])
  })

  it('lectura del río vieja: no evalúa el umbral', async () => {
    const store = memoryStore([entry('a', threshold(1), 'below')])
    const send = okSend()
    await runCheck({ store, gather: async () => input({ river: { current: riverNow(1.6, 10), forecast: null } }), send, now: NOW })
    expect(send).not.toHaveBeenCalled()
    expect(store.setSide).not.toHaveBeenCalled()
  })

  it('suscripción vencida (410): la borra una sola vez aunque tuviera dos avisos', async () => {
    const store = memoryStore([entry('a', threshold(1), 'below'), entry('b')])
    const send = vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/a')) throw Object.assign(new Error('gone'), { statusCode: 410 })
    })
    const r = await runCheck({ store, gather: async () => input(highTide()), send, now: NOW })
    expect(r).toMatchObject({ sent: 1, removed: 1, failed: 0 })
    expect(store.remove).toHaveBeenCalledTimes(1)
    expect(store.entries.map((e) => e.sub.endpoint.split('/').pop())).toEqual(['b'])
  })

  it('otro error: cuenta la falla y no borra', async () => {
    const store = memoryStore([entry('a')])
    const send = vi.fn(async () => Promise.reject(Object.assign(new Error('x'), { statusCode: 500 })))
    expect(await runCheck({ store, gather: async () => input(highTide()), send, now: NOW })).toMatchObject({ sent: 0, failed: 1, removed: 0 })
    expect(store.entries).toHaveLength(1)
  })

  it('otro chequeo en curso: no hace nada', async () => {
    const store = memoryStore([entry('a')])
    store.locked = true
    const gather = vi.fn(async () => input(highTide()))
    expect(await runCheck({ store, gather, send: okSend(), now: NOW })).toEqual({ skipped: true })
    expect(gather).not.toHaveBeenCalled()
  })

  it('libera el candado al terminar, aunque falle', async () => {
    const store = memoryStore([entry('a')])
    await runCheck({ store, gather: async () => input(), send: okSend(), now: NOW })
    expect(store.locked).toBe(false)
    await expect(runCheck({ store, gather: async () => Promise.reject(new Error('x')), send: okSend(), now: NOW })).rejects.toThrow('x')
    expect(store.locked).toBe(false)
  })
})
