'use client'

import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Banner } from '@/components/ui/Banner'
import { Skeleton } from '@/components/ui/Skeleton'
import { StaleBanner } from '@/components/ui/StaleBanner'
import { ApiError } from '@/lib/api'
import { formatDateTime, isStale, todayArt } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { CurrentCard } from './CurrentCard'
import { ForecastDays } from './ForecastDays'
import { HourlyStrip } from './HourlyStrip'
import { StationBar } from './StationBar'
import { errorMessage, refreshErrorMessage } from './errorMessage'
import { useActiveStation, useCurrent, useForecast } from './hooks'

function renderQuery<T>(q: UseQueryResult<T, Error>, height: number, render: (data: T) => ReactNode): ReactNode {
  if (q.data !== undefined) {
    return (
      <>
        {q.isError && (
          <Banner tone="warn" onRetry={() => void q.refetch()}>
            {refreshErrorMessage(q.error)}. Mostrando los últimos datos guardados.
          </Banner>
        )}
        {render(q.data)}
      </>
    )
  }
  if (q.isError) {
    const retryable = !(q.error instanceof ApiError && q.error.kind === 'not_found')
    return (
      <Banner tone="error" onRetry={retryable ? () => void q.refetch() : undefined}>
        {errorMessage(q.error)}
      </Banner>
    )
  }
  return <Skeleton height={height} />
}

export function WeatherScreen() {
  const online = useOnline()
  const { stationsQ, stations, station, activeId } = useActiveStation()

  const currentQ = useCurrent(activeId)
  const forecastQ = useForecast(activeId)

  const hasData = Boolean(currentQ.data || forecastQ.data)
  const now = new Date()
  const updatedAt = forecastQ.data?.meta.updated_at ?? currentQ.data?.meta.updated_at ?? null

  return (
    <>
      <StationBar stations={stations} station={station} />

      {!online && (
        <Banner tone="warn">
          {hasData ? 'Sin conexión. Mostrando los últimos datos guardados.' : 'Sin conexión.'}
        </Banner>
      )}

      {!stations && stationsQ.isError && (
        <Banner tone="error" onRetry={() => void stationsQ.refetch()}>
          {errorMessage(stationsQ.error)}
        </Banner>
      )}
      {!stations && stationsQ.isPending && <Skeleton height={180} />}

      {station && (
        <>
          {renderQuery(currentQ, 220, (data) => (
            <>
              {isStale(data.meta.updated_at, now) && <StaleBanner updatedAt={data.meta.updated_at!} />}
              <CurrentCard current={data.data} />
            </>
          ))}
          {renderQuery(forecastQ, 260, (data) => (
            <>
              {isStale(data.meta.updated_at, now) && <StaleBanner updatedAt={data.meta.updated_at!} />}
              <HourlyStrip steps={data.data.steps} now={now} />
              <ForecastDays days={data.data.days} steps={data.data.steps} today={todayArt(now)} />
            </>
          ))}
        </>
      )}

      <footer className="footer muted">
        <p>Fuente: SMN{updatedAt ? ` · Actualizado ${formatDateTime(updatedAt)}` : ''}</p>
        {forecastQ.data?.meta.note && <p>{forecastQ.data.meta.note}</p>}
      </footer>
    </>
  )
}
