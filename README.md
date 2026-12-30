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

Las alertas push usan variables propias: ver [Alertas de crecida → Configuración](#configuración). Sin ellas, la app funciona igual y las alertas quedan ocultas.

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

Notificaciones en el teléfono sobre San Fernando, Tigre y Victoria. Se activan desde **Ajustes → Alertas de crecida**; cada teléfono elige qué quiere recibir.

### Qué avisa

| Aviso | Cuándo | Ícono | Abre |
|---|---|---|---|
| **Posible crecida: {nivel}** | La evaluación de Crecida sube a **Moderado** o más (y otra vez si sube a un nivel mayor) | alerta roja | Crecida |
| **Crecida: bajó a {nivel}** | Quedó por debajo de Moderado **y** pasaron al menos 12 h del último aviso de suba | tilde verde | Crecida |
| **Río sobre tu umbral: X m** | La altura **medida** del río en San Fernando (INA) llega al umbral elegido | flecha arriba naranja | Mareas |
| **Río bajo tu umbral: X m** | La altura medida queda **10 cm** por debajo del umbral | flecha abajo azul | Mareas |

Preferencias por teléfono (`lib/pushPrefs.ts`): «Evaluación de crecida (incluye pronóstico)» (activada por defecto) y «Mi umbral del río» (altura en m, «cuando sube» y/o «cuando baja»; desactivado por defecto). Se guardan con la suscripción en el servidor y en el teléfono (`localStorage`, `pronostico:pushPrefs`).

### Cómo se decide

- **Nivel** (`evaluateFlood` en `lib/flood.ts`, la misma lógica que la pantalla Crecida): severidad base por marea y río, más agravantes (sudestada, lluvia, Paraná aguas arriba). Los umbrales son provisorios.
- **Previsto / medido:** cada señal activa guarda su `evidence`; el aviso las separa. Ej.: «Previsto: río hasta 3,90 m el 31/12, 01:00 (banda alta del modelo). Medido: Paraná alto en Rosario y Zárate.»

  | Fuente | Medido | Previsto |
  |---|---|---|
  | Marea (SHN) | Lectura del mareógrafo (< 6 h) | Pleamar en 24 h + 0,25 m de margen |
  | Río (INA) | Altura actual vs. alerta/evacuación | Banda alta (p95) del modelo |
  | Sudestada (SMN) | ≥ 6 h de viento SE ≥ 20 km/h | ≥ 12 h previstas en 48 h |
  | Lluvia (SMN) | — | ≥ 20 mm/24 h o ≥ 50 mm/72 h |
  | Paraná aguas arriba (INA) | Escalas sobre el p90 del día | — |

- **Sin repeticiones** (`decideLevel` en `lib/pushAlert.ts`): el estado guarda el último aviso enviado. Mismo nivel o menor (pero Moderado+) → nada. Nivel mayor → aviso inmediato. «Bajó» espera 12 h desde el último aviso de suba, así un pronóstico que oscila no manda suba/bajó/suba. Sin datos → nada (una fuente caída no es una mejora).
- **Umbral propio** (`crossThreshold`): solo con la altura **medida** del INA (lectura de < 6 h), nunca con el pronóstico. Por teléfono se guarda de qué lado quedó la última lectura; al guardar un umbral nuevo se reinicia (si el río ya está arriba, avisa en el siguiente chequeo).

### Cómo funciona

```
Teléfono ──POST /api/push/subscribe──▶ Upstash Redis (suscripción + preferencias)
cron-job.org (:07, :37) ──────┐
GitHub Actions (c/6 h, :07) ──┤
Vercel Schedules (c/6 h, :37) ┴─GET /api/push/check (Bearer CRON_SECRET)
        └─▶ API /v1 (mismas fuentes que Crecida) ─▶ evaluateFlood + umbrales ─▶ Web Push ─▶ service worker ─▶ notificación
```

- `POST /api/push/subscribe` — cuerpo `{ subscription, prefs }` (también acepta solo la suscripción: versión anterior de la app). Alta o actualización. 201 ok; 400 suscripción o preferencias inválidas; 503 sin configurar o cupo lleno (1000). Solo admite servicios de push de navegadores (FCM, Mozilla, Apple, Windows), para que el servidor no pueda usarse para llamar URLs arbitrarias.
- `DELETE /api/push/subscribe` — cuerpo `{ endpoint }`. 204.
- `GET /api/push/check` — exige `Authorization: Bearer <CRON_SECRET>` (401 si no; 503 si falta configuración). Responde `{ previous, level, alert, threshold, sent, removed, failed }`, o `{ skipped: true }` si otro chequeo está en curso. Borra las suscripciones que el navegador dio de baja (404/410).
- **Service worker** (`public/sw.js`): eventos `push` y `notificationclick`; solo acepta íconos `/icons/*.png` y URLs del propio sitio.

### Programación

- **cron-job.org** (principal, configurado fuera del repo): `GET /api/push/check` con `Authorization: Bearer <CRON_SECRET>`, minutos 7 y 37 (UTC), dos minutos después de la ingesta de la API (:05 y :35). Así el chequeo cae en la misma ventana en que la base de datos (Neon) ya está despierta por la ingesta: cada despertar la deja encendida ~5 min y el plan gratis tiene un cupo mensual de horas.
- **GitHub Actions** (`.github/workflows/flood-alerts.yml`, respaldo): cada 6 h al minuto 7 (00:07, 06:07, … UTC), gratis en repo público. Cada corrida que cae fuera de la ventana de la ingesta despierta la base 5 min, por eso los respaldos son espaciados. GitHub puede demorar u omitir corridas, y desactiva los workflows programados tras 60 días sin actividad en el repo (reactivar desde Actions).
- **Vercel Schedules** (`vercel.json`, respaldo): cada 6 h al minuto 37 (03:37, 09:37, … UTC), intercalado con GitHub. En beta; en Hobby, hasta 15 min de demora y 5000 corridas/mes (se usan ~120). Vercel envía el `CRON_SECRET` solo. Las previews también lo ejecutan, pero sin `CRON_SECRET` responden 503 sin hacer nada.
- **Candado** (`push:lock`, vence a los 2 min): si coinciden dos chequeos, el segundo no hace nada; evita avisos duplicados.

### Datos en Redis

| Clave | Contenido |
|---|---|
| `push:subs` | Hash: endpoint → `{ sub, prefs, side }` (JSON). Las entradas del formato anterior (solo `sub`) se leen con las preferencias por defecto. |
| `push:levelState` | Último aviso de nivel: `{ kind: 'rise' \| 'clear', level, at }`. Reemplaza a `push:level` (se migra solo). |
| `push:lock` | Candado del chequeo. |

### Configuración

| Variable (Vercel, Production) | Contenido |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Clave VAPID pública. Variable común (no Sensitive): el navegador la necesita y se incluye al compilar. |
| `VAPID_PRIVATE_KEY` | Clave VAPID privada (Sensitive, solo servidor) |
| `VAPID_SUBJECT` | Opcional: `mailto:` o URL de contacto; por defecto la URL de la app |
| `CRON_SECRET` | Secreto compartido (Sensitive). El mismo valor como secret `CRON_SECRET` del repo en GitHub. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Los crea la integración Upstash for Redis de Vercel (también sirven `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) |

Puesta en marcha: crear Upstash for Redis desde Vercel → Storage y conectarla al proyecto; `npx web-push generate-vapid-keys` y cargar las dos claves (generarlas **una sola vez**: otras claves invalidan las suscripciones existentes); generar `CRON_SECRET` (`openssl rand -hex 32`) y cargarlo en Vercel y en GitHub; **redeployar** (las variables nuevas solo aplican a deploys nuevos). Mientras falte configuración, la tarjeta de Ajustes no aparece y el chequeo responde 503.

### Operación y pruebas

- **Probar a mano:** Actions → «Alertas de crecida» → Run workflow; el log muestra la respuesta del chequeo.
- **Logs** (Vercel → Logs, ruta `/api/push/check`): `alertas: nivel 3 → 3, aviso no, umbral 0, enviados 0`.
- **Reenviar el aviso de nivel** (para probar): borrar `push:levelState` en Vercel → Storage → Browser; el siguiente chequeo lo trata como nuevo.
- **Ver suscripciones:** `push:subs` en el mismo Browser.
- **Íconos:** `node scripts/make-notification-icons.mjs` regenera `public/icons/notify-*.png` (color) y `badge-*.png` (monocromo, barra de estado de Android).
- **iPhone:** las notificaciones web solo funcionan con la app instalada en la pantalla de inicio.

## Frescura de los datos

Un dato nuevo pasa por varias capas antes de verse o de generar un aviso:

| Capa | Demora máxima | Dónde |
|---|---|---|
| Publicación de la fuente | INA: pocas veces por día · SMN: ~1 h · SHN: minutos (hoy caído) | — |
| Ingesta de la API | cada 30 min (minutos 5 y 35, cron-job.org) + respaldos | repo `pronostico_api` |
| Caché del proxy | hasta el minuto 8 o 38, justo después de la próxima ingesta, también para los 404 (sin servir la anterior mientras se renueva); mínimo 30 s. Entre ingestas los datos no cambian, y así la app no despierta la base de datos | `lib/cacheWindow.ts`, `app/api/smn/[...path]/route.ts` |
| App abierta | se vuelve a pedir a los minutos 8:30 y 38:30 (+ hasta 30 s al azar) con la pantalla visible, una vez por ingesta; si estaba oculta, al volver. No hay "tirar para actualizar": antes del próximo refresco no hay datos nuevos | `lib/liveRefresh.ts`, `components/LiveRefresh.tsx` |
| Alertas | chequeo a los minutos 7 y 37, después de cada ingesta (cron-job.org); respaldos cada 6 h | cron-job.org, `vercel.json`, workflow |

**Por qué el refresco va alineado al reloj y no "cada N minutos":** la base de datos de la API (Neon, plan gratis) se apaga a los 5 min sin uso y tiene un cupo mensual de horas encendida. La ingesta (:05/:35) y el chequeo push (:07/:37) la despiertan; la caché del proxy vence a los :08/:38. Si cada teléfono refrescara cada 5 min desde que abrió la app, el primer pedido después de :08 podía llegar hasta las :13 y estirar la base hasta las :18 (o, con pocos usuarios repartidos, despertarla de nuevo). Con todos refrescando a los :08:30-:09:00, la renovación de la caché cae siempre dentro de la ventana en que la base ya está despierta y el consumo no depende de cuántos usuarios haya; además hay ~6 veces menos pedidos a Vercel (que en Hobby pausa la función hasta 30 días si se pasa del límite). Los 404 también se cachean: el pronóstico de marea del SHN responde 404 desde diciembre de 2026 y, sin caché, cada refresco llegaba a la base.

El cuello de botella es la ingesta de la API (cada 30 min). El chequeo de alertas corre 2 minutos después de cada ingesta, así las alertas salen poco después del dato nuevo y la base de datos se despierta una sola vez por ventana. Si cambia el horario de la ingesta, cambiar también el del chequeo en cron-job.org y `FRESH_DATA_MINUTES` en `lib/cacheWindow.ts`.

## Despliegue (Vercel)

Crear un proyecto en Vercel apuntando a este repo, con `main` como rama de producción y el dominio de producción asignado. Definir `SMN_API_URL` y `SMN_API_KEY` en las variables de entorno de **Production** (solo servidor, nunca `NEXT_PUBLIC_`). Opcional: desactivar los previews de ramas distintas de `main` en Settings → Git, ya que `dev` se prueba en local.

## Estado y próximos pasos

**Estado:** publicada en Vercel (`https://pronostico-sml.vercel.app/`), verificada contra la API real. Pantallas: Clima (con próximas 24 h), Histórico, Mareas (marea y río con pronóstico del INA), Crecida (evaluación con fuentes y antigüedad) y Ajustes (alertas push, versión, compartir). Datos guardados en el teléfono para abrir al instante, actualización automática una vez por ingesta de la API (cada 30 min) y alertas push con umbral propio. CI en cada PR. Repo: `gonzalo-s/pronostico_app` (público; nunca commitear claves).

**Pendiente, en orden:**

1. Probar en el celular: íconos, flecha y viento SE en rojo, el botón de ubicación (el permiso se pide solo al tocarlo) y la pestaña Histórico.
2. Generar `test/fixtures/nearest.json` y uno de `history` con la API real (`npm run refresh-fixtures`; en PowerShell: `$env:SMN_API_URL = '...'` y `$env:SMN_API_KEY = '...'` antes) y sumar un test de contrato en `test/api.test.ts` que lo valide con `nearestStationResponse`. Los fixtures `*-nulls` son manuales y el script no los toca.
3. Siguiente funcionalidad (a elegir): búsqueda/favoritas, estado de las fuentes (`/health`). El pronóstico no trae tormenta ni chubascos; esos íconos solo existen para el cielo actual.

**Mejoras menores identificadas (no bloqueantes):**

- Service worker: sin fallback ante 5xx o timeout del upstream; caché de `/icons` y de chunks viejos sin versionado.
- Accesibilidad: la pantalla Clima no tiene `h1`.
- La etiqueta "Sensación" no aclara que `feels_like_c` no está documentado por el SMN.
- Lista de estaciones vacía: no muestra mensaje.
- `refresh-fixtures` sin timeout ni verificación de https; `titleCase` no trata apóstrofes; algunos tests de borde son finos.
- Caché pública del proxy ante un 200 que no sea JSON.

## Limitaciones conocidas

- El proxy es público (sin autenticación de usuario): cualquiera puede consultar las 3 rutas permitidas a través de él. Los datos son públicos (SMN), pero el consumo cuenta contra el rate limit de la API; si hace falta, agregar rate limiting al proxy.
- `feels_like_c` (sensación) y la ventana de `precip_mm` por paso (1 h vs 3 h) no están documentados por el SMN; la UI no promete acumulados exactos.
- Offline: se muestran las últimas respuestas guardadas por el service worker; sin una primera visita online no hay datos.
- El service worker es mínimo: `/api/smn/*` y las navegaciones son network-first (solo recurren a la caché cuando la petición de red falla) y `/_next/static/*` e `/icons/*` son cache-first; las entradas de caché de `/icons/*` y de chunks antiguos de `/_next/static/*` no tienen versionado ni se limpian.
