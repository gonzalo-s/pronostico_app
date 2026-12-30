import { z } from 'zod'

// El servidor hace POST a la URL de cada suscripción: solo se aceptan los servicios de push de los
// navegadores (evita que alguien registre una URL interna o ajena para que el servidor la llame).
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge en Android, otros Chromium
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari (macOS e iOS)
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge en Windows
]

export function isPushEndpoint(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  return url.protocol === 'https:' && url.port === '' && PUSH_HOSTS.some((h) => h.test(url.hostname))
}

export const subscriptionSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushEndpoint, 'Servicio de push no admitido'),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(128),
  }),
})

export type Subscription = z.infer<typeof subscriptionSchema>
