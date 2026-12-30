import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PushSettings } from '@/components/PushSettings'
import { base64UrlToBytes } from '@/lib/pushClient'
import { DEFAULT_PREFS } from '@/lib/pushPrefs'
import { renderWithProviders as render } from './helpers'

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
  const meta = { source: 'INA', updated_at: new Date().toISOString() }
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/smn/rivers/stations') {
      const st = { id: 5, name: 'San Fernando', river: 'Luján', lat: 0, lon: 0, alert_level_m: 3, evacuation_level_m: 3.5, low_water_level_m: null, has_forecast: false }
      return Response.json({ data: [st], meta })
    }
    if (url === '/api/smn/rivers/stations/5/current') {
      return Response.json({ data: {
        id: 5, name: 'San Fernando', river: 'Luján', at: meta.updated_at, height_m: 1.62, updated_at: meta.updated_at, change_24h_m: 0,
        thresholds: null, level_band: 'normal', levels: { alert_m: 3, evacuation_m: 3.5, low_water_m: null }, official_level: 'normal',
      }, meta })
    }
    return new Response(null, { status: init?.method === 'DELETE' ? 204 : 201 })
  })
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
    const [, init] = fetch.mock.calls.find(([url]) => url === '/api/push/subscribe')!
    expect(init?.method).toBe('POST')
    const body = JSON.parse(String(init?.body))
    expect(body.subscription.endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc')
    expect(body.prefs).toEqual(DEFAULT_PREFS)
    expect(await screen.findByText(/Alertas activadas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar alertas' })).toBeInTheDocument()
  })

  it('el servidor rechaza: deshace la suscripción y avisa', async () => {
    const { sub, fetch } = setup()
    const ok = fetch.getMockImplementation()!
    fetch.mockImplementation(async (url, init) => (url === '/api/push/subscribe' ? new Response(null, { status: 503 }) : ok(url, init)))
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

describe('PushSettings: preferencias', () => {
  beforeEach(() => localStorage.clear())

  it('umbral propio: muestra la lectura actual y guarda altura y sentido', async () => {
    const { fetch } = setup({ permission: 'granted', existing: fakeSub() })
    render(<PushSettings />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /Mi umbral del río/ }))
    expect(await screen.findByText(/Ahora 1,62 m · Alerta 3,00 m · Evacuación 3,50 m/)).toBeInTheDocument()
    const height = screen.getByRole('spinbutton', { name: /Altura del umbral/ })
    await userEvent.clear(height)
    await userEvent.type(height, '2.2')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Avisar cuando baja' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Evaluación de crecida/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }))
    expect(await screen.findByText('Preferencias guardadas.')).toBeInTheDocument()
    const [, init] = fetch.mock.calls.filter(([url]) => url === '/api/push/subscribe').at(-1)!
    expect(JSON.parse(String(init?.body)).prefs).toEqual({ levelAlerts: false, threshold: { enabled: true, meters: 2.2, up: true, down: false } })
    expect(JSON.parse(localStorage.getItem('pronostico:pushPrefs')!).threshold.meters).toBe(2.2)
  })

  it('umbral sin sentido elegido: no deja guardar', async () => {
    setup({ permission: 'granted', existing: fakeSub() })
    render(<PushSettings />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /Mi umbral del río/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Avisar cuando sube' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Avisar cuando baja' }))
    expect(screen.getByRole('button', { name: 'Guardar preferencias' })).toBeDisabled()
    expect(screen.getByText(/Elegí cuándo avisar/)).toBeInTheDocument()
  })
})

describe('base64UrlToBytes', () => {
  it('decodifica base64url sin relleno', () => {
    expect([...base64UrlToBytes('AQID-_8')]).toEqual([1, 2, 3, 251, 255])
  })
})
