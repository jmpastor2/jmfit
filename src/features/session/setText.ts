import { formatNumber } from '@/domain/training'
import type { SetTarget } from '@/domain/types'

export const kg = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n))

/** «60 kg × 8–10 · RIR 2», «12» for a warm-up, «40 s» held. */
export function targetText(t: SetTarget, timed = false): string {
  const reps = t.repMin === t.repMax ? `${t.repMin}` : `${t.repMin}–${t.repMax}`
  if (timed) return `${reps} s`
  const w = t.weight == null ? '' : `${kg(t.weight)} kg × `
  return t.kind === 'warmup' ? `${w}${reps}` : `${w}${reps} · RIR ${t.rir}`
}
