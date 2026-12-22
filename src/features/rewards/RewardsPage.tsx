import { clsx } from 'clsx'
import { Check, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CountUp } from '@/components/kpi/CountUp'
import { Meter } from '@/components/kpi/Meter'
import { PageHeader } from '@/components/layout/PageHeader'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/primitives'
import { formatShortDate } from '@/features/train/history'
import { useNow } from '@/lib/useNow'
import { Plate } from './Plate'
import { nextRank, type ChallengeState, type Level, type MedalState } from './rewards'
import { bigNumber, challengeProgress, challengeText } from './text'
import { useRewards } from './useRewards'

/** Level, challenges of the week and medals: everything earned, from what is logged. */
export function RewardsPage() {
  const now = useNow()
  const rewards = useRewards(now)
  const [open, setOpen] = useState<MedalState | null>(null)
  if (!rewards)
    return (
      <>
        <PageHeader back title="Logros" />
        <Skeleton className="h-80 w-full" />
      </>
    )
  const { level, xp, challenges, medals } = rewards
  const left = 7 - ((now.getDay() + 6) % 7)
  const wonCount = medals.reduce((t, m) => t + m.won.length, 0)
  return (
    <>
      <PageHeader back title="Logros" />
      <LevelHero level={level} xp={xp} />

      <section className="border-t border-line py-5">
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h2 className="spec text-ink-2">Retos de la semana</h2>
          <span className="text-[13px] text-muted">
            {left === 1 ? 'Último día' : `Quedan ${left} días`}
          </span>
        </div>
        <ul className="divide-y divide-line">
          {challenges.map((c) => (
            <ChallengeRow key={`${c.kind}${c.muscle ?? ''}`} challenge={c} />
          ))}
        </ul>
        <p className="mt-2 text-[12.5px] leading-snug text-muted">
          40 puntos cada uno. Salen de tus cuatro semanas anteriores: entrenar algo más, el músculo
          que se queda atrás y probar otra cosa.
        </p>
      </section>

      <section className="border-t border-line py-5">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="spec text-ink-2">Medallas</h2>
          <span className="text-[13px] text-muted">
            {wonCount} de {medals.reduce((t, m) => t + m.info.tiers.length, 0)}
          </span>
        </div>
        <ul className="grid grid-cols-3 gap-x-2 gap-y-5 landscape:grid-cols-6 sm:grid-cols-6">
          {medals.map((m) => {
            const last = m.won.at(-1)
            return (
              <li key={m.info.id}>
                <button
                  type="button"
                  onClick={() => setOpen(m)}
                  className="press flex w-full flex-col items-center text-center"
                >
                  <Plate
                    tier={last ? last.tier : null}
                    value={last ? m.info.tiers[last.tier]! : m.info.tiers[0]!}
                    unit={m.info.unit}
                    className="w-[84px]"
                  />
                  <span className="mt-2 text-[13px] font-medium leading-tight">{m.info.name}</span>
                  <span className="mt-0.5 text-[12px] text-muted">
                    {m.next ? `${bigNumber(m.value)} de ${bigNumber(m.next)}` : 'Completa'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="border-t border-line py-5">
        <h2 className="spec mb-2 text-ink-2">Cómo se ganan puntos</h2>
        <dl className="divide-y divide-line text-[14px]">
          {(
            [
              ['Terminar una sesión', '50'],
              ['Cada serie, hasta 30 por sesión', '2'],
              ['Cada ejercicio con récord', '15'],
              ['2.ª sesión de la semana', '40'],
              ['3.ª y 4.ª sesión de la semana', '30'],
              ['Reto de la semana', '40'],
            ] as const
          ).map(([what, points]) => (
            <div key={what} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
              <dt>{what}</dt>
              <dd className="readout text-[19px] font-semibold text-gold">+{points}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[12.5px] leading-snug text-muted">
          Todo sale de tus sesiones guardadas, desde la primera. Si borras una, sus puntos se van
          con ella.
        </p>
      </section>

      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.info.name}
        description={open ? `Llevas ${bigNumber(open.value)} ${open.info.what}.` : undefined}
      >
        {open && (
          <ul className="grid grid-cols-3 gap-x-2 gap-y-5 pb-4 pt-2">
            {open.info.tiers.map((t, i) => {
              const won = open.won.find((w) => w.tier === i)
              return (
                <li key={t} className="flex flex-col items-center text-center">
                  <Plate
                    tier={won ? i : null}
                    value={t}
                    unit={open.info.unit}
                    className="w-[76px]"
                  />
                  <span className={clsx('mt-1.5 text-[12px]', won ? 'text-ink-2' : 'text-muted')}>
                    {won
                      ? formatShortDate(won.date, now)
                      : `Faltan ${bigNumber(Math.round((t - open.value) * 10) / 10)}`}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Sheet>
    </>
  )
}

function LevelHero({ level, xp }: { level: Level; xp: number }) {
  const next = nextRank(level.n)
  return (
    <section className="pb-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="spec text-gold">{level.rank}</div>
          <div className="font-display text-[64px] font-bold uppercase leading-[0.86] tracking-[0.01em]">
            Nivel <CountUp value={level.n} />
          </div>
        </div>
        <div className="text-right">
          <div className="readout text-[26px] font-semibold leading-none">
            <CountUp value={xp} format={bigNumber} />
          </div>
          <div className="text-[12px] text-muted">puntos</div>
        </div>
      </div>
      <Meter value={level.into} max={level.size} height={10} className="mt-5" />
      <div className="mt-2 flex justify-between gap-3 text-[13px] text-muted">
        <span>
          Faltan <span className="font-semibold text-ink">{level.size - level.into}</span> para el
          nivel {level.n + 1}
        </span>
        {next && (
          <span className="text-right">
            {next.name} en el {next.level}
          </span>
        )}
      </div>
    </section>
  )
}

function ChallengeRow({ challenge: c }: { challenge: ChallengeState }) {
  const body = (
    <>
      <span
        className={clsx(
          'grid size-6 shrink-0 place-items-center rounded-[5px] border',
          c.done ? 'border-gold bg-gold text-signal-ink' : 'border-line-strong',
        )}
      >
        {c.done && <Check className="pop size-4" strokeWidth={3} aria-label="Conseguido" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-medium">{challengeText(c)}</span>
          <span className={clsx('shrink-0 text-[13px]', c.done ? 'text-gold' : 'text-muted')}>
            {challengeProgress(c)}
          </span>
        </span>
        <Meter value={c.value} max={c.target} height={4} className="mt-2" />
      </span>
    </>
  )
  const box = 'flex min-h-[60px] items-center gap-3 py-2.5'
  return (
    <li>
      {c.kind === 'dynamic' && !c.done ? (
        <Link to="/dynamic" className={box}>
          {body}
          <ChevronRight className="size-4 shrink-0 text-gold" aria-hidden />
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  )
}
