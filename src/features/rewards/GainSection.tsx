import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparks } from '@/components/fx/Sparks'
import { CountUp } from '@/components/kpi/CountUp'
import { buzz, playSound } from '@/lib/sound'
import { useNow } from '@/lib/useNow'
import { Plate } from './Plate'
import { gainOf } from './rewards'
import { entryText } from './text'
import { useRewards } from './useRewards'

const KEY = 'forja.celebrated'

/** Once per session: coming back to its summary shows the same, without the noise. */
function firstTime(workoutId: string): boolean {
  try {
    if (localStorage.getItem(KEY) === workoutId) return false
    localStorage.setItem(KEY, workoutId)
    return true
  } catch {
    return false
  }
}

/** What this session gave: points, the level moving on, and the medals that came with it. */
export function GainSection({ workoutId, live }: { workoutId: string; live: boolean }) {
  const now = useNow()
  const rewards = useRewards(now)
  const gain = useMemo(() => (rewards ? gainOf(rewards, workoutId) : null), [rewards, workoutId])
  const levelUp = Boolean(gain && gain.after.n > gain.before.n)
  const big = Boolean(gain && (levelUp || gain.medals.length))
  const [party, setParty] = useState(false)
  // The bar starts where it was and moves to where it is.
  const [moved, setMoved] = useState(false)

  const ready = Boolean(gain)
  useEffect(() => {
    if (!ready) return
    const t = window.setTimeout(() => setMoved(true), 450)
    return () => window.clearTimeout(t)
  }, [ready])
  useEffect(() => {
    if (!big || !live) return
    const t = window.setTimeout(() => {
      if (!firstTime(workoutId)) return
      setParty(true)
      playSound('reward')
      buzz([40, 60, 40, 60, 160])
    }, 600)
    return () => window.clearTimeout(t)
  }, [big, live, workoutId])

  if (!gain) return null
  const { before, after } = gain
  const from = levelUp ? 0 : before.into / after.size
  const to = after.into / after.size
  return (
    <section className="relative border-t border-gold-dark py-5">
      {party && (
        <div className="pointer-events-none fixed inset-0 z-[70]">
          <Sparks burst={workoutId} y={0.45} count={70} />
        </div>
      )}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="spec text-gold">
            {levelUp ? `Subes al nivel ${after.n}` : `Nivel ${after.n} · ${after.rank}`}
          </h2>
          <div className="readout mt-1 text-[52px] font-bold leading-[0.9] text-gold">
            +<CountUp value={gain.xp} />
            <span className="ml-1.5 font-sans text-[13px] font-medium text-muted">puntos</span>
          </div>
        </div>
        <Link to="/rewards" className="spec tap-link flex min-h-11 items-end text-gold">
          Logros
        </Link>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-panel-3" aria-hidden>
        <div
          className="h-full origin-left rounded-full bg-gold transition-transform duration-1000 ease-out"
          style={{ transform: `scaleX(${moved ? to : from})` }}
        />
      </div>
      <p className="mt-2 text-[13px] text-muted">
        {gain.entries.map((e) => `${entryText(e)} +${e.xp}`).join(' · ')}
      </p>
      <p className="mt-1 text-[13px] text-muted">
        Faltan <span className="font-semibold text-ink">{after.size - after.into}</span> para el
        nivel {after.n + 1}.
      </p>
      {gain.medals.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-4">
          {gain.medals.map(({ info, tier }, i) => (
            <li
              key={`${info.id}${tier}`}
              className="pop flex w-[92px] flex-col items-center text-center"
              style={{ animationDelay: `${600 + i * 160}ms` }}
            >
              <Plate tier={tier} value={info.tiers[tier]!} unit={info.unit} className="w-[88px]" />
              <span className="mt-1.5 text-[13px] font-medium leading-tight">{info.name}</span>
              <span className="text-[12px] text-gold">Medalla nueva</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
