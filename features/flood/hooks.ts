'use client'

import { useQueries } from '@tanstack/react-query'
import { liveQuery } from '@/lib/liveRefresh'
import { getRiverCurrent } from '@/lib/api'
import type { RiverStation } from '@/lib/schemas'
import { UPSTREAM_NAMES } from '@/lib/floodSources'
import { findRiverStation } from '@/lib/rivers'

const FIVE_MIN_MS = 5 * 60_000


export function useUpstreamRivers(stations: RiverStation[] | undefined) {
  const found = UPSTREAM_NAMES.flatMap((name) => {
    const s = stations ? findRiverStation(stations, name) : undefined
    return s ? [s] : []
  })
  const results = useQueries({
    queries: found.map((s) => ({
      ...liveQuery, queryKey: ['river-current', s.id],
      queryFn: () => getRiverCurrent(s.id),
      staleTime: FIVE_MIN_MS,
    })),
  })
  return found.flatMap((s, i) => {
    const data = results[i]?.data?.data
    return data ? [{ name: s.name, current: data }] : []
  })
}
