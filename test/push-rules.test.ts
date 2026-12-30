import { describe, expect, it } from 'vitest'
import type { FloodResult, Signal } from '@/lib/flood'
import {
  LEVEL_COOLDOWN_MS, crossThreshold, decideLevel, levelMessage, thresholdMessage, type LevelState,
} from '@/lib/pushAlert'
import { DEFAULT_PREFS, prefsSchema } from '@/lib/pushPrefs'

const NOW = Date.parse('2026-12-30T12:00:00Z')
const H = 3600_000
const rise = (level: 2 | 3 | 4, hoursAgo: number): LevelState => ({ kind: 'rise', level, at: NOW - hoursAgo * H })
const clear = (hoursAgo: number): LevelState => ({ kind: 'clear', level: 0, at: NOW - hoursAgo * H })

describe('decideLevel (Moderado+, espera de 12 h para "bajó")', () => {
  it('sin estado y nivel Moderado+ → avisa y guarda', () => {
    expect(decideLevel(null, 3, NOW)).toEqual({ alert: 'rise', state: { kind: 'rise', level: 3, at: NOW } })
  })
  it('Atención o Normal sin aviso previo → nada', () => {
    expect(decideLevel(null, 1, NOW).alert).toBeNull()
    expect(decideLevel(clear(1), 1, NOW).alert).toBeNull()
  })
  it('mismo nivel o menor (pero Moderado+) → nada, sin importar el tiempo', () => {
    expect(decideLevel(rise(3, 1), 3, NOW).alert).toBeNull()
    expect(decideLevel(rise(3, 30), 2, NOW).alert).toBeNull()
  })
  it('sube a un nivel mayor → avisa enseguida', () => {
    expect(decideLevel(rise(3, 0.5), 4, NOW)).toEqual({ alert: 'rise', state: { kind: 'rise', level: 4, at: NOW } })
  })
  it('baja de Moderado antes de 12 h del último aviso → espera (no "bajó")', () => {
    const state = rise(3, 2)
    expect(decideLevel(state, 1, NOW)).toEqual({ alert: null, state })
  })
  it('sigue abajo y ya pasaron 12 h → "bajó"', () => {
    expect(decideLevel(rise(3, 12), 0, NOW)).toEqual({ alert: 'clear', state: { kind: 'clear', level: 0, at: NOW } })
  })
  it('vuelve a subir después de un "bajó" → avisa', () => {
    expect(decideLevel(clear(1), 2, NOW).alert).toBe('rise')
  })
  it('sin datos → nada y no cambia el estado', () => {
    const state = rise(3, 20)
    expect(decideLevel(state, null, NOW)).toEqual({ alert: null, state })
  })
  it('la espera es de 12 h', () => expect(LEVEL_COOLDOWN_MS).toBe(12 * H))
})

const signal = (over: Partial<Signal>): Signal => ({ key: 'river', title: 'x', state: 'active', lines: [], ...over })
const result = (level: FloodResult['level'], signals: Signal[] = []): FloodResult => ({
  level, signals, partial: false, reasons: signals.filter((s) => s.state === 'active').map((s) => s.title),
})

describe('levelMessage', () => {
  it('sube: separa lo previsto de lo medido; ícono de alerta', () => {
    const m = levelMessage('rise', result(3, [
      signal({ key: 'river', evidence: [{ basis: 'previsto', text: 'río hasta 3,90 m el 31/12, 01:00 (banda alta del modelo)' }] }),
      signal({ key: 'upstream', evidence: [{ basis: 'medido', text: 'Paraná alto en Rosario y Zárate' }] }),
      signal({ key: 'wind', state: 'inactive', evidence: [] }),
    ]))
    expect(m.title).toBe('Posible crecida: Moderado a intenso')
    expect(m.body).toBe(
      'Previsto: río hasta 3,90 m el 31/12, 01:00 (banda alta del modelo). Medido: Paraná alto en Rosario y Zárate. Orientativo, no es una alerta oficial.',
    )
    expect(m).toMatchObject({ url: '/crecida', tag: 'crecida', icon: '/icons/notify-alert.png', badge: '/icons/badge-alert.png' })
  })
  it('solo medido: sin "Previsto"', () => {
    const m = levelMessage('rise', result(2, [signal({ evidence: [{ basis: 'medido', text: 'río 3,20 m, sobre el nivel de alerta' }] })]))
    expect(m.body).toBe('Medido: río 3,20 m, sobre el nivel de alerta. Orientativo, no es una alerta oficial.')
  })
  it('baja: nivel nuevo e ícono de bajada', () => {
    const m = levelMessage('clear', result(1))
    expect(m.title).toBe('Crecida: bajó a Atención')
    expect(m).toMatchObject({ icon: '/icons/notify-clear.png', badge: '/icons/badge-clear.png', tag: 'crecida' })
  })
})

describe('crossThreshold (margen de 10 cm)', () => {
  it('primera lectura: toma el lado y avisa si ya está arriba', () => {
    expect(crossThreshold(undefined, 2.1, 2)).toEqual({ side: 'above', crossed: 'up' })
    expect(crossThreshold(undefined, 1.5, 2)).toEqual({ side: 'below', crossed: null })
  })
  it('cruza hacia arriba al llegar al umbral', () => {
    expect(crossThreshold('below', 2, 2)).toEqual({ side: 'above', crossed: 'up' })
    expect(crossThreshold('below', 1.99, 2)).toEqual({ side: 'below', crossed: null })
  })
  it('cruza hacia abajo solo 10 cm por debajo', () => {
    expect(crossThreshold('above', 1.95, 2)).toEqual({ side: 'above', crossed: null })
    expect(crossThreshold('above', 1.9, 2)).toEqual({ side: 'below', crossed: 'down' })
  })
})

describe('thresholdMessage', () => {
  const reading = { height_m: 2.05, at: '2026-12-30T17:39:00Z' }
  it('sube: ícono de subida y la lectura medida', () => {
    const m = thresholdMessage('up', reading, 2)
    expect(m.title).toBe('Río sobre tu umbral: 2,05 m')
    expect(m.body).toMatch(/^Medido en San Fernando \(INA\): 2,05 m el .+, por encima de tu umbral de 2,00 m\.$/)
    expect(m).toMatchObject({ tag: 'umbral', url: '/tides', icon: '/icons/notify-up.png', badge: '/icons/badge-up.png' })
  })
  it('baja: ícono de bajada', () => {
    const m = thresholdMessage('down', { ...reading, height_m: 1.85 }, 2)
    expect(m.title).toBe('Río bajo tu umbral: 1,85 m')
    expect(m.body).toContain('por debajo de tu umbral de 2,00 m')
    expect(m).toMatchObject({ icon: '/icons/notify-down.png', badge: '/icons/badge-down.png' })
  })
})

describe('preferencias', () => {
  it('por defecto: evaluación activada, umbral desactivado', () => {
    expect(DEFAULT_PREFS).toEqual({ levelAlerts: true, threshold: { enabled: false, meters: 3, up: true, down: true } })
  })
  it('valida la altura', () => {
    const p = (meters: number) => prefsSchema.safeParse({ ...DEFAULT_PREFS, threshold: { ...DEFAULT_PREFS.threshold, meters } }).success
    expect(p(2.35)).toBe(true)
    expect(p(-1)).toBe(false)
    expect(p(30)).toBe(false)
  })
})
