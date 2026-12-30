import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SOURCE = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8')
const ORIGIN = 'https://app.test'

type Req = { method: string; url: string; mode: string }

function loadWorker(network: (req: Req) => Promise<Response>) {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (req: Req) => store.get(req.url)?.clone(),
      put: async (req: Req, res: Response) => void store.set(req.url, res),
      addAll: async () => {},
    }
  }
  const caches = { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) }
  const handlers: Record<string, (e: unknown) => void> = {}
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  new Function('self', 'caches', 'fetch', SOURCE)(self, caches, network)

  const pending: Promise<unknown>[] = []
  return {
    async seed(cache: string, path: string, body: string) {
      ;(await open(cache)).put({ method: 'GET', url: ORIGIN + path, mode: '' }, new Response(body))
    },
    async cached(cache: string, path: string) {
      return (await (await open(cache)).match({ method: 'GET', url: ORIGIN + path, mode: '' }))?.text()
    },
    request(path: string, mode = 'cors'): Promise<Response> | undefined {
      let response: Promise<Response> | undefined
      handlers.fetch({
        request: { method: 'GET', url: ORIGIN + path, mode },
        respondWith: (p: Promise<Response>) => (response = p),
        waitUntil: (p: Promise<unknown>) => pending.push(p),
      })
      return response
    },
    settle: () => Promise.all(pending),
  }
}

const never = () => new Promise<Response>(() => {})

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('service worker', () => {
  it('navegación lenta: a los 4 s responde con la página guardada', async () => {
    const sw = loadWorker(never)
    await sw.seed('shell-v1', '/tides', 'guardada')
    const response = sw.request('/tides', 'navigate')!
    let done = false
    void response.then(() => (done = true))
    await vi.advanceTimersByTimeAsync(3900)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(await (await response).text()).toBe('guardada')
  })

  it('navegación con red: responde la red y actualiza la caché', async () => {
    const sw = loadWorker(async () => new Response('nueva'))
    await sw.seed('shell-v1', '/', 'vieja')
    expect(await (await sw.request('/', 'navigate')!).text()).toBe('nueva')
    await sw.settle()
    expect(await sw.cached('shell-v1', '/')).toBe('nueva')
  })

  it('navegación lenta sin nada guardado: espera a la red', async () => {
    let answer!: (r: Response) => void
    const sw = loadWorker(() => new Promise((r) => (answer = r)))
    const response = sw.request('/history', 'navigate')!
    await vi.advanceTimersByTimeAsync(10_000)
    answer(new Response('tarde'))
    expect(await (await response).text()).toBe('tarde')
  })

  it('API lenta: no usa la caché por demora (solo si falla la red)', async () => {
    let fail!: (e: Error) => void
    const sw = loadWorker(() => new Promise((_, reject) => (fail = reject)))
    await sw.seed('data-v1', '/api/smn/stations', 'guardado')
    const response = sw.request('/api/smn/stations')!
    let done = false
    void response.then(() => (done = true))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(done).toBe(false)
    fail(new TypeError('offline'))
    expect(await (await response).text()).toBe('guardado')
  })

  it('API sin red y sin caché: falla', async () => {
    const sw = loadWorker(async () => Promise.reject(new TypeError('offline')))
    await expect(sw.request('/api/smn/stations')!).rejects.toThrow('offline')
  })
})
