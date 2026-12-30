import { describe, expect, it } from 'vitest'
import { LIVE_REFRESH_MS, liveQuery } from '@/lib/liveRefresh'

describe('actualización automática', () => {
  it('cada 5 min y solo con la pantalla visible', () => {
    expect(LIVE_REFRESH_MS).toBe(5 * 60_000)
    expect(liveQuery).toEqual({ refetchInterval: LIVE_REFRESH_MS, refetchIntervalInBackground: false })
  })
})
