import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveRefresh } from '@/components/LiveRefresh'

let visibility: DocumentVisibilityState = 'visible'

function setup() {
  const client = new QueryClient()
  const spy = vi.spyOn(client, 'invalidateQueries').mockResolvedValue()
  const view = render(<QueryClientProvider client={client}><LiveRefresh /></QueryClientProvider>)
  return { spy, view }
}

const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date('2026-12-30T10:00:00Z'))
  vi.spyOn(Math, 'random').mockReturnValue(0)
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('LiveRefresh', () => {
  it('invalida las consultas en vivo a los :08:30 y :38:30, no antes', () => {
    const { spy } = setup()
    act(() => { vi.advanceTimersByTime(8.5 * 60_000 - 1) })
    expect(spy).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(spy).toHaveBeenCalledTimes(1)
    const { predicate } = spy.mock.calls[0][0] as { predicate: (q: { meta?: unknown }) => boolean }
    expect(predicate({ meta: { live: true } })).toBe(true)
    expect(predicate({ meta: undefined })).toBe(false)
    act(() => { vi.advanceTimersByTime(30 * 60_000) })
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('con la pantalla oculta no pide; al volver, recupera el refresco perdido una sola vez', () => {
    const { spy } = setup()
    setVisibility('hidden')
    act(() => { vi.advanceTimersByTime(40 * 60_000) })
    expect(spy).not.toHaveBeenCalled()
    setVisibility('visible')
    expect(spy).toHaveBeenCalledTimes(1)
    setVisibility('hidden')
    setVisibility('visible')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('al desmontarse deja de programar refrescos', () => {
    const { spy, view } = setup()
    view.unmount()
    act(() => { vi.advanceTimersByTime(60 * 60_000) })
    expect(spy).not.toHaveBeenCalled()
  })
})
