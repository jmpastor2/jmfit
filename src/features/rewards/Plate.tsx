import { clsx } from 'clsx'

/** Cast iron, steel, and four golds, each hotter than the one before. */
const TONES = [
  { body: '#2b2926', rim: '#4d4943', ink: '#d6d0c3' },
  { body: '#3a4047', rim: '#76808b', ink: '#eef1f3' },
  { body: '#55431f', rim: '#8c7140', ink: '#f3e6c4' },
  { body: '#8c7140', rim: '#c9a55c', ink: '#fff8e6' },
  { body: '#c9a55c', rim: '#f0dcab', ink: '#0a0a0a' },
  { body: '#f3e3b8', rim: '#ffffff', ink: '#0a0a0a' },
] as const

const compact = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n))

/** A medal is a weight plate with its number cast in: the heavier the tier, the hotter the metal. */
export function Plate({
  tier,
  value,
  unit,
  className,
}: {
  /** Tier won, from 0; null for one still to win. */
  tier: number | null
  value: number
  unit?: string | undefined
  className?: string
}) {
  const t = tier === null ? null : TONES[Math.min(tier, TONES.length - 1)]!
  const text = compact(value)
  return (
    <svg viewBox="0 0 100 100" className={clsx('shrink-0', className)} aria-hidden>
      <circle
        cx="50"
        cy="50"
        r="47"
        fill={t?.body ?? 'none'}
        stroke={t?.rim ?? 'var(--line-strong)'}
        strokeWidth={t ? 3 : 2}
        strokeDasharray={t ? undefined : '4 5'}
      />
      {t && (
        <>
          <circle
            cx="50"
            cy="50"
            r="37"
            fill="none"
            stroke={t.rim}
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
          {/* The three grips of a plate. */}
          {[0, 120, 240].map((a) => (
            <rect
              key={a}
              x="42"
              y="6.6"
              width="16"
              height="4.6"
              rx="2.3"
              fill="#0a0a0a"
              fillOpacity="0.55"
              transform={`rotate(${a} 50 50)`}
            />
          ))}
        </>
      )}
      <text
        x="50"
        y={unit ? 57 : 62}
        textAnchor="middle"
        fontFamily="var(--font-num)"
        fontWeight="700"
        fontSize={text.length > 3 ? 27 : 36}
        fill={t?.ink ?? 'var(--muted)'}
      >
        {text}
      </text>
      {unit && (
        <text
          x="50"
          y="72"
          textAnchor="middle"
          fontFamily="var(--font-num)"
          fontWeight="600"
          fontSize="13"
          letterSpacing="1"
          fill={t?.ink ?? 'var(--muted)'}
          fillOpacity="0.8"
        >
          {unit.toUpperCase()}
        </text>
      )}
    </svg>
  )
}
