import { formatNumber } from '@/domain/training'
import type { SetTarget } from '@/domain/types'

export const kg = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n))

/** «60 kg × 8–10 · RIR 2», «12» for a warm-up, «40 s» held. */
export function targetText(t: SetTarget, timed = false): string {
  const reps = t.repMin === t.repMax ? `${t.repMin}` : `${t.repMin}–${t.repMax}`
  if (timed) return `${reps} s`
  // Nothing on top of the body: only the reps.
  const w = t.weight ? `${kg(t.weight)} kg × ` : ''
  return t.kind === 'warmup' ? `${w}${reps}` : `${w}${reps} · RIR ${t.rir}`
}

/** What is typed for a set, when it is not what was asked for. */
export interface Typed {
  weight: number | null
  reps: number | null
  rir: number | null
  /** Marked as a ramp-up set. */
  ramp: boolean
}

/** The set that comes next, for the rest: «Serie 3», «60 kg × 8–10 · RIR 2». What is typed wins. */
export function upcoming(
  t: SetTarget,
  n: number | string,
  timed = false,
  typed?: Typed,
): { title: string; target: string } {
  if (t.kind === 'drop') return { title: 'Sigue', target: 'Las que salgan' }
  const title =
    t.kind === 'warmup' ? `Calentamiento ${n}` : typed?.ramp ? 'Aproximación' : `Serie ${n}`
  if (!typed) return { title, target: targetText(t, timed) }
  const own = typed.reps != null && typed.reps !== t.repMin
  return {
    title,
    target: targetText(
      {
        ...t,
        kind: typed.ramp ? 'warmup' : t.kind,
        weight: typed.weight ?? t.weight,
        rir: typed.rir ?? t.rir,
        ...(own ? { repMin: typed.reps!, repMax: typed.reps! } : {}),
      },
      timed,
    ),
  }
}
