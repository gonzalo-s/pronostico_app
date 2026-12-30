import type { ReactNode } from 'react'

interface Props {
  tone: 'warn' | 'error'
  children: ReactNode
  onRetry?: () => void
  retryLabel?: string
}

export function Banner({ tone, children, onRetry, retryLabel = 'Reintentar' }: Props) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`banner banner--${tone}`}>
      <span>{children}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  )
}
