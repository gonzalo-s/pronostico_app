import { describe, expect, it } from 'vitest'
import { REFRESH_JITTER_MS, liveQuery, msUntilNextRefresh, nextRefreshAt } from '@/lib/liveRefresh'

const at = (hhmmss: string) => Date.parse(`2026-12-30T${hhmmss}Z`)

describe('refresco alineado al reloj', () => {
  it('marca las consultas en vivo sin intervalo propio', () => {
    expect(liveQuery).toEqual({ meta: { live: true } })
  })

  it('el próximo refresco es a los :08:30 o :38:30, 30 s después de que vence la caché', () => {
    expect(nextRefreshAt(at('10:00:00'))).toBe(at('10:08:30'))
    expect(nextRefreshAt(at('10:08:29'))).toBe(at('10:08:30'))
    expect(nextRefreshAt(at('10:08:30'))).toBe(at('10:38:30'))
    expect(nextRefreshAt(at('10:20:00'))).toBe(at('10:38:30'))
    expect(nextRefreshAt(at('10:50:00'))).toBe(at('11:08:30'))
    expect(nextRefreshAt(at('23:59:00'))).toBe(Date.parse('2026-12-31T00:08:30Z'))
  })

  it('suma hasta 30 s al azar para repartir los pedidos', () => {
    expect(msUntilNextRefresh(at('10:00:00'), 0)).toBe(8.5 * 60_000)
    expect(msUntilNextRefresh(at('10:00:00'), 0.999)).toBe(8.5 * 60_000 + Math.floor(0.999 * REFRESH_JITTER_MS))
    expect(REFRESH_JITTER_MS).toBe(30_000)
  })
})
