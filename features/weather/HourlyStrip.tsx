import { compass, formatTemp, formatTime, formatValue, isSoutheast } from '@/lib/format'
import { rainIcon, rainLevel } from '@/lib/rain'
import type { ForecastStep } from '@/lib/schemas'
import { WindArrow } from './WindArrow'

const COUNT = 8 // 8 pasos de 3 h = las próximas 24 h
const CURRENT_WINDOW_MS = 1.5 * 3600_000 // el paso en curso sigue vigente hasta la mitad del intervalo

/** Pasos desde el que está en curso, ordenados; vacío si el pronóstico es viejo */
export function upcomingSteps(steps: ForecastStep[], now: Date, count = COUNT): ForecastStep[] {
  const from = now.getTime() - CURRENT_WINDOW_MS
  return steps
    .filter((s) => Date.parse(s.at) >= from)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, count)
}

export function HourlyStrip({ steps, now }: { steps: ForecastStep[]; now: Date }) {
  const next = upcomingSteps(steps, now)
  if (next.length === 0) return null
  return (
    <section className="card" aria-labelledby="hourly-title">
      <h2 id="hourly-title" className="card__title">Próximas horas</h2>
      <ul className="hourly" aria-label="Próximas horas">
        {next.map((s) => {
          const level = rainLevel(s.precip_mm, 'step')
          const rain = level === null ? null : rainIcon(level)
          const se = isSoutheast(compass(s.wind_dir_deg))
          return (
            <li key={s.at} className="hourly__item">
              <span className="muted">{formatTime(s.at)}</span>
              <strong className="hourly__temp">{formatTemp(s.temp_c)}</strong>
              <span className="hourly__rain">
                {rain && s.precip_mm ? (
                  <>
                    <rain.Icon className="rain__icon" role="img" aria-label={rain.label} />
                    {formatValue(s.precip_mm, 'mm', 1)}
                  </>
                ) : null}
              </span>
              <span className={se ? 'hourly__wind wind--se' : 'hourly__wind'}>
                {s.wind_dir_deg !== null && s.wind_kmh !== null && <WindArrow from={s.wind_dir_deg} />}
                <span>{formatValue(s.wind_kmh, 'km/h')}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
