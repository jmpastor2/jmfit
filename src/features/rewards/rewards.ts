/**
 * Experience, levels, medals and the challenges of the week, worked out from what is logged.
 * There is nothing stored: the same history always gives the same result, a session deleted
 * takes its points with it, and none can be won without training.
 *
 * One pass over the sessions, oldest first. Each entry of the ledger says which session earned
 * it, so the summary can tell what this one gave.
 */
import type { WorkoutFull } from '@/data/rows'
import {
  addLocalDays,
  isDynamicWorkout,
  isEffectiveSet,
  localDateKey,
  startOfLocalWeek,
  tonnage,
} from '@/domain/training'
import type { Exercise, LoggedSet, Muscle } from '@/domain/types'
import { byText } from '@/lib/compare'

/* ───────────── Levels ───────────── */

export interface Level {
  n: number
  rank: string
  /** Experience since this level started, and what the next one takes. */
  into: number
  size: number
}

/** What the step from level `n` to the next takes: a little more each time, up to a ceiling. */
export const levelSize = (n: number) => Math.min(1500, 100 + 100 * n)

/** From raw metal to the finished piece. */
const RANKS: readonly (readonly [from: number, name: string])[] = [
  [1, 'Hierro'],
  [5, 'Acero'],
  [10, 'Temple'],
  [15, 'Damasco'],
  [20, 'Oro'],
  [30, 'Maestro'],
]

export const rankOf = (n: number) => RANKS.findLast(([from]) => n >= from)![1]
export const nextRank = (n: number) => {
  const r = RANKS.find(([from]) => from > n)
  return r ? { level: r[0], name: r[1] } : null
}

export function levelOf(xp: number): Level {
  let n = 1
  let into = Math.max(0, xp)
  while (into >= levelSize(n)) into -= levelSize(n++)
  return { n, rank: rankOf(n), into, size: levelSize(n) }
}

/* ───────────── Medals ───────────── */

export type MedalId =
  | 'sessions'
  | 'streak'
  | 'tonnage'
  | 'day_tonnage'
  | 'records'
  | 'reps'
  | 'variety'
  | 'balance'
  | 'dynamic'
  | 'technique'
  | 'hours'
  | 'challenges'

export interface MedalInfo {
  id: MedalId
  name: string
  /** What the number counts: «25 sesiones terminadas». */
  what: string
  tiers: readonly number[]
  /** Unit under the number on the plate, when it needs one. */
  unit?: string
}

export const MEDALS: readonly MedalInfo[] = [
  {
    id: 'sessions',
    name: 'Constancia',
    what: 'sesiones terminadas',
    tiers: [10, 25, 50, 100, 200, 365],
  },
  {
    id: 'streak',
    name: 'Racha',
    what: 'semanas seguidas con dos sesiones o más',
    tiers: [2, 4, 8, 12, 26, 52],
    unit: 'sem',
  },
  {
    id: 'records',
    name: 'Récords',
    what: 'ejercicios en los que has batido una marca, sesión a sesión',
    tiers: [5, 25, 50, 100, 200, 400],
  },
  {
    id: 'tonnage',
    name: 'Tonelaje',
    what: 'toneladas levantadas en total',
    tiers: [50, 100, 250, 500, 1000, 2000],
    unit: 't',
  },
  {
    id: 'day_tonnage',
    name: 'Gran día',
    what: 'toneladas en una sola sesión',
    tiers: [5, 8, 10, 12, 15, 20],
    unit: 't',
  },
  {
    id: 'reps',
    name: 'Repeticiones',
    what: 'repeticiones hechas',
    tiers: [1000, 5000, 10_000, 25_000, 50_000, 100_000],
  },
  {
    id: 'variety',
    name: 'Repertorio',
    what: 'ejercicios distintos probados',
    tiers: [15, 30, 50, 75, 100, 150],
  },
  {
    id: 'balance',
    name: 'Cuerpo entero',
    what: 'semanas con pecho, espalda, hombro, brazo y pierna',
    tiers: [1, 4, 8, 16, 32, 52],
    unit: 'sem',
  },
  {
    id: 'dynamic',
    name: 'Contra el reloj',
    what: 'entrenos dinámicos',
    tiers: [1, 5, 15, 30, 60, 100],
  },
  {
    id: 'technique',
    name: 'Hasta el fondo',
    what: 'series extra de drop, rest-pause o myo-reps',
    tiers: [1, 10, 30, 75, 150, 300],
  },
  {
    id: 'hours',
    name: 'Horas de hierro',
    what: 'horas entrenando',
    tiers: [10, 25, 50, 100, 250, 500],
    unit: 'h',
  },
  {
    id: 'challenges',
    name: 'Retos',
    what: 'retos de la semana conseguidos',
    tiers: [1, 5, 15, 40, 80, 150],
  },
]

export interface MedalWon {
  id: MedalId
  /** Index of the tier in its medal. */
  tier: number
  date: string
  workoutId: string
}

export interface MedalState {
  info: MedalInfo
  value: number
  /** Tiers won, in order. */
  won: MedalWon[]
  /** The next one, or null with all of them. */
  next: number | null
}

/* ───────────── Challenges of the week ───────────── */

export type ChallengeKind =
  'sessions' | 'tonnage' | 'muscle' | 'records' | 'new' | 'dynamic' | 'minis'

export interface Challenge {
  kind: ChallengeKind
  target: number
  muscle?: Muscle
}

export interface ChallengeState extends Challenge {
  value: number
  done: boolean
}

/** The first week with challenges: those before it are not judged by a rule that was not there. */
export const CHALLENGES_FROM = '2026-12-21'
const CHALLENGE_XP = 40

/** The muscles a challenge can ask for: the ones with an exercise in any gym. */
const ASKED: readonly Muscle[] = [
  'chest',
  'back',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'abs',
]

const REGIONS: readonly (readonly Muscle[])[] = [
  ['chest'],
  ['back'],
  ['front_delts', 'side_delts', 'rear_delts'],
  ['biceps', 'triceps'],
  ['quads', 'hamstrings', 'glutes'],
]

/** What one week had. */
interface Week {
  key: string
  start: Date
  sessions: number
  tonnage: number
  records: number
  fresh: number
  dynamics: number
  minis: number
  muscles: Map<Muscle, number>
}

/**
 * Three challenges for a week, decided by the four before it (so they are the same whenever
 * they are asked for): one to train more, one for the muscle left behind and one to try
 * something else.
 */
export function challengesFor(start: Date, before: readonly Week[]): Challenge[] {
  const number = Math.round(start.getTime() / (7 * 86_400_000))
  const mean = (pick: (w: Week) => number) =>
    before.length ? before.reduce((t, w) => t + pick(w), 0) / before.length : 0

  const sessions: Challenge = {
    kind: 'sessions',
    target: Math.min(4, Math.max(2, Math.round(mean((w) => w.sessions)) + 1)),
  }
  const tons = Math.round((mean((w) => w.tonnage) * 1.1) / 1000)
  const load: Challenge = tons >= 3 ? { kind: 'tonnage', target: tons } : sessions

  const seriesOf = (m: Muscle) => before.reduce((t, w) => t + (w.muscles.get(m) ?? 0), 0)
  const behind = ASKED.toSorted((a, b) => seriesOf(a) - seriesOf(b))
  // The three furthest behind take turns, so it is not the same one for months.
  const muscle = behind[number % 3]!

  const other: readonly Challenge[] = [
    { kind: 'dynamic', target: 1 },
    { kind: 'records', target: 3 },
    { kind: 'new', target: 1 },
    { kind: 'minis', target: 2 },
  ]
  return [
    number % 2 ? load : sessions,
    { kind: 'muscle', muscle, target: 6 },
    other[number % other.length]!,
  ]
}

const valueOf = (c: Challenge, w: Week | undefined): number => {
  if (!w) return 0
  switch (c.kind) {
    case 'sessions':
      return w.sessions
    case 'tonnage':
      return Math.floor(w.tonnage / 100) / 10
    case 'muscle':
      return w.muscles.get(c.muscle!) ?? 0
    case 'records':
      return w.records
    case 'new':
      return w.fresh
    case 'dynamic':
      return w.dynamics
    case 'minis':
      return w.minis
  }
}

/* ───────────── The ledger ───────────── */

export type XpKind = 'session' | 'sets' | 'records' | 'week' | 'challenge'

export interface XpEntry {
  workoutId: string
  date: string
  kind: XpKind
  xp: number
  /** Sets, records or sessions of the week it is for. */
  count: number
}

export interface Rewards {
  xp: number
  level: Level
  ledger: XpEntry[]
  medals: MedalState[]
  /** The challenges of the current week. */
  challenges: ChallengeState[]
}

const SESSION_XP = 50
const SET_XP = 2
const RECORD_XP = 15
/** What the second, the third and the fourth session of a week add. */
const WEEK_XP = [0, 0, 40, 30, 30] as const
/** Beyond this, more sets are not a better session. */
const MAX_SETS = 30
const MAX_MINUTES = 180

export interface RewardsInput {
  workouts: readonly WorkoutFull[]
  sets: readonly LoggedSet[]
  /** Set id → its records (see `recordsBySet`). */
  records: ReadonlyMap<string, readonly unknown[]>
  lookup: (id: string) => Exercise
  now: Date
  bodyweight?: number | null
}

export function rewardsOf(input: RewardsInput): Rewards {
  const { workouts, sets, records, lookup, now } = input
  const byWorkout = new Map<string, LoggedSet[]>()
  for (const s of sets) {
    if (s.kind === 'warmup') continue
    const list = byWorkout.get(s.workoutId)
    if (list) list.push(s)
    else byWorkout.set(s.workoutId, [s])
  }
  const done = workouts
    .filter((w) => w.endedAt && byWorkout.has(w.id))
    .toSorted((a, b) => byText(a.startedAt, b.startedAt))

  const ledger: XpEntry[] = []
  const won: MedalWon[] = []
  const totals: Record<MedalId, number> = {
    sessions: 0,
    streak: 0,
    records: 0,
    tonnage: 0,
    day_tonnage: 0,
    reps: 0,
    variety: 0,
    balance: 0,
    dynamic: 0,
    technique: 0,
    hours: 0,
    challenges: 0,
  }
  const seen = new Set<string>()
  const weeks: Week[] = []
  const balanced = new Set<Week>()
  let kilos = 0
  let minutes = 0
  let run = 0

  const weekOf = (date: Date): Week => {
    const start = startOfLocalWeek(date)
    const key = localDateKey(start)
    const last = weeks.at(-1)
    if (last?.key === key) return last
    const week: Week = {
      key,
      start,
      sessions: 0,
      tonnage: 0,
      records: 0,
      fresh: 0,
      dynamics: 0,
      minis: 0,
      muscles: new Map(),
    }
    // A run of weeks breaks when the one just before this did not get to two sessions.
    if (!last || last.sessions < 2 || localDateKey(addLocalDays(last.start, 7)) !== key) run = 0
    weeks.push(week)
    return week
  }
  /** The four calendar weeks before one, the empty ones left out. */
  const earlierThan = (start: Date) =>
    weeks.filter((w) => w.start < start && w.start >= addLocalDays(start, -28))

  for (const w of done) {
    const mine = byWorkout.get(w.id)!
    const week = weekOf(new Date(w.startedAt))
    const add = (kind: XpKind, xp: number, count: number) =>
      ledger.push({ workoutId: w.id, date: w.startedAt, kind, xp, count })
    const asked =
      week.key >= CHALLENGES_FROM ? challengesFor(week.start, earlierThan(week.start)) : []
    const met = asked.map((c) => valueOf(c, week) >= c.target)

    const exercisesById = Object.fromEntries(mine.map((s) => [s.exerciseId, lookup(s.exerciseId)]))
    const kg = tonnage(mine, {
      exercisesById,
      bodyweight: w.bodyweight ?? input.bodyweight ?? null,
    })
    const beaten = new Set(mine.filter((s) => records.get(s.id)?.length).map((s) => s.exerciseId))
    const minis = mine.filter((s) => s.kind === 'drop').length

    week.sessions++
    week.tonnage += kg
    week.records += beaten.size
    week.minis += minis
    if (isDynamicWorkout(w) || w.plan.some((s) => s.dynamic)) week.dynamics++
    for (const s of mine) {
      if (!seen.has(s.exerciseId)) {
        seen.add(s.exerciseId)
        week.fresh++
      }
      // Whole sets of the main muscles: a challenge that counts halves cannot be followed.
      if (isEffectiveSet(s))
        for (const m of exercisesById[s.exerciseId]!.primary)
          week.muscles.set(m, (week.muscles.get(m) ?? 0) + 1)
    }

    add('session', SESSION_XP, 1)
    const counted = Math.min(MAX_SETS, mine.length)
    add('sets', counted * SET_XP, counted)
    if (beaten.size) add('records', beaten.size * RECORD_XP, beaten.size)
    const bonus = WEEK_XP[week.sessions] ?? 0
    if (bonus) add('week', bonus, week.sessions)
    asked.forEach((c, i) => {
      if (met[i] || valueOf(c, week) < c.target) return
      add('challenge', CHALLENGE_XP, 1)
      totals.challenges++
    })

    kilos += kg
    if (week.sessions === 2) run++
    const whole =
      REGIONS.every((r) => r.some((m) => week.muscles.has(m))) && !balanced.has(week) ? 1 : 0
    if (whole) balanced.add(week)
    totals.sessions++
    totals.streak = Math.max(totals.streak, run)
    totals.records += beaten.size
    totals.tonnage = Math.floor(kilos / 1000)
    totals.day_tonnage = Math.max(totals.day_tonnage, Math.floor(kg / 100) / 10)
    totals.reps += mine.reduce(
      (t, s) => t + (exercisesById[s.exerciseId]!.timed ? 0 : (s.reps ?? 0)),
      0,
    )
    totals.variety = seen.size
    totals.balance += whole
    totals.dynamic += w.plan.some((s) => s.dynamic) ? 1 : 0
    totals.technique += minis
    // A session left open overnight is not nine hours of training.
    minutes += Math.min(MAX_MINUTES, (Date.parse(w.endedAt!) - Date.parse(w.startedAt)) / 60_000)
    totals.hours = Math.floor(minutes / 60)

    for (const { id, tiers } of MEDALS)
      tiers.forEach((tier, i) => {
        if (totals[id] >= tier && !won.some((m) => m.id === id && m.tier === i))
          won.push({ id, tier: i, date: w.startedAt, workoutId: w.id })
      })
  }

  const thisWeek = startOfLocalWeek(now)
  const current = weeks.find((w) => w.key === localDateKey(thisWeek))
  const xp = ledger.reduce((t, e) => t + e.xp, 0)
  return {
    xp,
    level: levelOf(xp),
    ledger,
    medals: MEDALS.map((info) => ({
      info,
      value: totals[info.id],
      won: won.filter((m) => m.id === info.id),
      next: info.tiers.find((t) => totals[info.id] < t) ?? null,
    })),
    challenges: challengesFor(thisWeek, earlierThan(thisWeek)).map((c) => {
      const value = valueOf(c, current)
      return { ...c, value, done: value >= c.target }
    }),
  }
}

/* ───────────── What a session gave ───────────── */

export interface Gain {
  xp: number
  entries: XpEntry[]
  medals: { info: MedalInfo; tier: number }[]
  /** Level before and after it, with everything done up to then. */
  before: Level
  after: Level
}

/** What one session gave, as things stood right after it. */
export function gainOf(rewards: Rewards, workoutId: string): Gain | null {
  const first = rewards.ledger.findIndex((e) => e.workoutId === workoutId)
  if (first === -1) return null
  const entries = rewards.ledger.filter((e) => e.workoutId === workoutId)
  const base = rewards.ledger.slice(0, first).reduce((t, e) => t + e.xp, 0)
  const xp = entries.reduce((t, e) => t + e.xp, 0)
  return {
    xp,
    entries,
    medals: rewards.medals.flatMap((m) =>
      m.won.filter((w) => w.workoutId === workoutId).map((w) => ({ info: m.info, tier: w.tier })),
    ),
    before: levelOf(base),
    after: levelOf(base + xp),
  }
}
