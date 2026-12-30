'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { IconType } from 'react-icons'
import { LuChartLine, LuCloudSun, LuSettings, LuTriangleAlert, LuWaves } from 'react-icons/lu'
import { TABS, type Tab } from '@/lib/navigation'

const ICONS: Record<string, IconType> = {
  '/': LuCloudSun,
  '/history': LuChartLine,
  '/tides': LuWaves,
  '/crecida': LuTriangleAlert,
  '/ajustes': LuSettings,
}
// Pestañas que muestran solo el ícono (el nombre queda en aria-label)
const ICON_ONLY = new Set(['/ajustes'])

export function BottomNav({ tabs = TABS }: { tabs?: readonly Tab[] }) {
  const pathname = usePathname()
  if (tabs.length < 2) return null
  return (
    <nav aria-label="Principal" className="bottomnav">
      {tabs.map((t) => {
        const Icon = ICONS[t.href]
        return (
          <Link key={t.href} href={t.href} aria-label={t.label} aria-current={pathname === t.href ? 'page' : undefined}>
            {Icon && <Icon aria-hidden="true" size={22} />}
            {!ICON_ONLY.has(t.href) && <span className="bottomnav__label">{t.label}</span>}
          </Link>
        )
      })}
    </nav>
  )
}
