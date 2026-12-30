import { QueryClient, useQuery } from '@tanstack/react-query'
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Providers } from '@/components/Providers'
import { PERSIST_KEY, persistOptions } from '@/lib/queryPersistence'

afterEach(() => localStorage.clear())

async function seed(buster: string, key: unknown[], data: unknown) {
  const client = new QueryClient()
  client.setQueryData(key, data)
  await persistQueryClientSave({ queryClient: client, ...persistOptions(buster) })
}

describe('persistencia de consultas', () => {
  it('guarda y restaura los datos en localStorage', async () => {
    await seed('b1', ['stations'], { data: [1, 2] })
    expect(localStorage.getItem(PERSIST_KEY)).toContain('stations')
    const restored = new QueryClient()
    await persistQueryClientRestore({ queryClient: restored, ...persistOptions('b1') })
    expect(restored.getQueryData(['stations'])).toEqual({ data: [1, 2] })
  })

  it('descarta lo guardado por otra versión de la app', async () => {
    await seed('vieja', ['stations'], { data: [1] })
    const restored = new QueryClient()
    await persistQueryClientRestore({ queryClient: restored, ...persistOptions('nueva') })
    expect(restored.getQueryData(['stations'])).toBeUndefined()
  })

  it('sin localStorage no falla', async () => {
    const client = new QueryClient()
    client.setQueryData(['x'], 1)
    await expect(persistQueryClientSave({ queryClient: client, ...persistOptions('b', null) })).resolves.toBeUndefined()
  })

  it('Providers muestra los datos guardados mientras la red no responde', async () => {
    await seed(process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev', ['demo'], 'dato guardado')
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    function Demo() {
      const q = useQuery({ queryKey: ['demo'], queryFn: () => fetch('/x').then(() => 'nuevo') })
      return <p>{q.data ?? 'cargando'}</p>
    }
    render(<Providers><Demo /></Providers>)
    expect(await screen.findByText('dato guardado')).toBeInTheDocument()
  })
})
