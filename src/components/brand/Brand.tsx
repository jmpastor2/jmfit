import { clsx } from 'clsx'

/**
 * The Forja mark: three slats of metal going up, each hotter than the one below, that read as
 * an F. The same numbers draw the icons and the launch screens (scripts/make_icons.py).
 */
export const SLATS = [
  { d: 'M116 170L396 76v74L116 244z', fill: '#f0dcab' },
  { d: 'M116 266L330 194v74L116 340z', fill: '#c9a55c' },
  { d: 'M116 362L196 335v74L116 436z', fill: '#8c7140' },
] as const

/** Letters on a 100-high grid, with the cuts of the slats at their ends. */
const LETTERS = [
  'M0 0H54L47 20H20V40H46L39 60H20V100H0z',
  'M14 0H42L56 14V86L42 100H14L0 86V14zM20 24V76L24 80H32L36 76V24L32 20H24z',
  'M0 0H42L56 14V48L45 60L56 100H35L25 64H20V100H0zM20 20V45H31L36 40V25L31 20z',
  'M36 0H56V86L42 100H14L0 86V66H20V76L24 80H32L36 76z',
  'M14 0H42L56 14V100H36V68H20V100H0V14zM20 24V49H36V24L32 20H24z',
] as const

/** Size it by its height: it is a little taller than wide. */
export function BrandMark({
  className,
  motion,
}: {
  className?: string
  /** The slats come in one after the other (`in`), or glow in turn while something loads. */
  motion?: 'in' | 'loading' | undefined
}) {
  return (
    <svg viewBox="116 76 280 360" className={clsx('w-auto shrink-0', className)} aria-hidden>
      {SLATS.map((s, i) => (
        <path
          key={s.d}
          d={s.d}
          fill={s.fill}
          className={motion && `slat-${motion}`}
          // From the bottom one up, as they are stacked.
          style={motion && { animationDelay: `${(2 - i) * (motion === 'in' ? 90 : 160)}ms` }}
        />
      ))}
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 364 100"
      className={clsx('w-auto shrink-0', className)}
      fill="currentColor"
      fillRule="evenodd"
      role="img"
      aria-label="Forja"
    >
      {LETTERS.map((d, i) => (
        <path key={d} d={d} transform={`translate(${i ? i * 78 - 4 : 0} 0)`} />
      ))}
    </svg>
  )
}

/** The mark over the name, for the screens where the app introduces itself. */
export function BrandHero({
  motion,
  tagline = false,
}: {
  motion?: 'in' | 'loading' | undefined
  tagline?: boolean
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <BrandMark className="h-[104px] [@media(max-height:480px)]:h-14" motion={motion} />
      <Wordmark className="mt-7 h-7 text-ink [@media(max-height:480px)]:mt-4 [@media(max-height:480px)]:h-5" />
      {tagline && (
        <p className="mt-3.5 text-[12px] uppercase tracking-[0.28em] text-signal">
          Entrena con datos
        </p>
      )}
    </div>
  )
}

/** In a row, for the top of a screen. */
export function BrandRow({ className }: { className?: string }) {
  return (
    <span className={clsx('flex items-center gap-2.5', className)}>
      <BrandMark className="h-[26px]" />
      <Wordmark className="h-[15px] text-ink" />
    </span>
  )
}
