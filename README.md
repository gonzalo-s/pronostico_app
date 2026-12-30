# Pronóstico App

PWA mobile-first que muestra clima actual y pronóstico a 5 días con datos abiertos del SMN (Argentina). Consume la API del repo `pronostico` a través de un proxy server-side, de modo que la `X-API-Key` nunca llega al navegador.

**Datos: Servicio Meteorológico Nacional (SMN), datos abiertos.** El pronóstico proviene de un modelo numérico y puede diferir del oficial del SMN.

## Contexto del proyecto

- **API:** repo `pronostico` (Hono + Postgres/Neon en Vercel), local en `workspace/pronostico`. URL de producción: `https://pronosticoapi-api-ten.vercel.app` (`/v1/health` es público y muestra la última ingesta por fuente). La ingesta corre desde GitHub Actions cada 2 h (minuto 17 UTC; GitHub puede demorar u omitir corridas) con un cron diario de respaldo en Vercel.
- **Decisiones (v1):** PWA con Next.js; proxy server-side para que la clave no llegue al navegador; alcance = clima actual + pronóstico 5 días; selector de estación que recuerda la última (default Buenos Aires); horas en ART (UTC-3 fijo); valores nulos como "—"; aviso de datos desactualizados si `updated_at` tiene más de 6 h.
- **Fuera de la v1 (estructura ya preparada, sin implementar):** histórico, geolocalización (la API ya tiene `/stations/nearest`), búsqueda/favoritas, notificaciones. Los esquemas de `history` y `nearest` ya están en `lib/schemas.ts`.
- **Diseño y plan:** `docs/superpowers/specs/2026-11-02-pronostico-app-design.md` y `docs/superpowers/plans/2026-11-02-pronostico-app-v1.md`.
- **Estaciones:** el SMN no tiene estación en cada localidad; se elige la más cercana. Ejemplo: para Tigre, "San Fernando Aero" (SADF).

## Variables de entorno

| Variable | Contenido |
|---|---|
| `SMN_API_URL` | URL base de la API, sin barra final |
| `SMN_API_KEY` | Clave para `X-API-Key` (solo servidor) |

Para desarrollo local, crear `.env.local` (ignorado por git) con ambas. Nunca versionar ni imprimir la clave. Ver `.env.example`.

## Desarrollo

```bash
npm install
npm run dev         # http://localhost:3000
npm test
npm run typecheck
npm run build && npm start   # el service worker solo se registra en producción
```

## Pruebas en el navegador (agent-browser)

`agent-browser` (devDependency) maneja un Chrome real para pruebas manuales o guiadas por un agente. Una sola vez: `npx agent-browser install` (descarga Chrome). Con `npm run dev` o `npm start` corriendo:

```bash
npx agent-browser open http://localhost:3000
npx agent-browser set viewport 375 812  # viewport móvil de referencia
npx agent-browser snapshot -i           # elementos interactivos con refs (@e1, ...)
npx agent-browser screenshot mobile.png
npx agent-browser close
```

También sirve contra producción (pasar la URL del dominio). Guía completa: `npx agent-browser skills get core`. No guardar capturas con datos sensibles en el repo.

## Flujo dev → prod

- `main` es producción (Vercel, con el dominio de producción). `dev` es solo de trabajo local: se prueba con `npm run dev`, sin dominio propio. Ambos usan la misma API.
- Se trabaja en `dev` y se prueba en local.
- Con todo ok en local (`npm test`, `npm run typecheck`, revisión en viewport móvil), PR `dev` → `main`; al mergear, Vercel despliega producción.
- No se pushea directo a `main`.
- CI (GitHub Actions, `.github/workflows/ci.yml`): cada PR a `main` y cada push a `dev` corren `typecheck`, `test` y `build` con la versión de Node de `.nvmrc`. Se mergea solo con el check en verde.

## Estructura

- `app/api/smn/[...path]`: proxy con lista blanca (`lib/proxyAllowlist.ts`). Una línea por ruta nueva.
- `lib/schemas.ts`: contrato con la API (zod). Cada respuesta se valida; si no cumple, la UI muestra "Respuesta inesperada de la API".
- `features/weather`: pantalla v1. Funciones futuras (`history`, `geolocation`, `stations-search`) entran como `features/<nombre>` con su ruta y una entrada en `lib/navigation.ts` (con 2 o más pestañas aparece la barra inferior).
- `public/sw.js`: service worker: `/api/smn/*` y las navegaciones son network-first (caché solo si falla la petición); `/_next/static/*` y `/icons/*` son cache-first.

## Contrato con la API

La API (`/v1`) es la dueña del contrato; esta app solo consume `/v1`. Para refrescar los fixtures desde la API en vivo (también valida el contrato), en tu terminal:

```bash
SMN_API_URL="<url de la API>" SMN_API_KEY="<tu clave>" npm run refresh-fixtures
```

Revisar el diff de `test/fixtures` antes de commitear. Si un test de contrato falla, la API cambió.

## Alertas de crecida (push)

Cada teléfono elige en Ajustes qué avisos quiere (se guardan con su suscripción):

- **Evaluación de crecida (incluye pronóstico):** avisa cuando la evaluación de la pantalla Crecida sube a **Moderado** o más, y de nuevo si sube a un nivel mayor. El "bajó" se envía recién cuando el nivel queda por debajo de Moderado y pasaron al menos 12 h del último aviso de suba, para no repetir avisos si el pronóstico oscila (`decideLevel` en `lib/pushAlert.ts`). El texto separa lo **previsto** de lo **medido** (`evidence` de cada señal en `lib/flood.ts`).
- **Mi umbral del río (San Fernando, INA):** solo con la altura **medida** (lectura de menos de 6 h). Avisa al cruzar el umbral hacia arriba y/o hacia abajo, según lo elegido; para "bajó" tiene que quedar 10 cm por debajo (`crossThreshold`).

Cada tipo de aviso tiene su ícono (`public/icons/notify-*.png` en color y `badge-*.png` monocromo para la barra de estado; se generan con `node scripts/make-notification-icons.mjs`).

Dos programadores llaman cada 30 min a `GET /api/push/check`: un workflow de GitHub Actions (`.github/workflows/flood-alerts.yml`, minutos 7 y 37) y, como respaldo, Vercel Schedules (`vercel.json`, minutos 22 y 52; beta, en Hobby con hasta 15 min de demora y 5000 corridas por mes). Un candado en Redis (`push:lock`) evita que dos chequeos simultáneos dupliquen avisos. El endpoint se llama con `Authorization: Bearer <CRON_SECRET>` (Vercel lo envía solo); ese endpoint evalúa con las mismas fuentes que la pantalla (`lib/server/floodCheck.ts`) y envía con Web Push (`lib/server/pushCheck.ts`). Las suscripciones, sus preferencias y el último aviso viven en Upstash Redis (`lib/server/pushStore.ts`, tope de 1000). Solo se aceptan suscripciones de los servicios de push de los navegadores (`lib/server/pushSubscription.ts`).

Mientras falte configuración, la tarjeta de Ajustes no aparece y el workflow se omite.

| Variable (Vercel, Production) | Contenido |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Clave VAPID pública (se incluye en la app al compilar) |
| `VAPID_PRIVATE_KEY` | Clave VAPID privada (solo servidor) |
| `VAPID_SUBJECT` | Opcional: `mailto:` o URL de contacto; por defecto la URL de la app |
| `CRON_SECRET` | Secreto compartido con el workflow (también como secret `CRON_SECRET` del repo en GitHub) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Los crea la integración de Upstash for Redis en Vercel (también sirven `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) |

Puesta en marcha (una vez): crear la base Upstash for Redis desde Vercel → Storage/Marketplace y conectarla al proyecto; generar las claves con `npx web-push generate-vapid-keys` y cargarlas en Vercel; generar un secreto (`openssl rand -hex 32`) y cargarlo como `CRON_SECRET` en Vercel y en GitHub (Settings → Secrets and variables → Actions); redeployar. Probar con "Run workflow" en la pestaña Actions. En iPhone las alertas solo funcionan con la app instalada en la pantalla de inicio. GitHub desactiva los workflows programados de repos públicos tras 60 días sin actividad: si pasa, reactivarlo desde Actions.

## Despliegue (Vercel)

Crear un proyecto en Vercel apuntando a este repo, con `main` como rama de producción y el dominio de producción asignado. Definir `SMN_API_URL` y `SMN_API_KEY` en las variables de entorno de **Production** (solo servidor, nunca `NEXT_PUBLIC_`). Opcional: desactivar los previews de ramas distintas de `main` en Settings → Git, ya que `dev` se prueba en local.

## Estado y próximos pasos

**Estado:** v1 publicada en Vercel (`https://pronostico-sml.vercel.app/`) y verificada contra la API real. Incluye íconos del clima, viento con flecha (norte arriba) y el sudeste en rojo, íconos de lluvia por cantidad, altitud y distancia de la estación, botón "Usar mi ubicación" (`/stations/nearest`) y pestaña Histórico (gráfico por período y métrica); 259 tests, `typecheck` y `build` ok. Repo: `gonzalo-s/pronostico_app` (público; nunca commitear claves).

**Pendiente, en orden:**

1. Probar en el celular: íconos, flecha y viento SE en rojo, el botón de ubicación (el permiso se pide solo al tocarlo) y la pestaña Histórico.
2. Generar `test/fixtures/nearest.json` y uno de `history` con la API real (`npm run refresh-fixtures`; en PowerShell: `$env:SMN_API_URL = '...'` y `$env:SMN_API_KEY = '...'` antes) y sumar un test de contrato en `test/api.test.ts` que lo valide con `nearestStationResponse`. Los fixtures `*-nulls` son manuales y el script no los toca.
3. Siguiente funcionalidad (a elegir): búsqueda/favoritas, estado de las fuentes (`/health`). El pronóstico no trae tormenta ni chubascos; esos íconos solo existen para el cielo actual.

**Mejoras menores identificadas (no bloqueantes):**

- Service worker: sin fallback ante 5xx o timeout del upstream; caché de `/icons` y de chunks viejos sin versionado.
- Accesibilidad: `BottomSheet` sin trampa de foco; no hay `h1`.
- La etiqueta "Sensación" no aclara que `feels_like_c` no está documentado por el SMN.
- Lista de estaciones vacía: no muestra mensaje.
- `refresh-fixtures` sin timeout ni verificación de https; `titleCase` no trata apóstrofes; algunos tests de borde son finos.
- Caché pública del proxy ante un 200 que no sea JSON.

## Limitaciones conocidas

- El proxy es público (sin autenticación de usuario): cualquiera puede consultar las 3 rutas permitidas a través de él. Los datos son públicos (SMN), pero el consumo cuenta contra el rate limit de la API; si hace falta, agregar rate limiting al proxy.
- `feels_like_c` (sensación) y la ventana de `precip_mm` por paso (1 h vs 3 h) no están documentados por el SMN; la UI no promete acumulados exactos.
- Offline: se muestran las últimas respuestas guardadas por el service worker; sin una primera visita online no hay datos.
- El service worker es mínimo: `/api/smn/*` y las navegaciones son network-first (solo recurren a la caché cuando la petición de red falla) y `/_next/static/*` e `/icons/*` son cache-first; las entradas de caché de `/icons/*` y de chunks antiguos de `/_next/static/*` no tienen versionado ni se limpian.
