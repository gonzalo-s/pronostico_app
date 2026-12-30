import { z } from 'zod'

/** Qué avisos quiere cada teléfono. Se guardan con la suscripción (servidor) y en el teléfono (para el formulario). */
export const prefsSchema = z.object({
  /** Evaluación de crecida (Moderado o más; incluye pronóstico) */
  levelAlerts: z.boolean(),
  /** Umbral propio sobre la altura medida del río en San Fernando (INA) */
  threshold: z.object({
    enabled: z.boolean(),
    meters: z.number().min(0).max(15),
    up: z.boolean(),
    down: z.boolean(),
  }),
})

export type Prefs = z.infer<typeof prefsSchema>

export const DEFAULT_PREFS: Prefs = { levelAlerts: true, threshold: { enabled: false, meters: 3, up: true, down: true } }
