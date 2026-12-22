import type { ReactNode } from 'react'

const R = 46
const LENGTH = 2 * Math.PI * R

/**
 * A clock drawn as a ring that empties. Used where the time is read from two metres away: the
 * rest and the dynamic workouts. `frac` is what is left, 0–1.
 */
export function Ring({
  frac,
  color = 'var(--gold)',
  children,
  className,
  smoothMs = 250,
}: {
  frac: number
  color?: string
  children?: ReactNode
  className?: string
  /** How long the ring takes to reach each new value: the time between updates. */
  smoothMs?: number
}) {
  const f = Math.min(1, Math.max(0, frac))
  return (
    <div className={`relative aspect-square ${className ?? ''}`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--panel-3)" strokeWidth="3" />
        <circle
          cx="50"
          cy="50"
          r={R}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap={f > 0 ? 'round' : 'butt'}
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * (1 - f)}
          style={{ transition: `stroke-dashoffset ${smoothMs}ms linear, stroke 200ms` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}
