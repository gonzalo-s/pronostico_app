# Gráficos a pantalla completa (vista horizontal)

## Objetivo

Cada gráfico (Histórico, Altura de marea, Pronóstico del río) tiene un botón **Agrandar**. Al tocarlo, el gráfico
ocupa toda la pantalla en horizontal, como en las apps de cámaras, y mantiene todo lo que hace en tamaño normal.

## Enfoque

Capa a pantalla completa **girada 90° por CSS** cuando la pantalla está en vertical (`orientation: portrait`;
no se exige `hover: none`, que varios teléfonos no informan). Funciona igual en Android, iPhone y la PWA instalada (el manifest fija `orientation: portrait`), sin
depender de la Fullscreen API ni de `screen.orientation.lock`, que Safari en iPhone no soporta. Con el teléfono ya
horizontal o en escritorio, la capa ocupa la pantalla sin girar.

## Piezas

- `components/ui/ExpandableChart.tsx`: envuelve título, controles (períodos, métrica) y contenido del gráfico.
  - Normal: fila con el título de la tarjeta y el botón Agrandar; debajo, controles y contenido, como hoy.
  - Ampliado: el **mismo** nodo pasa a `position: fixed` (sin portal ni remount: se conservan el punto elegido, el
    período y la métrica). Fila superior con título, controles y botón Cerrar.
  - Cierra con el botón, Escape o el botón "atrás" (entrada en el historial). Bloquea el scroll del fondo y
    devuelve el foco al botón Agrandar.
  - Expone `{ expanded, rotated }` por contexto (`useChartFrame`).
- `lib/chartPick.ts`: `pointerFraction` (posición del toque a lo largo del eje X del gráfico, contemplando el giro)
  y `nearestIndex` (punto más cercano). Reemplaza el cálculo repetido en los tres gráficos.
- `useChartBox(base)`: en modo ampliado redimensiona el `viewBox` según el tamaño real del SVG (alto fijo, ancho
  proporcional), así el gráfico se redibuja con más detalle horizontal en lugar de estirarse y los textos mantienen
  su tamaño. En modo normal devuelve la caja base.

## Comportamiento ampliado

- Tocar y deslizar sigue mostrando el valor; con la capa girada, el eje X del gráfico corre a lo largo del eje
  vertical de la pantalla, y `touch-action: none` evita que el gesto haga scroll.
- Se mantienen selectores, lectura del punto, leyenda, aviso de crecida y estadísticas (en una fila compacta).
- Se ocultan las notas al pie del gráfico (párrafos `.muted`) para dejar lugar al dibujo.
- La lista de pleamares y bajamares observadas queda fuera de la vista ampliada.

## Tests

- `pointerFraction` / `nearestIndex`: normal, girado, fuera de rango.
- `ExpandableChart`: abre y cierra (botón, Escape, atrás), bloquea scroll, devuelve el foco, conserva el estado de
  los hijos.
- Pantallas: el botón Agrandar existe en Histórico, Marea y Río, y el toque en modo girado elige el punto correcto.
