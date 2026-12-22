import { clsx } from 'clsx'
import { Activity, Dumbbell, Home, LineChart, Menu } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { FROM_DOCK } from '@/app/navigation'
import { useTab } from './useTab'

const TABS = [
  { to: '/', label: 'Hoy', icon: Home },
  { to: '/train', label: 'Entrenar', icon: Dumbbell },
  { to: '/progress', label: 'Progreso', icon: LineChart },
  { to: '/body', label: 'Cuerpo', icon: Activity },
  { to: '/more', label: 'Más', icon: Menu },
] as const

/** Black dock; the active tab is the only gold thing in it, under a gold rule that slides to it. */
export function TabBar() {
  const { pathname } = useLocation()
  const active = useTab(TABS.findIndex(({ to }) => to === pathname))

  return (
    <nav
      aria-label="Principal"
      className="dock fixed inset-x-0 bottom-0 z-40 border-t border-line bg-black/85 pb-[max(env(safe-area-inset-bottom),8px)] backdrop-blur-xl"
    >
      <div className="mx-auto max-w-md px-2">
        <ul className="relative grid grid-cols-5 pt-1.5">
          <li
            aria-hidden
            className="slide-thumb absolute -top-px left-0 grid w-1/5 justify-items-center"
            style={{
              transform: `translateX(${Math.max(0, active) * 100}%)`,
              opacity: active < 0 ? 0 : 1,
            }}
          >
            <span className="h-[2px] w-7 bg-gold" />
          </li>
          {TABS.map(({ to, label, icon: Icon }, i) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                state={FROM_DOCK}
                className={clsx(
                  'press flex min-h-12 flex-col items-center justify-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] outline-none transition-colors duration-200 max-[360px]:text-[9.5px] max-[360px]:tracking-[0.02em] focus-visible:text-ink',
                  i === active ? 'text-signal' : 'text-muted hover:text-ink-2',
                )}
              >
                <Icon className="size-[21px]" strokeWidth={i === active ? 2.2 : 1.7} />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
