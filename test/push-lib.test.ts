import { describe, expect, it, vi } from 'vitest'
import type { FloodResult } from '@/lib/flood'
import { alertMessage, decideAlert } from '@/lib/pushAlert'
import { isPushEndpoint, subscriptionSchema } from '@/lib/server/pushSubscription'
import { runCheck, type PushStore } from '@/lib/server/pushCheck'
import { gatherFloodInput } from '@/lib/server/floodCheck'

describe('decideAlert (avisa desde Moderado)', () => {
  it.each([
    [0, 2, 'rise'],
    [1, 3, 'rise'],
    [2, 3, 'rise'],
    [3, 4, 'rise'],
    [0, 1, null], // Atención no avisa
    [2, 2, null], // mismo nivel: no repite
    [4, 3, null], // baja pero sigue en Moderado o más
    [3, 1, 'clear'],
    [2, 0, 'clear'],
    [1, 0, null],
    [3, null, null], // sin datos: no avisa
  ] as const)('%s → %s: %s', (prev, next, kind) => {
    expect(decideAlert(prev, next)).toBe(kind)
  })
})

const result = (level: FloodResult['level'], reasons: string[] = []): FloodResult => ({ level, reasons, signals: [], partial: false })

describe('alertMessage', () => {
  it('sube: nivel y señales, abre Crecida', () => {
    const m = alertMessage('rise', result(3, ['Río en San Fernando (INA)', 'Sudestada (viento del SE)']))
    expect(m.title).toBe('Posible crecida: Moderado a intenso')
    expect(m.body).toContain('Río en San Fernando (INA), Sudestada (viento del SE)')
    expect(m.body).toContain('no es una alerta oficial')
    expect(m.url).toBe('/crecida')
  })
  it('baja: nivel nuevo', () => {
    expect(alertMessage('clear', result(1)).title).toBe('Crecida: bajó a Atención')
  })
})

describe('suscripciones', () => {
  const keys = { p256dh: 'BPk', auth: 'aa' }
  it.each([
    ['https://fcm.googleapis.com/fcm/send/abc', true],
    ['https://updates.push.services.mozilla.com/wpush/v2/abc', true],
    ['https://web.push.apple.com/abc', true],
    ['https://wns2-par02p.notify.windows.com/w/?token=x', true],
    ['http://fcm.googleapis.com/fcm/send/abc', false],
    ['https://evil.example.com/fcm.googleapis.com', false],
    ['https://fcm.googleapis.com.evil.com/x', false],
    ['https://169.254.169.254/latest', false],
    ['no es url', false],
  ])('%s → %s', (endpoint, ok) => {
    expect(isPushEndpoint(endpoint)).toBe(ok)
    expect(subscriptionSchema.safeParse({ endpoint, keys }).success).toBe(ok)
  })
  it('exige las claves', () => {
    expect(subscriptionSchema.safeParse({ endpoint: 'https://fcm.googleapis.com/x', keys: { auth: 'a' } }).success).toBe(false)
  })
})

function memoryStore(level = 0, endpoints = ['https://fcm.googleapis.com/a', 'https://fcm.googleapis.com/b']): PushStore & { level: number; subs: string[] } {
  const s = {
    level,
    subs: [...endpoints],
    add: vi.fn(async () => 'added' as const),
    remove: vi.fn(async (e: string) => void (s.subs = s.subs.filter((x) => x !== e))),
    all: vi.fn(async () => s.subs.map((endpoint) => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }))),
    getLevel: vi.fn(async () => s.level as 0),
    setLevel: vi.fn(async (l: number) => void (s.level = l)),
  }
  return s
}

const NOW = Date.parse('2026-12-30T12:00:00Z')
const iso = (h: number) => new Date(NOW + h * 3600_000).toISOString()
// Marea 3 m ahora → nivel 3 (Moderado a intenso)
const highTide = {
  now: NOW,
  tide: { current: { id: 2, name: 'SF', at: iso(-0.5), height_m: 3, updated_at: iso(-0.5), trend: 'steady' as const, change_m_per_hour: 0 }, events: [] },
  river: { current: null, forecast: null },
  wind: { history: null, steps: null },
  upstream: [],
}

describe('runCheck', () => {
  it('sube a Moderado o más: envía a todos y guarda el nivel', async () => {
    const store = memoryStore(0)
    const send = vi.fn(async (_sub: unknown, _payload: string) => {})
    const r = await runCheck({ store, gather: async () => highTide, send })
    expect(r).toMatchObject({ previous: 0, level: 3, alert: 'rise', sent: 2, removed: 0 })
    expect(JSON.parse(send.mock.calls[0][1]).title).toBe('Posible crecida: Moderado a intenso')
    expect(store.level).toBe(3)
  })
  it('mismo nivel: no envía', async () => {
    const store = memoryStore(3)
    const send = vi.fn(async () => {})
    expect((await runCheck({ store, gather: async () => highTide, send })).alert).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })
  it('suscripción vencida (410): la borra', async () => {
    const store = memoryStore(0)
    const send = vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/a')) throw Object.assign(new Error('gone'), { statusCode: 410 })
    })
    const r = await runCheck({ store, gather: async () => highTide, send })
    expect(r).toMatchObject({ sent: 1, removed: 1, failed: 0 })
    expect(store.subs).toEqual(['https://fcm.googleapis.com/b'])
  })
  it('otro error al enviar: cuenta la falla y no borra', async () => {
    const store = memoryStore(0)
    const send = vi.fn(async () => Promise.reject(Object.assign(new Error('x'), { statusCode: 500 })))
    expect(await runCheck({ store, gather: async () => highTide, send })).toMatchObject({ sent: 0, removed: 0, failed: 2 })
    expect(store.subs).toHaveLength(2)
  })
  it('sin datos: no avisa ni pisa el nivel guardado', async () => {
    const store = memoryStore(3)
    const empty = { ...highTide, tide: { current: null, events: null } }
    const r = await runCheck({ store, gather: async () => empty, send: vi.fn() })
    expect(r).toMatchObject({ level: null, alert: null })
    expect(store.setLevel).not.toHaveBeenCalled()
  })
})

describe('gatherFloodInput', () => {
  it('pide las fuentes de la pantalla Crecida y arma la entrada', async () => {
    const riverStation = (id: number, name: string, has_forecast = false) => ({
      id, name, river: 'Paraná', lat: 0, lon: 0, alert_level_m: 3, evacuation_level_m: 3.5, low_water_level_m: null, has_forecast,
    })
    const riverCur = (id: number) => ({
      id, name: 'x', river: 'Paraná', at: iso(-1), height_m: 1.5, updated_at: iso(-1), change_24h_m: 0, thresholds: null,
      level_band: 'normal', levels: { alert_m: 3, evacuation_m: 3.5, low_water_m: null }, official_level: 'normal',
    })
    const station = { id: 87, name: 'SAN FERNANDO', province: 'BUENOS AIRES', lat: -34.45, lon: -58.58, altitude_m: 3 }
    const routes: Record<string, unknown> = {
      'tides/stations/2/current': highTide.tide.current,
      'tides/stations/2/forecast': { valid_from: null, valid_to: null, events: [] },
      'rivers/stations': [riverStation(1, 'Rosario'), riverStation(5, 'San Fernando', true)],
      stations: [station],
      'rivers/stations/5/current': riverCur(5),
      'rivers/stations/5/forecast': null,
      'rivers/stations/1/current': riverCur(1),
      'stations/87/forecast': { steps: [], days: [] },
    }
    const asked: string[] = []
    const get = vi.fn(async (route: string) => {
      asked.push(route)
      const key = route.startsWith('stations/87/history?') ? 'history' : route
      if (key === 'history') return { data: [], meta: {} }
      return key in routes && routes[key] !== null ? { data: routes[key], meta: {} } : null
    })
    const input = await gatherFloodInput(get as never, NOW)
    expect(input.tide.current?.height_m).toBe(3)
    expect(input.river.current?.height_m).toBe(1.5)
    expect(input.wind.steps).toEqual([])
    expect(input.wind.history).toEqual([])
    expect(input.upstream.map((u) => u.name)).toEqual(['Rosario'])
    expect(asked.some((r) => /^stations\/87\/history\?from=.+&to=.+$/.test(r))).toBe(true)
  })
})
