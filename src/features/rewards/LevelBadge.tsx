import { Link } from 'react-router-dom'
import { Ring } from '@/components/fx/Ring'
import { useRewards } from './useRewards'

/** The level in the corner of Hoy: a small plate that fills up, and the way into Logros. */
export function LevelBadge({ now }: { now: Date }) {
  const rewards = useRewards(now)
  if (!rewards?.xp) return null
  const { n, rank, into, size } = rewards.level
  return (
    <Link
      to="/rewards"
      aria-label={`Nivel ${n}, ${rank}. Ver logros`}
      className="press flex h-11 items-center gap-2.5"
    >
      <span className="spec">{rank}</span>
      <Ring frac={into / size} className="w-10">
        <span className="readout text-[19px] font-semibold leading-none">{n}</span>
      </Ring>
    </Link>
  )
}
