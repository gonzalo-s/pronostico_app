import { LEVEL_LABELS, type FloodResult, type Level } from '@/lib/flood'

/** Desde este nivel se avisa: 2 = Moderado */
export const ALERT_MIN_LEVEL = 2

export type AlertKind = 'rise' | 'clear'

/**
 * Avisa cuando la evaluación sube a Moderado o más (una vez por cada nivel nuevo) y una vez cuando
 * vuelve a bajar de Moderado. Sin datos (`next` null) no avisa: una fuente caída no es una mejora.
 */
export function decideAlert(prev: Level, next: Level | null): AlertKind | null {
  if (next === null) return null
  if (next >= ALERT_MIN_LEVEL && next > prev) return 'rise'
  if (prev >= ALERT_MIN_LEVEL && next < ALERT_MIN_LEVEL) return 'clear'
  return null
}

export interface AlertMessage {
  title: string
  body: string
  url: string
  tag: string
}

export function alertMessage(kind: AlertKind, result: FloodResult): AlertMessage {
  const label = LEVEL_LABELS[result.level ?? 0]
  if (kind === 'rise') {
    const signals = result.reasons.length > 0 ? `Señales: ${result.reasons.join(', ')}. ` : ''
    return {
      title: `Posible crecida: ${label}`,
      body: `${signals}Evaluación orientativa, no es una alerta oficial.`,
      url: '/crecida',
      tag: 'crecida',
    }
  }
  return {
    title: `Crecida: bajó a ${label}`,
    body: 'Las señales de crecida bajaron. Abrí la app para ver el detalle.',
    url: '/crecida',
    tag: 'crecida',
  }
}
