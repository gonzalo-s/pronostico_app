import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import { StationProvider } from '@/lib/useStation'

export function mockFetch(routes: Record<string, { status?: number; body: unknown }>) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const route = routes[String(input).replace(/^.*\/api\/smn\//, '')]
    if (!route) return new Response('{}', { status: 404 })
    return new Response(JSON.stringify(route.body), {
      status: route.status ?? 200,
      headers: { 'content-type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

/** Simula un teléfono en vertical (true) u horizontal/escritorio (false) para la vista ampliada de gráficos */
export function mockPortrait(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

export function renderWithProviders(
  ui: ReactElement,
  client: QueryClient = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } }),
) {
  return render(
    <QueryClientProvider client={client}>
      <StationProvider>{ui}</StationProvider>
    </QueryClientProvider>,
  )
}
