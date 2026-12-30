interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Dónde cae el toque a lo largo del eje X del gráfico, de 0 (comienzo) a 1 (fin).
 * Con la vista ampliada girada 90° (horario), el comienzo del eje X queda arriba y corre hacia abajo: se usa la
 * posición vertical. `rect` es el rectángulo en pantalla (ya girado) que devuelve getBoundingClientRect.
 */
export function pointerFraction(p: { clientX: number; clientY: number }, rect: Rect, rotated: boolean): number {
  const size = rotated ? rect.height : rect.width
  if (!(size > 0)) return 0
  const f = rotated ? (p.clientY - rect.top) / size : (p.clientX - rect.left) / size
  return Math.min(1, Math.max(0, f))
}

/** Índice del valor de `xs` más cercano a `x`; null si no hay valores */
export function nearestIndex(xs: number[], x: number): number | null {
  if (xs.length === 0) return null
  let best = 0
  xs.forEach((v, i) => {
    if (Math.abs(v - x) < Math.abs(xs[best] - x)) best = i
  })
  return best
}
