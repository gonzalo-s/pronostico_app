const SHELL = 'shell-v1'
const DATA = 'data-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(['/', '/manifest.webmanifest']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// Con red lenta o intermitente, una navegación no queda en blanco: pasado este tiempo se muestra la
// página guardada y la respuesta de la red, si llega, actualiza la caché para la próxima vez.
const NAV_TIMEOUT_MS = 4000

// Red primero. Con `timeoutMs`, si la red tarda más se responde con la caché (si hay algo guardado).
// La API no usa demora: la app ya muestra sus datos guardados y una caché del service worker
// presentada como respuesta nueva ocultaría que los datos son viejos.
async function networkFirst(event, request, cacheName, timeoutMs) {
  const network = fetch(request)
  // Se registra antes de cualquier await: guarda la respuesta aunque ya se haya respondido con la caché
  event.waitUntil(
    network
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          return caches.open(cacheName).then((cache) => cache.put(request, copy))
        }
      })
      .catch(() => {}),
  )
  const cache = await caches.open(cacheName)
  if (timeoutMs) {
    const late = new Promise((resolve) => setTimeout(resolve, timeoutMs, 'late'))
    const first = await Promise.race([network.catch(() => 'failed'), late])
    if (first !== 'late' && first !== 'failed') return first
    const hit = await cache.match(request)
    if (hit) return hit
    return network
  }
  try {
    return await network
  } catch (err) {
    const hit = await cache.match(request)
    if (hit) return hit
    throw err
  }
}

async function cacheFirst(event, request, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) event.waitUntil(cache.put(request, response.clone()).catch(() => {}))
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (url.pathname.startsWith('/api/smn/')) {
    event.respondWith(networkFirst(event, request, DATA))
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirst(event, request, SHELL, NAV_TIMEOUT_MS))
  } else if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(event, request, SHELL))
  }
})

// Solo íconos propios del sitio
const iconPath = (value, fallback) => (typeof value === 'string' && /^\/icons\/[\w-]+\.png$/.test(value) ? value : fallback)

// Alertas de crecida (push): el servidor envía { title, body, url, tag, icon, badge }
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = (event.data && event.data.json()) || {}
  } catch {
    // contenido ilegible: aviso genérico
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Pronóstico', {
      body: data.body || 'Abrí la app para ver el detalle.',
      tag: data.tag || 'crecida',
      renotify: true,
      icon: iconPath(data.icon, '/icons/icon-192.png'),
      badge: iconPath(data.badge, '/icons/badge-alert.png'),
      data: { url: typeof data.url === 'string' ? data.url : '/crecida' },
    }),
  )
})

// Al tocar la notificación: lleva una ventana abierta de la app a la página indicada (solo de este sitio)
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  let url = new URL('/crecida', self.location.origin).href
  try {
    const target = new URL((event.notification.data && event.notification.data.url) || '/crecida', self.location.origin)
    if (target.origin === self.location.origin) url = target.href
  } catch {
    // URL inválida: queda /crecida
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const win = windows.find((w) => 'focus' in w)
      if (!win) return self.clients.openWindow(url)
      const navigated = 'navigate' in win ? await win.navigate(url).catch(() => null) : null
      return (navigated || win).focus()
    }),
  )
})
