import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HourlyStrip, upcomingSteps } from '@/features/weather/HourlyStrip'
import type { ForecastStep } from '@/lib/schemas'

const NOW = new Date('2026-12-30T12:00:00Z') // 09:00 ART
const step = (hoursFromNow: number, over: Partial<ForecastStep> = {}): ForecastStep => ({
  locality: 'x',
  at: new Date(NOW.getTime() + hoursFromNow * 3600_000).toISOString(),
  temp_c: 20 + hoursFromNow,
  wind_dir_deg: 0,
  wind_kmh: 10,
  precip_mm: 0,
  updated_at: NOW.toISOString(),
  ...over,
})

describe('upcomingSteps', () => {
  it('desde el paso en curso (hasta 1,5 h atrás), ordenados y como máximo 8', () => {
    const steps = [step(30), step(-3), step(-1), ...[2, 5, 8, 11, 14, 17, 20, 23].map((h) => step(h))]
    const r = upcomingSteps(steps, NOW)
    expect(r).toHaveLength(8)
    expect(r[0].at).toBe(step(-1).at)
    expect(r.at(-1)!.at).toBe(step(20).at)
  })
  it('pronóstico viejo: lista vacía', () => {
    expect(upcomingSteps([step(-10), step(-7)], NOW)).toEqual([])
  })
})

describe('HourlyStrip', () => {
  it('muestra hora, temperatura, lluvia y viento de cada paso', () => {
    render(<HourlyStrip steps={[step(0), step(3, { precip_mm: 4.2, wind_dir_deg: 135, wind_kmh: 30 })]} now={NOW} />)
    const list = screen.getByRole('list', { name: 'Próximas horas' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('09:00')
    expect(items[0]).toHaveTextContent('20°')
    expect(items[1]).toHaveTextContent('12:00')
    expect(items[1]).toHaveTextContent('4,2 mm')
    expect(items[1]).toHaveTextContent('30 km/h')
    expect(within(items[1]).getByText('30 km/h').closest('.wind--se')).not.toBeNull()
  })
  it('sin pasos próximos: no renderiza nada', () => {
    const { container } = render(<HourlyStrip steps={[step(-10)]} now={NOW} />)
    expect(container).toBeEmptyDOMElement()
  })
})
