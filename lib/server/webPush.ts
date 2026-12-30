import { sendNotification } from 'web-push'
import type { Send } from './pushCheck'

const DEFAULT_SUBJECT = 'https://pronostico-sml.vercel.app'
const TTL_S = 6 * 3600 // si el teléfono está apagado, el aviso vale hasta 6 h

/** Envía con las claves VAPID del entorno; null si faltan */
export function webPushSender(): Send | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey) return null
  const vapidDetails = { subject: process.env.VAPID_SUBJECT || DEFAULT_SUBJECT, publicKey, privateKey }
  return async (sub, payload) => {
    // Claves por envío: `setVapidDetails` de web-push 4 se exporta sin `this`
    await sendNotification(sub, payload, { vapidDetails, TTL: TTL_S, urgency: 'high', timeout: 10_000 })
  }
}
