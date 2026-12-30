import { LEVEL_LABELS, type FloodResult, type Level } from '@/lib/flood'
import { formatDateTime, formatHeight } from '@/lib/format'

/** Desde este nivel se avisa: 2 = Moderado */
export const ALERT_MIN_LEVEL = 2
/** Tras un aviso de suba, el "bajó" espera al menos esto (evita avisos repetidos si el pronóstico oscila) */
export const LEVEL_COOLDOWN_MS = 12 * 3600_000
/** Para volver a quedar "por debajo" del umbral propio hay que bajar este margen (evita avisos repetidos en el borde) */
export const THRESHOLD_MARGIN_M = 0.1

export type AlertKind = 'rise' | 'clear'

/** Último aviso de nivel enviado: lo que la gente cree que está pasando */
export interface LevelState {
  kind: AlertKind
  level: Level
  at: number
}

/**
 * - Sube a Moderado o más y no se había avisado (o se avisó "bajó"): avisa.
 * - Ya se avisó una suba y el nivel sube más: avisa enseguida.
 * - Mismo nivel o menor pero todavía Moderado o más: nada.
 * - Baja de Moderado: avisa "bajó" recién cuando pasaron 12 h del último aviso de suba (si sigue abajo).
 * - Sin datos: nada; una fuente caída no es una mejora.
 */
export function decideLevel(
  state: LevelState | null,
  next: Level | null,
  now: number,
): { alert: AlertKind | null; state: LevelState | null } {
  if (next === null) return { alert: null, state }
  const raised = state?.kind === 'rise'
  if (next >= ALERT_MIN_LEVEL) {
    if (!raised || next > state.level) return { alert: 'rise', state: { kind: 'rise', level: next, at: now } }
    return { alert: null, state }
  }
  if (raised && now - state.at >= LEVEL_COOLDOWN_MS) return { alert: 'clear', state: { kind: 'clear', level: next, at: now } }
  return { alert: null, state }
}

export interface AlertMessage {
  title: string
  body: string
  /** Página que abre al tocarla */
  url: string
  /** Avisos con el mismo tag se reemplazan entre sí en el teléfono */
  tag: string
  /** Ícono grande (color) */
  icon: string
  /** Ícono de la barra de estado (monocromo) */
  badge: string
}

const icons = (name: 'alert' | 'clear' | 'up' | 'down') => ({ icon: `/icons/notify-${name}.png`, badge: `/icons/badge-${name}.png` })

export function levelMessage(kind: AlertKind, result: FloodResult): AlertMessage {
  const label = LEVEL_LABELS[result.level ?? 0]
  if (kind === 'clear') {
    return {
      title: `Crecida: bajó a ${label}`,
      body: 'La evaluación quedó por debajo de Moderado. Abrí la app para ver el detalle.',
      url: '/crecida',
      tag: 'crecida',
      ...icons('clear'),
    }
  }
  const evidence = result.signals.filter((s) => s.state === 'active').flatMap((s) => s.evidence ?? [])
  const part = (basis: 'previsto' | 'medido', label: string) => {
    const texts = evidence.filter((e) => e.basis === basis).map((e) => e.text)
    return texts.length > 0 ? `${label}: ${texts.join('; ')}. ` : ''
  }
  return {
    title: `Posible crecida: ${label}`,
    body: `${part('previsto', 'Previsto')}${part('medido', 'Medido')}Orientativo, no es una alerta oficial.`,
    url: '/crecida',
    tag: 'crecida',
    ...icons('alert'),
  }
}

export type Side = 'above' | 'below'

/** Lado del umbral propio con margen: arriba al llegar al umbral; abajo recién 10 cm por debajo */
export function crossThreshold(prev: Side | undefined, height: number, threshold: number): { side: Side; crossed: 'up' | 'down' | null } {
  if (prev === undefined) return height >= threshold ? { side: 'above', crossed: 'up' } : { side: 'below', crossed: null }
  if (prev === 'below' && height >= threshold) return { side: 'above', crossed: 'up' }
  if (prev === 'above' && height <= threshold - THRESHOLD_MARGIN_M + 1e-9) return { side: 'below', crossed: 'down' }
  return { side: prev, crossed: null }
}

export function thresholdMessage(direction: 'up' | 'down', reading: { height_m: number; at: string }, threshold: number): AlertMessage {
  const h = formatHeight(reading.height_m)
  const where = direction === 'up' ? 'por encima' : 'por debajo'
  return {
    title: direction === 'up' ? `Río sobre tu umbral: ${h}` : `Río bajo tu umbral: ${h}`,
    body: `Medido en San Fernando (INA): ${h} el ${formatDateTime(reading.at)}, ${where} de tu umbral de ${formatHeight(threshold)}.`,
    url: '/tides',
    tag: 'umbral',
    ...icons(direction),
  }
}
