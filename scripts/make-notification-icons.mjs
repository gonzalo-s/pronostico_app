// Íconos de las notificaciones: `badge-*` (barra de estado de Android: monocromo, solo cuenta la
// transparencia) y `notify-*` (ícono grande, en color). Trazos de Lucide (ISC).
import sharp from 'sharp'

const GLYPHS = {
  alert: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4', 'M12 17h.01'],
  clear: ['M20 6 9 17l-5-5'],
  up: ['m5 12 7-7 7 7', 'M12 19V5'],
  down: ['M12 5v14', 'm19 12-7 7-7-7'],
}
const COLORS = { alert: '#c62828', clear: '#2e7d32', up: '#e65100', down: '#0b3d91' }

const paths = (name, width) =>
  GLYPHS[name].map((d) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')

for (const name of Object.keys(GLYPHS)) {
  const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96">${paths(name, 2.5)}</svg>`
  await sharp(Buffer.from(badge)).png().toFile(`public/icons/badge-${name}.png`)
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 36 36" width="192" height="192">
    <circle cx="12" cy="12" r="18" fill="${COLORS[name]}"/>${paths(name, 2.2)}</svg>`
  await sharp(Buffer.from(icon)).png().toFile(`public/icons/notify-${name}.png`)
}
console.log('Íconos de notificación generados en public/icons')
