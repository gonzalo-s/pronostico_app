import { formatDateTime } from '@/lib/format'
import { Banner } from './Banner'

export function StaleBanner({ updatedAt }: { updatedAt: string }) {
  return (
    <Banner tone="warn">
      <strong>Datos desactualizados</strong>. La última actualización fue {formatDateTime(updatedAt)}, hace más de 6 horas. La fuente no informó por qué no hay datos más recientes.
    </Banner>
  )
}
