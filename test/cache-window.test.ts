import { describe, expect, it } from 'vitest'
import { MIN_SMAXAGE_S, secondsUntilFreshData } from '@/lib/cacheWindow'

const at = (hhmmss: string) => Date.parse(`2026-12-30T${hhmmss}Z`)

describe('secondsUntilFreshData', () => {
  it('vence en el próximo minuto 8 o 38 (después de la ingesta de :05 y :35)', () => {
    expect(secondsUntilFreshData(at('10:00:00'))).toBe(8 * 60)
    expect(secondsUntilFreshData(at('10:08:00'))).toBe(30 * 60)
    expect(secondsUntilFreshData(at('10:20:00'))).toBe(18 * 60)
    expect(secondsUntilFreshData(at('10:38:00'))).toBe(30 * 60)
    expect(secondsUntilFreshData(at('10:50:30'))).toBe(17 * 60 + 30)
  })

  it('nunca menos que el mínimo, para no pedirle a la API en cada request cerca del borde', () => {
    expect(secondsUntilFreshData(at('10:07:50'))).toBe(MIN_SMAXAGE_S)
    expect(secondsUntilFreshData(at('10:37:59'))).toBe(MIN_SMAXAGE_S)
  })

  it('cruza la hora', () => {
    expect(secondsUntilFreshData(at('23:59:00'))).toBe(9 * 60)
  })
})
