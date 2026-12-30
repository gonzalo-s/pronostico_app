'use client'

import { useEffect, useState } from 'react'

const APP_URL = 'https://pronostico-sml.vercel.app/'

export function ShareApp() {
  const [message, setMessage] = useState('')
  const [canShare, setCanShare] = useState(false)
  useEffect(() => setCanShare(typeof navigator.share === 'function'), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(APP_URL)
      setMessage('Enlace copiado. Ya podés pegarlo en WhatsApp.')
    } catch {
      setMessage('No se pudo copiar. Seleccioná el enlace y copialo manualmente.')
    }
  }

  async function share() {
    try {
      await navigator.share({ title: 'Pronóstico SMN', text: 'Te comparto la app de pronóstico:', url: APP_URL })
      setMessage('')
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      setMessage('No se pudo compartir. Podés copiar el enlace.')
    }
  }

  return (
    <section className="card" aria-labelledby="share-title">
      <h2 id="share-title" className="card__title">Compartir la app</h2>
      <p>Enviá este enlace para que otras personas abran la app.</p>
      <label htmlFor="share-url" className="muted">Enlace de la app</label>
      <input id="share-url" className="search" readOnly value={APP_URL} onFocus={(event) => event.currentTarget.select()} />
      <div className="share-actions">
        <button className="settings-button" onClick={() => void copy()}>Copiar enlace</button>
        {canShare && (
          <button className="settings-button" onClick={() => void share()}>Compartir</button>
        )}
      </div>
      <p role="status" className="muted">{message}</p>
      <p className="muted">Para instalarla, abrí el enlace en el navegador y elegí «Instalar app» o «Agregar a pantalla de inicio» en su menú. En iPhone, usá Compartir en Safari y luego «Agregar a pantalla de inicio».</p>
    </section>
  )
}
