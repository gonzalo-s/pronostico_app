import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PushSettings } from '@/components/PushSettings'
import { base64UrlToBytes } from '@/lib/pushClient'

const fakeSub = (endpoint = 'https://fcm.googleapis.com/fcm/send/abc') => ({
  endpoint,
  toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: vi.fn(async () => true),
})

function setup({ permission = 'default', existing = null as ReturnType<typeof fakeSub> | null, grant = 'granted' } = {}) {
  const sub = fakeSub()
  const pushManager = { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => sub) }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: vi.fn(async () => ({ pushManager })) },
  })
  vi.stubGlobal('PushManager', function PushManager() {})
  vi.stubGlobal('Notification', { permission, requestPermission: vi.fn(async () => grant) })
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => new Response(null, { status: init?.method === 'DELETE' ? 204 : 201 }))
  vi.stubGlobal('fetch', fetch)
  return { pushManager, sub, fetch }
}

beforeEach(() => vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'BAAA'))
afterEach(() => {
  vi.unstubAllEnvs()
  // @ts-expect-error limpieza del mock
  delete navigator.serviceWorker
})

describe('PushSettings', () => {
  it('sin clave pública configurada: no muestra nada', () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', '')
    setup()
    const { container } = render(<PushSettings />)
    expect(container).toBeEmptyDOMElement()
  })

  it('activar: pide permiso, se suscribe y registra en el servidor', async () => {
    const { pushManager, fetch } = setup()
    render(<PushSettings />)
    await userEvent.click(await screen.findByRole('button', { name: 'Activar alertas' }))
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/push/subscribe')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body)).endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc')
    expect(await screen.findByText(/Alertas activadas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar alertas' })).toBeInTheDocument()
  })

  it('el servidor rechaza: deshace la suscripción y avisa', async () => {
    const { sub, fetch } = setup()
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
    render(<PushSettings />)
    await userEvent.click(await screen.findByRole('button', { name: 'Activar alertas' }))
    expect(await screen.findByText(/No se pudieron activar/)).toBeInTheDocument()
    expect(sub.unsubscribe).toHaveBeenCalled()
  })

  it('permiso denegado: explica cómo habilitarlo', async () => {
    setup({ grant: 'denied' })
    render(<PushSettings />)
    await userEvent.click(await screen.findByRole('button', { name: 'Activar alertas' }))
    expect(await screen.findByText(/bloqueaste las notificaciones/i)).toBeInTheDocument()
  })

  it('ya suscripto: desactivar da de baja en el teléfono y en el servidor', async () => {
    const existing = fakeSub()
    const { fetch } = setup({ permission: 'granted', existing })
    render(<PushSettings />)
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar alertas' }))
    expect(existing.unsubscribe).toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledWith('/api/push/subscribe', expect.objectContaining({ method: 'DELETE' }))
    expect(await screen.findByRole('button', { name: 'Activar alertas' })).toBeInTheDocument()
  })

  it('iPhone sin instalar: indica instalar la app', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
    render(<PushSettings />)
    expect(await screen.findByText(/Agregar a pantalla de inicio/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Activar alertas' })).toBeNull()
  })
})

describe('base64UrlToBytes', () => {
  it('decodifica base64url sin relleno', () => {
    expect([...base64UrlToBytes('AQID-_8')]).toEqual([1, 2, 3, 251, 255])
  })
})
