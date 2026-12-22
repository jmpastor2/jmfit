/**
 * Dynamic workouts: the clock leads. Pure functions: what a workout is made of, second by
 * second, and what gets written down when it ends. The screens only draw what these say.
 *
 * - circuit: a minute per station, work and rest inside it, as many rounds as fit.
 * - tabata: blocks of 4 minutes, 8 bursts of 20 s with 10 s between; two moves taking turns.
 * - emom: every minute on the minute, a number of reps; what is left of the minute is rest.
 * - amrap: as many rounds as possible of a short list before the time runs out.
 * - ladder: 10 reps of each, then 9, 8… down to 1, against the clock.
 */
import type { DynamicMove, DynamicGear, DynamicZone } from '@/content/dynamic'
import type {
  DynamicFocus,
  DynamicFormat,
  DynamicLevel,
  DynamicSpec,
  Exercise,
  LoggedSet,
  Slot,
  Workout,
} from '@/domain/types'
import { byText } from '@/lib/compare'

export interface DynamicSetup {
  format: DynamicFormat
  /** 0 in a ladder. */
  minutes: number
  level: DynamicLevel
  focus: DynamicFocus
  gear: DynamicGear
}

export interface DynamicItem {
  exerciseId: string
  /** Reps per go; null when it is done by time. */
  reps: number | null
  /** Load used, kg; null: none, or not said. */
  weight: number | null
}

export interface DynamicPlan {
  setup: DynamicSetup
  spec: DynamicSpec
  items: DynamicItem[]
}

export interface FormatInfo {
  id: DynamicFormat
  name: string
  what: string
  minutes: readonly number[]
}

export const FORMATS: readonly FormatInfo[] = [
  {
    id: 'circuit',
    name: 'Circuito',
    what: 'Un minuto por estación, con trabajo y descanso dentro.',
    minutes: [8, 12, 16, 20, 24],
  },
  {
    id: 'tabata',
    name: 'Tabata',
    what: '20 segundos a tope, 10 de aire. Ocho veces por bloque.',
    minutes: [4, 9, 14, 19],
  },
  {
    id: 'emom',
    name: 'EMOM',
    what: 'Cada minuto, unas repeticiones. Lo que sobre, descansas.',
    minutes: [8, 10, 12, 16, 20],
  },
  {
    id: 'amrap',
    name: 'AMRAP',
    what: 'Todas las rondas que puedas antes de que acabe el tiempo.',
    minutes: [6, 8, 10, 12, 15, 20],
  },
  {
    id: 'ladder',
    name: 'Escalera',
    what: 'De 10 a 1 repeticiones, contra tu mejor tiempo.',
    minutes: [],
  },
]

export const formatInfo = (id: DynamicFormat) => FORMATS.find((f) => f.id === id)!

export const FOCUS_LABEL: Record<DynamicFocus, string> = {
  full: 'Cuerpo completo',
  upper: 'Torso',
  lower: 'Pierna',
  core: 'Core',
  cardio: 'Cardio',
}

export const LEVEL_LABEL: Record<DynamicLevel, string> = {
  soft: 'Suave',
  medium: 'Medio',
  hard: 'Duro',
}

/** Seconds to get in place before the first go. */
export const READY_SEC = 10
/** Rest between two tabata blocks. */
const BLOCK_REST = 60

const WORK: Record<DynamicLevel, number> = { soft: 30, medium: 40, hard: 45 }
const REPS_FACTOR: Record<DynamicLevel, number> = { soft: 0.7, medium: 1, hard: 1.25 }
const LADDER_TOP: Record<DynamicLevel, number> = { soft: 7, medium: 10, hard: 12 }

/* ───────────── What it is made of ───────────── */

/** How many different moves each format takes. */
export function itemCount({ format, minutes }: Pick<DynamicSetup, 'format' | 'minutes'>): number {
  switch (format) {
    case 'circuit':
      // Whole rounds: the stations divide the minutes.
      return minutes === 20 ? 5 : minutes === 24 ? 6 : 4
    case 'tabata':
      return tabataBlocks(minutes) * 2
    case 'emom':
      return minutes === 10 ? 2 : minutes === 12 ? 3 : 4
    case 'amrap':
      return minutes <= 8 ? 3 : 4
    case 'ladder':
      return 2
  }
}

export const tabataBlocks = (minutes: number) => Math.max(1, Math.round((minutes + 1) / 5))

/** Share of each zone in a workout, in the order they are asked for. */
const RECIPE: Record<DynamicFocus, readonly DynamicZone[]> = {
  full: ['lower', 'upper', 'full', 'core', 'cardio', 'lower'],
  upper: ['upper', 'full', 'upper', 'core', 'upper', 'cardio'],
  lower: ['lower', 'lower', 'full', 'lower', 'core', 'lower'],
  core: ['core', 'core', 'full', 'core', 'cardio', 'core'],
  cardio: ['cardio', 'full', 'cardio', 'lower', 'cardio', 'full'],
}

const GEAR_ALLOWS: Record<DynamicGear, readonly DynamicGear[]> = {
  none: ['none'],
  free: ['none', 'free'],
  gym: ['none', 'free', 'gym'],
}

/** The moves that fit the setup. Reps formats cannot use the ones done by time. */
export function poolFor(setup: DynamicSetup, moves: readonly DynamicMove[]): DynamicMove[] {
  const maxDemand = setup.level === 'soft' ? 1 : setup.level === 'medium' ? 2 : 3
  const counted = setup.format === 'emom' || setup.format === 'amrap' || setup.format === 'ladder'
  const fits = moves.filter(
    (m) => GEAR_ALLOWS[setup.gear].includes(m.gear) && (!counted || m.reps != null),
  )
  const easy = fits.filter((m) => m.demand <= maxDemand)
  return easy.length >= itemCount(setup) ? easy : fits
}

/**
 * Picks the moves, following the recipe of the focus. With equipment at hand it is used: a
 * move with it weighs twice one without. `random` comes from outside, so tests can fix it.
 */
export function pickMoves(
  setup: DynamicSetup,
  moves: readonly DynamicMove[],
  random: () => number,
  avoid: ReadonlySet<string> = new Set(),
): DynamicMove[] {
  const pool = poolFor(setup, moves)
  const out: DynamicMove[] = []
  const take = (from: readonly DynamicMove[]) => {
    const free = from.filter((m) => !out.includes(m))
    const fresh = free.filter((m) => !avoid.has(m.exerciseId))
    const list = fresh.length ? fresh : free
    if (!list.length) return false
    const weight = (m: DynamicMove) =>
      (setup.gear !== 'none' && m.gear !== 'none' ? 2 : 1) *
      (setup.level === 'hard' && m.demand >= 2 ? 1.6 : 1)
    let at = random() * list.reduce((t, m) => t + weight(m), 0)
    for (const m of list) {
      at -= weight(m)
      if (at < 0) {
        out.push(m)
        return true
      }
    }
    out.push(list[list.length - 1]!)
    return true
  }
  const count = itemCount(setup)
  for (let i = 0; out.length < count; i++) {
    const zone = RECIPE[setup.focus][i % RECIPE[setup.focus].length]!
    if (take(pool.filter((m) => m.zone === zone))) continue
    if (!take(pool)) break
  }
  return out
}

/** Another move for one place of the list: the same zone when there is one left. */
export function replaceMove(
  plan: DynamicPlan,
  index: number,
  moves: readonly DynamicMove[],
  random: () => number,
): DynamicMove | null {
  const used = new Set(plan.items.map((i) => i.exerciseId))
  const current = moves.find((m) => m.exerciseId === plan.items[index]?.exerciseId)
  const free = poolFor(plan.setup, moves).filter((m) => !used.has(m.exerciseId))
  const same = free.filter((m) => m.zone === current?.zone)
  const list = same.length ? same : free
  return list[Math.floor(random() * list.length)] ?? null
}

export function specOf({ format, level, minutes, focus }: DynamicSetup): DynamicSpec {
  const base = { format, level, minutes, focus }
  if (format === 'circuit') {
    const workSec = WORK[level]
    const rounds = minutes / itemCount({ format, minutes })
    return { ...base, workSec, restSec: 60 - workSec, rounds }
  }
  if (format === 'tabata')
    return level === 'soft'
      ? { ...base, workSec: 15, restSec: 15 }
      : { ...base, workSec: 20, restSec: 10 }
  if (format === 'ladder') return { ...base, minutes: 0, rounds: LADDER_TOP[level] }
  return base
}

export function itemOf(m: DynamicMove, setup: DynamicSetup, weight: number | null): DynamicItem {
  const counted = setup.format === 'emom' || setup.format === 'amrap'
  return {
    exerciseId: m.exerciseId,
    reps: counted && m.reps ? Math.max(3, Math.round(m.reps * REPS_FACTOR[setup.level])) : null,
    weight,
  }
}

export function buildPlan(
  setup: DynamicSetup,
  moves: readonly DynamicMove[],
  random: () => number,
  weightOf: (exerciseId: string) => number | null = () => null,
  avoid?: ReadonlySet<string>,
): DynamicPlan {
  return {
    setup,
    spec: specOf(setup),
    items: pickMoves(setup, moves, random, avoid).map((m) =>
      itemOf(m, setup, weightOf(m.exerciseId)),
    ),
  }
}

/** «EMOM 12 min · Torso», «Escalera de 10 · Pierna». */
export function planName({ setup, spec }: Pick<DynamicPlan, 'setup' | 'spec'>): string {
  const { name } = formatInfo(setup.format)
  const size = setup.format === 'ladder' ? `de ${spec.rounds}` : `${setup.minutes} min`
  return `${name} ${size} · ${FOCUS_LABEL[setup.focus]}`
}

/* ───────────── Second by second ───────────── */

export interface Phase {
  kind: 'ready' | 'work' | 'rest'
  /** Seconds from the start. */
  from: number
  to: number
  /** What is done in it (in a rest, what comes next). */
  item: number
  /** Round, minute or burst, from 1. */
  round: number
  of: number
}

/**
 * The phases of a workout. In the formats counted by rounds (amrap, ladder) the work is one
 * stretch: the ladder has no end of its own, only the last tap.
 */
export function timeline({ setup, spec, items }: DynamicPlan): Phase[] {
  const out: Phase[] = [{ kind: 'ready', from: 0, to: READY_SEC, item: 0, round: 1, of: 1 }]
  let at = READY_SEC
  const push = (kind: Phase['kind'], sec: number, item: number, round: number, of: number) => {
    out.push({ kind, from: at, to: at + sec, item, round, of })
    at += sec
  }
  const work = spec.workSec ?? 0
  const rest = spec.restSec ?? 0
  if (setup.format === 'circuit') {
    const rounds = spec.rounds ?? 1
    const total = rounds * items.length
    for (let i = 0; i < total; i++) {
      const round = Math.floor(i / items.length) + 1
      push('work', work, i % items.length, round, rounds)
      if (i < total - 1) {
        const next = i + 1
        push('rest', rest, next % items.length, Math.floor(next / items.length) + 1, rounds)
      }
    }
  } else if (setup.format === 'tabata') {
    const blocks = tabataBlocks(setup.minutes)
    for (let b = 0; b < blocks; b++) {
      for (let i = 0; i < 8; i++) {
        push('work', work, (b * 2 + (i % 2)) % items.length, i + 1, 8)
        const last = i === 7
        if (!last) push('rest', rest, (b * 2 + ((i + 1) % 2)) % items.length, i + 2, 8)
        else if (b < blocks - 1) push('rest', BLOCK_REST, ((b + 1) * 2) % items.length, 1, 8)
      }
    }
  } else if (setup.format === 'emom') {
    for (let m = 0; m < setup.minutes; m++) push('work', 60, m % items.length, m + 1, setup.minutes)
  } else if (setup.format === 'amrap') push('work', setup.minutes * 60, 0, 1, 1)
  else push('work', Number.POSITIVE_INFINITY, 0, 1, spec.rounds ?? 10)
  return out
}

/** The phase at `sec`, or null once it is all over. */
export function phaseAt(
  phases: readonly Phase[],
  sec: number,
): { phase: Phase; index: number } | null {
  const index = phases.findIndex((p) => sec < p.to)
  return index === -1 ? null : { phase: phases[index]!, index }
}

/** Total seconds, getting ready included; infinite in a ladder. */
export const totalSec = (phases: readonly Phase[]) => phases[phases.length - 1]!.to

/** Reps of each exercise in rung `n` (from 0) of a ladder. */
export const rungReps = (spec: DynamicSpec, n: number) => Math.max(1, (spec.rounds ?? 10) - n)

/* ───────────── What gets written down ───────────── */

export interface RunLog {
  /** When the first go started, ms. */
  workStartedAt: number
  /** Seconds of clock run (getting ready and pauses left out). */
  tookSec: number
  /** Seconds of clock at each tap on «Ronda hecha» / «Peldaño hecho» (amrap, ladder). */
  marks: readonly number[]
  /** Moves of a last, unfinished round (amrap). */
  extra?: number
}

/** A go at one exercise, before it is a set. */
export interface Go {
  item: number
  reps: number | null
  /** Seconds of clock at which it ended. */
  at: number
}

/** Everything done, from the clock: only goes that got at least half way count. */
export function goesOf(plan: DynamicPlan, log: RunLog): Go[] {
  const { setup, spec, items } = plan
  const out: Go[] = []
  if (setup.format === 'amrap' || setup.format === 'ladder') {
    let from = 0
    log.marks.forEach((mark, n) => {
      items.forEach((it, i) =>
        out.push({
          item: i,
          reps: setup.format === 'ladder' ? rungReps(spec, n) : it.reps,
          // The moves of a round share its time: only when it ended is known.
          at: from + ((mark - from) * (i + 1)) / items.length,
        }),
      )
      from = mark
    })
    for (let i = 0; i < Math.min(log.extra ?? 0, items.length); i++)
      out.push({ item: i, reps: items[i]!.reps, at: log.tookSec })
    return out
  }
  for (const p of timeline(plan)) {
    if (p.kind !== 'work') continue
    const from = p.from - READY_SEC
    const to = p.to - READY_SEC
    if (log.tookSec < from + (to - from) / 2) break
    out.push({ item: p.item, reps: items[p.item]!.reps, at: Math.min(to, log.tookSec) })
  }
  return out
}

/**
 * The slots and sets of a finished run, ready for a workout: from `firstIndex` on when it is
 * added at the end of a session. A timed exercise logs its seconds, as in any other session; a
 * counted one whose reps nobody counted keeps them empty.
 */
export function toWorkout(args: {
  plan: DynamicPlan
  log: RunLog
  goes: readonly Go[]
  workoutId: string
  firstIndex: number
  lookup: (id: string) => Pick<Exercise, 'timed' | 'bodyweight' | 'restSec'>
  newId: () => string
}): { slots: Slot[]; sets: LoggedSet[] } {
  const { plan, log, goes, workoutId, firstIndex, lookup, newId } = args
  const spec: DynamicSpec = { ...plan.spec, tookSec: Math.round(log.tookSec) }
  const work = plan.spec.workSec ?? null
  const slots: Slot[] = []
  const sets: LoggedSet[] = []
  plan.items.forEach((it, i) => {
    const mine = goes.filter((g) => g.item === i)
    if (!mine.length) return
    const ex = lookup(it.exerciseId)
    const amount = it.reps ?? (ex.timed ? work : null) ?? mine[0]?.reps ?? 1
    const exerciseIndex = firstIndex + slots.length
    slots.push({
      id: newId(),
      exerciseId: it.exerciseId,
      sets: mine.length,
      repMin: amount,
      repMax: amount,
      rir: 3,
      restSec: plan.spec.restSec ?? 0,
      dynamic: spec,
    })
    mine.forEach((g, n) =>
      sets.push({
        id: newId(),
        workoutId,
        exerciseId: it.exerciseId,
        exerciseIndex,
        setIndex: n,
        kind: 'work',
        weight: it.weight ?? (ex.bodyweight ? 0 : null),
        reps: g.reps ?? (ex.timed ? work : null),
        rir: null,
        doneAt: new Date(log.workStartedAt + g.at * 1000).toISOString(),
      }),
    )
  })
  return { slots, sets }
}

/* ───────────── What it was, once done ───────────── */

export interface DynamicResult {
  spec: DynamicSpec
  items: { exerciseId: string; goes: number; reps: number }[]
  /** Whole rounds (amrap), rungs (ladder). */
  rounds: number
  /** Moves beyond the last whole round (amrap). */
  extra: number
  tookSec: number
  /** Higher is better when comparing two of the same kind; a ladder scores by its time. */
  score: number
}

/** Reads the dynamic block of a workout (all of it, or its last part); null when it has none. */
export function resultOf(
  workout: { plan: readonly Slot[] },
  sets: readonly LoggedSet[],
): DynamicResult | null {
  const slots = workout.plan.flatMap((s, index) => (s.dynamic ? [{ slot: s, index }] : []))
  const spec = slots.at(-1)?.slot.dynamic
  if (!spec) return null
  const items = slots.map(({ slot, index }) => {
    const mine = sets.filter((s) => s.exerciseIndex === index && s.kind !== 'warmup')
    return {
      exerciseId: slot.exerciseId,
      goes: mine.length,
      reps: mine.reduce((t, s) => t + (s.reps ?? 0), 0),
    }
  })
  const rounds = Math.min(...items.map((i) => i.goes))
  const extra = items.reduce((t, i) => t + i.goes - rounds, 0)
  const tookSec = spec.tookSec ?? 0
  const score =
    spec.format === 'ladder'
      ? // All the rungs first, then the clock.
        rounds * 100_000 - tookSec
      : items.reduce((t, i) => t + i.goes, 0)
  return { spec, items, rounds, extra, tookSec, score }
}

/** How many goes the workout asked for; null in the ones without a number (amrap). */
export function plannedGoes(spec: DynamicSpec, items: number): number | null {
  switch (spec.format) {
    case 'circuit':
      return (spec.rounds ?? 1) * items
    case 'tabata':
      return tabataBlocks(spec.minutes) * 8
    case 'emom':
      return spec.minutes
    case 'ladder':
      return (spec.rounds ?? 10) * items
    case 'amrap':
      return null
  }
}

/** Every rung of the ladder done: its time is a mark to beat. */
export const ladderDone = (r: DynamicResult) =>
  r.spec.format === 'ladder' && r.rounds >= (r.spec.rounds ?? 10)

export const clockText = (sec: number) => {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** What to say of it in a line: «5 rondas + 2», «4:32», «11 de 12 estaciones». */
export function resultText(r: DynamicResult): string {
  const { spec, items, rounds, extra } = r
  const goes = items.reduce((t, i) => t + i.goes, 0)
  const planned = plannedGoes(spec, items.length)
  switch (spec.format) {
    case 'amrap':
      return `${count(rounds, 'ronda', 'rondas')}${extra ? ` + ${extra}` : ''}`
    case 'ladder':
      return ladderDone(r) ? clockText(r.tookSec) : `${rounds} de ${spec.rounds} peldaños`
    case 'circuit':
      return goes === planned
        ? count(spec.rounds ?? 1, 'ronda', 'rondas')
        : `${goes} de ${planned} estaciones`
    case 'tabata':
      return goes === planned
        ? count(goes, 'intervalo', 'intervalos')
        : `${goes} de ${planned} intervalos`
    case 'emom':
      return goes === planned ? count(goes, 'minuto', 'minutos') : `${goes} de ${planned} minutos`
  }
}

const COUNTED: readonly DynamicFormat[] = ['emom', 'amrap']

/** What makes two dynamic workouts the same one: format, size, level and moves. */
function challengeKey(
  spec: DynamicSpec,
  items: readonly { exerciseId: string; reps: number | null }[],
): string {
  const moves = items
    .map((i) => (COUNTED.includes(spec.format) ? `${i.exerciseId}x${i.reps}` : i.exerciseId))
    .toSorted()
  return [spec.format, spec.level, spec.minutes, spec.rounds ?? '', ...moves].join('|')
}

export const keyOfPlan = (p: DynamicPlan) => challengeKey(p.spec, p.items)

export function keyOfWorkout(w: { plan: readonly Slot[] }): string | null {
  const slots = w.plan.filter((s) => s.dynamic)
  const spec = slots[0]?.dynamic
  return spec
    ? challengeKey(
        spec,
        slots.map((s) => ({ exerciseId: s.exerciseId, reps: s.repMin })),
      )
    : null
}

/** The plan of a workout already done, to do it again; null when it had no dynamic part. */
export function planOfWorkout(
  w: { plan: readonly Slot[] },
  sets: readonly LoggedSet[],
): DynamicPlan | null {
  const slots = w.plan.flatMap((s, index) => (s.dynamic ? [{ slot: s, index }] : []))
  const done = slots[0]?.slot.dynamic
  if (!done) return null
  const { tookSec: _took, ...spec } = done
  return {
    setup: {
      format: spec.format,
      minutes: spec.minutes,
      level: spec.level,
      focus: spec.focus ?? 'full',
      gear: 'gym',
    },
    spec,
    items: slots.map(({ slot, index }) => ({
      exerciseId: slot.exerciseId,
      reps: COUNTED.includes(spec.format) ? slot.repMin : null,
      weight: sets.find((s) => s.exerciseIndex === index && s.weight)?.weight ?? null,
    })),
  }
}

/** The best and the latest of the same workout done before. */
export function earlierRuns(
  key: string,
  workouts: readonly (Pick<Workout, 'id' | 'startedAt' | 'endedAt'> & { plan: readonly Slot[] })[],
  sets: readonly LoggedSet[],
  before?: string,
): { best: EarlierRun; last: EarlierRun; times: number } | null {
  const runs = workouts
    .filter((w) => w.endedAt && (!before || w.startedAt < before) && keyOfWorkout(w) === key)
    .flatMap((w): EarlierRun[] => {
      const result = resultOf(
        w,
        sets.filter((s) => s.workoutId === w.id),
      )
      return result ? [{ date: w.startedAt, result }] : []
    })
    .toSorted((a, b) => byText(b.date, a.date))
  if (!runs.length) return null
  return {
    last: runs[0]!,
    best: runs.reduce((m, r) => (r.result.score > m.result.score ? r : m)),
    times: runs.length,
  }
}

export interface EarlierRun {
  date: string
  result: DynamicResult
}
