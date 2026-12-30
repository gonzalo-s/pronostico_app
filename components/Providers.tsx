'use client'

import { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { useState, type ReactNode } from 'react'
import { PullToRefresh } from '@/components/PullToRefresh'
import { shouldRetry } from '@/lib/api'
import { PERSIST_MAX_AGE_MS, persistOptions } from '@/lib/queryPersistence'
import { StationProvider } from '@/lib/useStation'

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: shouldRetry, networkMode: 'always', staleTime: 5 * 60_000, gcTime: PERSIST_MAX_AGE_MS },
        },
      }),
  )
  const [options] = useState(() => persistOptions(BUILD))
  return (
    <PersistQueryClientProvider client={client} persistOptions={options}>
      <StationProvider>
        <PullToRefresh />
        {children}
      </StationProvider>
    </PersistQueryClientProvider>
  )
}
