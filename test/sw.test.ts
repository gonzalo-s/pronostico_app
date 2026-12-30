import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SOURCE = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8')
const ORIGIN = 'https://app.test'

type Req = { method: string; url: string; mode: string }

type Win = { url: string; focus: ReturnType<typeof vi.fn>; navigate: ReturnType<typeof vi.fn> }

function loadWorker(network: (req: Req) => Promise<Response>, windows: Win[] = []) {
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
    clients: {
      claim: async () => {},
      matchAll: vi.fn(async () => windows),
      openWindow: vi.fn(async () => null),
    },
    registration: { showNotification: vi.fn(async () => {}) },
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
    self,
    push(data: unknown) {
      handlers.push({
        data: data === undefined ? null : { json: () => (typeof data === 'string' ? JSON.parse(data) : data) },
        waitUntil: (p: Promise<unknown>) => pending.push(p),
      })
    },
    click(url?: string) {
      const notification = { data: url === undefined ? {} : { url }, close: vi.fn() }
      handlers.notificationclick({ notification, waitUntil: (p: Promise<unknown>) => pending.push(p) })
      return notification
    },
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

  it('push: muestra la notificación con el texto recibido', async () => {
    const sw = loadWorker(never)
    sw.push({
      title: 'Posible crecida: Moderado', body: 'Señales: Río', url: '/crecida', tag: 'crecida',
      icon: '/icons/notify-up.png', badge: '/icons/badge-up.png',
    })
    await sw.settle()
    expect(sw.self.registration.showNotification).toHaveBeenCalledWith(
      'Posible crecida: Moderado',
      expect.objectContaining({
        body: 'Señales: Río', tag: 'crecida', data: { url: '/crecida' }, icon: '/icons/notify-up.png', badge: '/icons/badge-up.png',
      }),
    )
  })

  it('push con íconos ajenos: usa los propios', async () => {
    const sw = loadWorker(never)
    sw.push({ title: 't', icon: 'https://evil.example.com/x.png', badge: '/icons/../secret.png' })
    await sw.settle()
    expect(sw.self.registration.showNotification).toHaveBeenCalledWith(
      't',
      expect.objectContaining({ icon: '/icons/icon-192.png', badge: '/icons/badge-alert.png' }),
    )
  })

  it('push sin datos legibles: notificación genérica', async () => {
    const sw = loadWorker(never)
    sw.push('{roto')
    await sw.settle()
    expect(sw.self.registration.showNotification).toHaveBeenCalledWith('Pronóstico', expect.objectContaining({ data: { url: '/crecida' } }))
  })

  it('tocar la notificación: lleva una ventana abierta a Crecida', async () => {
    const win = { url: ORIGIN + '/', focus: vi.fn(async () => win), navigate: vi.fn(async () => win) }
    const sw = loadWorker(never, [win])
    const n = sw.click('/crecida')
    await sw.settle()
    expect(n.close).toHaveBeenCalled()
    expect(win.navigate).toHaveBeenCalledWith(ORIGIN + '/crecida')
    expect(win.focus).toHaveBeenCalled()
  })

  it('tocar la notificación sin ventanas: abre una; nunca otro sitio', async () => {
    const sw = loadWorker(never)
    sw.click('https://evil.example.com/x')
    await sw.settle()
    expect(sw.self.clients.openWindow).toHaveBeenCalledWith(ORIGIN + '/crecida')
  })
})
