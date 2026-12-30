import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const store = {
  add: vi.fn(async () => 'added' as 'added' | 'full'),
  remove: vi.fn(async () => {}),
  all: vi.fn(async () => []),
  getLevel: vi.fn(async () => 0 as const),
  setLevel: vi.fn(async () => {}),
}
let storeAvailable = true
vi.mock('@/lib/server/pushStore', () => ({ redisStore: () => (storeAvailable ? store : null) }))
vi.mock('@/lib/server/webPush', () => ({ webPushSender: () => async () => {} }))
vi.mock('@/lib/server/floodCheck', () => ({
  upstreamClient: () => async () => null,
  gatherFloodInput: async () => ({
    now: Date.now(), tide: { current: null, events: null }, river: { current: null, forecast: null },
    wind: { history: null, steps: null }, upstream: [],
  }),
}))

const { POST, DELETE } = await import('@/app/api/push/subscribe/route')
const { GET } = await import('@/app/api/push/check/route')

const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'BPk', auth: 'aa' } }
const post = (body: unknown) => new Request('https://app.test/api/push/subscribe', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })

beforeEach(() => {
  storeAvailable = true
  vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'pub')
  vi.stubEnv('CRON_SECRET', 's3cret')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('POST /api/push/subscribe', () => {
  it('guarda una suscripción válida', async () => {
    expect((await POST(post(sub))).status).toBe(201)
    expect(store.add).toHaveBeenCalledWith(sub)
  })
  it('rechaza servicios de push no admitidos y JSON roto', async () => {
    expect((await POST(post({ ...sub, endpoint: 'https://evil.example.com/x' }))).status).toBe(400)
    expect((await POST(post('{no json'))).status).toBe(400)
    expect((await POST(post('x'.repeat(5000)))).status).toBe(400)
    expect(store.add).not.toHaveBeenCalled()
  })
  it('cupo completo → 503', async () => {
    store.add.mockResolvedValueOnce('full')
    expect((await POST(post(sub))).status).toBe(503)
  })
  it('sin configurar → 503', async () => {
    storeAvailable = false
    expect((await POST(post(sub))).status).toBe(503)
  })
})

describe('DELETE /api/push/subscribe', () => {
  it('da de baja por endpoint', async () => {
    const res = await DELETE(new Request('https://app.test/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }))
    expect(res.status).toBe(204)
    expect(store.remove).toHaveBeenCalledWith(sub.endpoint)
  })
  it('endpoint inválido → 400', async () => {
    const res = await DELETE(new Request('https://app.test/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: 'https://x.test' }) }))
    expect(res.status).toBe(400)
  })
})

describe('GET /api/push/check', () => {
  const check = (auth?: string) =>
    GET(new Request('https://app.test/api/push/check', { headers: auth ? { authorization: auth } : {} }))
  it('sin el secreto correcto → 401', async () => {
    expect((await check()).status).toBe(401)
    expect((await check('Bearer otro')).status).toBe(401)
    expect(store.getLevel).not.toHaveBeenCalled()
  })
  it('con el secreto: corre el chequeo', async () => {
    const res = await check('Bearer s3cret')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ level: null, alert: null })
  })
  it('sin CRON_SECRET → 503', async () => {
    vi.stubEnv('CRON_SECRET', '')
    expect((await check('Bearer ')).status).toBe(503)
  })
})
