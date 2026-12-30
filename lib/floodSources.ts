// Fuentes fijas de la zona de Tigre, San Fernando y Victoria. Las usan las pantallas y el chequeo
// de alertas del servidor: un solo lugar para que evalúen lo mismo.

/** Mareógrafo del SHN de San Fernando */
export const TIDE_STATION_ID = 2

/** Escala del río que representa la zona */
export const RIVER_STATION_NAME = 'San Fernando'

/** Escalas del Paraná aguas arriba: indican si llega un pulso de caudal al Delta */
export const UPSTREAM_NAMES = ['Rosario', 'Zárate', 'Campana', 'Escobar'] as const
