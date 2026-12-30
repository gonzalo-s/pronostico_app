import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { version } from '@/package.json'
import { VersionProvider, VersionSettings } from '@/components/VersionProvider'

const response = (build: string) => new Response(JSON.stringify({ build }), { status: 200 })

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('actualizaciones de la app', () => {
  it('muestra la versión instalada y confirma que está actualizada', async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'actual')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('actual')))
    render(<VersionProvider><VersionSettings /></VersionProvider>)
    expect(screen.getByText(`Versión ${version}`)).toBeInTheDocument()
    expect(await screen.findByText('La app está actualizada.')).toBeInTheDocument()
    expect(screen.queryByText(/Hay una nueva versión/)).not.toBeInTheDocument()
  })

  it('avisa cuando se publica otra compilación al buscar actualizaciones', async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'actual')
    const fetchMock = vi.fn().mockResolvedValueOnce(response('actual')).mockResolvedValue(response('nueva'))
    vi.stubGlobal('fetch', fetchMock)
    render(<VersionProvider><VersionSettings /></VersionProvider>)
    await screen.findByText('La app está actualizada.')
    fireEvent.click(screen.getByRole('button', { name: 'Buscar actualizaciones' }))
    expect(await screen.findByRole('button', { name: 'Actualizar ahora' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/version', { cache: 'no-store' })
  })

  it('indica que no pudo comprobar la versión y permite reintentar', async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'actual')
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(response('actual'))
    vi.stubGlobal('fetch', fetchMock)
    render(<VersionProvider><VersionSettings /></VersionProvider>)
    expect(await screen.findByText(/No se pudo comprobar/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Buscar actualizaciones' }))
    await waitFor(() => expect(screen.getByText('La app está actualizada.')).toBeInTheDocument())
  })
})
