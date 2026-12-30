'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { LuMaximize2, LuX } from 'react-icons/lu'
import type { Box } from '@/lib/history'

interface Frame {
  expanded: boolean
  /** La vista ampliada está girada 90°: el eje X del gráfico corre de arriba hacia abajo en la pantalla */
  rotated: boolean
}

const FrameContext = createContext<Frame>({ expanded: false, rotated: false })

export const useChartFrame = () => useContext(FrameContext)

// Pantalla en vertical: se gira la vista para usar el ancho como en las apps de cámaras. No se exige "hover: none":
// varios teléfonos (y la vista de celular del navegador) no lo informan y el gráfico quedaba vertical y estirado.
const PORTRAIT = '(orientation: portrait)'
// Cuánto puede crecer el texto del gráfico en una pantalla grande
const MAX_SCALE = 1.6

function usePortrait(active: boolean) {
  const [portrait, setPortrait] = useState(false)
  useEffect(() => {
    if (!active || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(PORTRAIT)
    setPortrait(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setPortrait(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [active])
  return active && portrait
}

/**
 * Caja de dibujo del gráfico. En tamaño normal es la base; ampliado se ajusta a la proporción real del SVG
 * para redibujar con más detalle horizontal en vez de estirar, y el texto crece como mucho MAX_SCALE veces.
 */
export function useChartBox(base: Box): [(el: SVGSVGElement | null) => void, Box] {
  const { expanded } = useChartFrame()
  const [el, setEl] = useState<SVGSVGElement | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  useEffect(() => {
    if (!expanded || !el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setSize({ width, height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [expanded, el])

  if (!expanded || !size) return [setEl, base]
  const scale = Math.min(MAX_SCALE, Math.max(1, size.height / base.height))
  return [setEl, { ...base, width: Math.round(size.width / scale), height: Math.round(size.height / scale) }]
}

interface Props {
  title: string
  titleId: string
  /** Selectores (período, métrica): en la vista ampliada van en la fila superior */
  controls?: ReactNode
  /** Falso mientras no hay gráfico que mostrar (cargando o con error) */
  canExpand?: boolean
  children: ReactNode
}

export function ExpandableChart({ title, titleId, controls, canExpand = true, children }: Props) {
  const [expanded, setExpanded] = useState(false)
  const rotated = usePortrait(expanded)
  const openBtn = useRef<HTMLButtonElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  // Entrada propia en el historial: el botón "atrás" del teléfono cierra la vista en lugar de salir de la pantalla
  const pushed = useRef(false)
  const wasExpanded = useRef(false)

  const open = () => {
    window.history.pushState({ ...window.history.state, chartFrame: true }, '')
    pushed.current = true
    setExpanded(true)
  }
  const close = useCallback(() => {
    if (pushed.current) window.history.back()
    else setExpanded(false)
  }, [])

  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return
      pushed.current = false
      setExpanded(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (expanded) {
      wasExpanded.current = true
      closeBtn.current?.focus()
    } else if (wasExpanded.current) {
      wasExpanded.current = false
      openBtn.current?.focus()
    }
  }, [expanded])

  useEffect(() => {
    if (!expanded) return
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [expanded, close])

  const className = ['chart-frame', expanded && 'chart-frame--expanded', rotated && 'chart-frame--rotated']
    .filter(Boolean)
    .join(' ')

  return (
    <FrameContext.Provider value={{ expanded, rotated }}>
      <div
        className={className}
        role={expanded ? 'dialog' : undefined}
        aria-modal={expanded ? true : undefined}
        aria-label={expanded ? title : undefined}
      >
        <div className="chart-frame__head">
          <h2 id={titleId} className="card__title chart-frame__title">{title}</h2>
          {expanded && controls && <div className="chart-frame__controls">{controls}</div>}
          {expanded ? (
            <button ref={closeBtn} type="button" className="chart-frame__btn" aria-label="Cerrar gráfico" onClick={close}>
              <LuX aria-hidden="true" />
            </button>
          ) : (
            canExpand && (
              <button ref={openBtn} type="button" className="chart-frame__btn" aria-label="Agrandar gráfico" onClick={open}>
                <LuMaximize2 aria-hidden="true" />
              </button>
            )
          )}
        </div>
        {!expanded && controls}
        <div className="chart-frame__body">{children}</div>
      </div>
    </FrameContext.Provider>
  )
}
