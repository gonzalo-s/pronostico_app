/**
 * La API solo tiene datos nuevos después de cada ingesta (cron-job.org a los minutos 5 y 35). La caché del proxy
 * vence justo después (minutos 8 y 38), así los pedidos de la app entre ingestas no despiertan la base de datos
 * (Neon se apaga a los 5 min sin uso y el plan gratis tiene un cupo de horas encendida por mes).
 * Si cambia el horario de la ingesta, cambiar estos minutos. Son iguales en UTC y en hora argentina.
 */
export const FRESH_DATA_MINUTES = [8, 38] as const

/** Piso de la caché: cerca del borde evita que cada request vaya a la API. */
export const MIN_SMAXAGE_S = 30

/** Segundos hasta el próximo minuto de `FRESH_DATA_MINUTES`, con piso `MIN_SMAXAGE_S`. */
export function secondsUntilFreshData(nowMs: number): number {
  const d = new Date(nowMs)
  const sec = d.getUTCMinutes() * 60 + d.getUTCSeconds()
  const marks = [...FRESH_DATA_MINUTES.map((m) => m * 60), FRESH_DATA_MINUTES[0] * 60 + 3600]
  const next = marks.find((m) => m > sec) as number
  return Math.max(MIN_SMAXAGE_S, next - sec)
}
