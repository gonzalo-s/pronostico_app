import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ExpandableChart, useChartBox, useChartFrame } from '@/components/ui/ExpandableChart'
import { mockPortrait } from './helpers'

function Counter() {
  const [n, setN] = useState(0)
  return <button onClick={() => setN(n + 1)}>Contador {n}</button>
}

function FrameProbe() {
  const { expanded, rotated } = useChartFrame()
  return <p data-testid="probe">{`${expanded ? 'ampliado' : 'normal'} ${rotated ? 'girado' : 'derecho'}`}</p>
}

const BASE = { width: 340, height: 190, padLeft: 62, padRight: 12, padTop: 10, padBottom: 24 }
function BoxProbe() {
  const [ref, box] = useChartBox(BASE)
  return <svg ref={ref} data-testid="svg" viewBox={`0 0 ${box.width} ${box.height}`} />
}

const setup = (ui = <Counter />, props: Partial<Parameters<typeof ExpandableChart>[0]> = {}) =>
  render(
    <ExpandableChart title="Altura de marea" titleId="t" controls={<span>controles</span>} {...props}>
      {ui}
    </ExpandableChart>,
  )

describe('ExpandableChart', () => {
  it('muestra el título, los controles, el contenido y el botón Agrandar', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Altura de marea' })).toHaveAttribute('id', 't')
    expect(screen.getByText('controles')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Contador/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agrandar gráfico' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sin canExpand no ofrece agrandar', () => {
    setup(<Counter />, { canExpand: false })
    expect(screen.queryByRole('button', { name: 'Agrandar gráfico' })).toBeNull()
  })

  it('al agrandar pasa a pantalla completa, bloquea el scroll y lleva el foco a Cerrar', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    expect(screen.getByRole('dialog', { name: 'Altura de marea' })).toHaveClass('chart-frame--expanded')
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByRole('button', { name: 'Cerrar gráfico' })).toHaveFocus()
  })

  it('conserva el estado del contenido al agrandar y al cerrar', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Contador 0' }))
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    expect(screen.getByRole('button', { name: 'Contador 1' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: 'Contador 1' })).toBeInTheDocument()
  })

  it('Escape cierra, restaura el scroll y devuelve el foco a Agrandar', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.body.style.overflow).toBe('')
    expect(screen.getByRole('button', { name: 'Agrandar gráfico' })).toHaveFocus()
  })

  it('el botón Cerrar cierra', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar gráfico' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('el botón "atrás" del teléfono cierra sin salir de la pantalla', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    expect(window.history.state).toMatchObject({ chartFrame: true })
    act(() => window.history.back())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('con el teléfono en vertical gira la vista ampliada', async () => {
    mockPortrait(true)
    setup(<FrameProbe />)
    expect(screen.getByTestId('probe')).toHaveTextContent('normal derecho')
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    expect(screen.getByRole('dialog')).toHaveClass('chart-frame--rotated')
    expect(screen.getByTestId('probe')).toHaveTextContent('ampliado girado')
  })

  it('gira con la pantalla en vertical aunque el navegador informe un puntero con hover', async () => {
    // Algunos teléfonos (y la vista de celular del navegador) no informan "hover: none"
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.split(' and ').every((f) => f === '(orientation: portrait)'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    setup(<FrameProbe />)
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    expect(screen.getByRole('dialog')).toHaveClass('chart-frame--rotated')
  })

  it('con el teléfono horizontal o en escritorio no gira', async () => {
    mockPortrait(false)
    setup(<FrameProbe />)
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    expect(screen.getByRole('dialog')).not.toHaveClass('chart-frame--rotated')
    expect(screen.getByTestId('probe')).toHaveTextContent('ampliado derecho')
  })
})

describe('useChartBox', () => {
  it('en tamaño normal usa la caja base', () => {
    setup(<BoxProbe />)
    expect(screen.getByTestId('svg')).toHaveAttribute('viewBox', '0 0 340 190')
  })

  it('ampliado ajusta el viewBox a la proporción del lugar disponible, sin agrandar de más el texto', async () => {
    let notify: ResizeObserverCallback = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          notify = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    setup(<BoxProbe />)
    await userEvent.click(screen.getByRole('button', { name: 'Agrandar gráfico' }))
    const resize = (width: number, height: number) =>
      act(() => notify([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver))
    // Teléfono horizontal: casi el mismo alto, mucho más ancho
    resize(760, 190)
    expect(screen.getByTestId('svg')).toHaveAttribute('viewBox', '0 0 760 190')
    // Pantalla grande: el texto crece como mucho 1,6 veces
    resize(1600, 800)
    expect(screen.getByTestId('svg')).toHaveAttribute('viewBox', '0 0 1000 500')
  })
})
