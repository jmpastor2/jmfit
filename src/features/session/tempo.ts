/** Tempos of the guided rep count, and the two halves of a rep. Pure functions. */
import type { Pattern } from '@/domain/types'

export type TempoId = 'normal' | 'control' | 'slow'

export interface Tempo {
  id: TempoId
  label: string
  /** Seconds lowering the load, and lifting it. */
  lower: number
  lift: number
}

export const TEMPOS: readonly Tempo[] = [
  { id: 'normal', label: 'Normal', lower: 1.5, lift: 1 },
  { id: 'control', label: 'Controlado', lower: 2.5, lift: 1 },
  { id: 'slow', label: 'Lento', lower: 4, lift: 2 },
]

export interface Half {
  word: string
  sec: number
  /** The load goes down: the circle shrinks. */
  lowers: boolean
}

/** A rep in the order it is really done: a squat goes down first, a pull starts by pulling. */
export function halvesOf(pattern: Pattern, t: Tempo): readonly [Half, Half] {
  const lower = (word: string): Half => ({ word, sec: t.lower, lowers: true })
  const lift = (word: string): Half => ({ word, sec: t.lift, lowers: false })
  switch (pattern) {
    case 'squat':
    case 'lunge':
    case 'horizontal_push':
      return [lower('Baja'), lift('Sube')]
    case 'horizontal_pull':
    case 'vertical_pull':
      return [lift('Tira'), lower('Estira')]
    case 'isolation_upper':
    case 'isolation_lower':
    case 'core':
      return [lift('Aprieta'), lower('Suelta')]
    default:
      return [lift('Sube'), lower('Baja')]
  }
}

/** Reps completed and half in course after `sec` seconds of work. */
export function repAt(sec: number, halves: readonly [Half, Half]): { rep: number; half: 0 | 1 } {
  const s = Math.max(0, sec)
  const len = halves[0].sec + halves[1].sec
  const rep = Math.floor(s / len + 1e-9)
  return { rep, half: s - rep * len + 1e-9 >= halves[0].sec ? 1 : 0 }
}

const KEY = 'forja.tempo'

export function savedTempo(): TempoId {
  try {
    const v = localStorage.getItem(KEY)
    return TEMPOS.some((t) => t.id === v) ? (v as TempoId) : 'control'
  } catch {
    return 'control'
  }
}

export function saveTempo(id: TempoId) {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    /* private mode */
  }
}
