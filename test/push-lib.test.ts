import { describe, expect, it, vi } from 'vitest'
import { isPushEndpoint, subscriptionSchema } from '@/lib/server/pushSubscription'
import { gatherFloodInput } from '@/lib/server/floodCheck'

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
