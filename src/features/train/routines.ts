/**
 * The person's own split, read from what they do. Training without following the program still
 * has an order (back and biceps, chest and triceps, legs…): the sessions say what they were
 * about, the ones that repeat are routines, and the one waiting longest is the next. Pure
 * functions: the clock comes in as `now`.
 */
import type { Program, WorkoutFull } from '@/data/rows'
import { isDynamicWorkout } from '@/domain/training'
import type { Exercise, LoggedSet, Muscle, ProgramDay } from '@/domain/types'
import { slotFor, supersetOrder, tidySupersets, topSets } from '@/features/session/model'
import { byText } from '@/lib/compare'
import { jaccard } from './dayMatch'
import { setsByWorkout } from './history'

/** The name a session starts with when it is not a day of a program. */
export const FREE_WORKOUT = 'Entreno libre'

type Zone = 'Pecho' | 'Espalda' | 'Pierna' | 'Hombro' | 'Bíceps' | 'Tríceps' | 'Core'
type Lookup = (id: string) => Exercise

/** Muscles that say what a session was about. Lower back and forearms work in all of them. */
const ZONE_OF: Partial<Record<Muscle, Zone>> = {
  chest: 'Pecho',
  back: 'Espalda',
  traps: 'Espalda',
  quads: 'Pierna',
  hamstrings: 'Pierna',
  glutes: 'Pierna',
  adductors: 'Pierna',
  calves: 'Pierna',
  front_delts: 'Hombro',
  side_delts: 'Hombro',
  rear_delts: 'Hombro',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  abs: 'Core',
}

export interface Focus {
  /** «Espalda y bíceps», «Pierna», «Torso». */
  title: string
  /** The zone with at least half of the sets, or null when the session was a mix. */
  main: Zone | null
}

/** Under this share of the sets a zone is an aside, not what the session was about. */
const NAMED_SHARE = 0.12

/** What a session was about, from its work sets; null when they do not say. */
export const sessionFocus = (sets: readonly LoggedSet[], lookup: Lookup): Focus | null =>
  focusOf(
    sets.filter((s) => s.kind !== 'warmup').map((s) => [s.exerciseId, 1]),
    lookup,
  )

/** The same from exercises and how many sets each has. */
function focusOf(work: readonly (readonly [string, number])[], lookup: Lookup): Focus | null {
  const count = new Map<Zone, number>()
  const add = (zone: Zone, n: number) => count.set(zone, (count.get(zone) ?? 0) + n)
  let rear = 0
  for (const [exerciseId, sets] of work) {
    const muscle = lookup(exerciseId).primary[0]
    const zone = muscle && ZONE_OF[muscle]
    if (muscle === 'rear_delts') rear += sets
    else if (zone) add(zone, sets)
  }
  // The rear delt is trained with the back; on a day without back, it is shoulder.
  if (rear) add((count.get('Espalda') ?? 0) >= rear ? 'Espalda' : 'Hombro', rear)

  const zones = [...count].toSorted((a, b) => b[1] - a[1])
  const total = zones.reduce((t, [, n]) => t + n, 0)
  const [first, second] = zones
  if (!first) return null
  const pair = second ? `${first[0]} y ${second[0].toLowerCase()}` : first[0]
  if (first[1] >= total / 2) {
    const named = second && second[1] >= 2 && second[1] / total >= NAMED_SHARE
    return { title: named ? pair : first[0], main: first[0] }
  }
  if (first[1] + second![1] >= total * 0.75) return { title: pair, main: null }
  return { title: count.has('Pierna') ? 'Cuerpo completo' : 'Torso', main: null }
}

/** A session of the person's own that repeats, as a day ready to train. */
export interface Routine extends ProgramDay {
  last: WorkoutFull
  /** Sessions like it in the window looked at. */
  times: number
}

/** How far back a routine is looked for. */
const WINDOW_DAYS = 60
/** Sessions a routine is built from: the latest say best what is done now. */
const RECENT = 4
/** Sessions of a mix (no main zone) are the same routine when they share this much. */
const MIX_OVERLAP = 0.5
const DAY_MS = 86_400_000

interface Session {
  workout: WorkoutFull
  work: LoggedSet[]
  ids: string[]
  focus: Focus
}

const median = (xs: readonly number[]) => xs.toSorted((a, b) => a - b)[xs.length >> 1] ?? 0

/** The usual rep ranges; an exercise takes the one its reps really fall in. */
const RANGES = [
  [5, 8],
  [6, 10],
  [8, 12],
  [10, 15],
  [12, 20],
] as const

function repRange(reps: number, usual: readonly [number, number]): readonly [number, number] {
  if (!reps || (reps >= usual[0] && reps <= usual[1])) return usual
  const off = ([lo, hi]: readonly [number, number]) => Math.abs((lo + hi) / 2 - reps)
  return RANGES.reduce((best, r) => (off(r) < off(best) ? r : best))
}

/**
 * The movement behind an exercise: an incline press is one thing on the Smith machine, with
 * dumbbells or with plates. Which one is free changes every week; that it is done does not.
 */
const movementOf = (e: Exercise) =>
  `${e.pattern}|${e.primary[0]}|${e.compound && /incline/.test(e.id) ? 'incline' : ''}`

/** The exercises usually done in those sessions (newest first), in the order they are done. */
function usualSlots(sessions: readonly Session[], lookup: Lookup) {
  const recent = sessions.slice(0, RECENT)
  const main = recent[0]!.focus.main
  /** The slot of the last time the exercise was done: its technique and its rest were chosen. */
  const slotOf = (id: string) =>
    recent
      .find((s) => s.ids.includes(id))
      ?.workout.plan.find((p) => p.exerciseId === id && !p.dynamic)
  interface Found {
    score: number
    places: number[]
    sets: number[]
    reps: number[]
    /** Sessions since it was last done. */
    age: number
  }
  const found = new Map<string, Found>()
  /** What is done, whichever the machine: the first incline press of the day, the second row… */
  const seats = new Map<string, { score: number; places: number[]; movement: string }>()
  recent.forEach(({ work, ids }, age) => {
    const weight = 1 - age * 0.2
    const times = new Map<string, number>()
    ids.forEach((id, place) => {
      const e = found.get(id) ?? { score: 0, places: [], sets: [], reps: [], age }
      const mine = work.filter((s) => s.exerciseId === id)
      e.score += weight
      e.places.push(place / ids.length)
      e.sets.push(mine.length)
      e.reps.push(...topSets(mine).flatMap((s) => s.reps ?? []))
      found.set(id, e)
      const movement = movementOf(lookup(id))
      const nth = times.get(movement) ?? 0
      times.set(movement, nth + 1)
      const key = `${movement}#${nth}`
      const seat = seats.get(key) ?? { score: 0, places: [], movement }
      seat.score += weight
      seat.places.push(place / ids.length)
      seats.set(key, seat)
    })
  })
  const zoneOf = (id: string) => ZONE_OF[lookup(id).primary[0]!]
  /** The big lifts of the day's muscle: kept when in doubt, and done first, while fresh. */
  const isBig = (id: string) => zoneOf(id) === main && lookup(id).compound
  // Each seat goes to its most usual exercise; the last one done, when it is a draw.
  const usual = [...found].toSorted(
    ([, x], [, y]) => y.score - x.score || x.age - y.age || median(x.places) - median(y.places),
  )
  const taken = new Set<string>()
  const ranked = [...seats.values()]
    .toSorted((x, y) => y.score - x.score)
    .flatMap((seat) => {
      const hit = usual.find(([id]) => !taken.has(id) && movementOf(lookup(id)) === seat.movement)
      if (!hit) return []
      const [id, { sets, reps }] = hit
      taken.add(id)
      const score = seat.score + (zoneOf(id) === main ? 0.3 : 0) + (isBig(id) ? 0.3 : 0)
      return [{ id, sets, reps, places: seat.places, score }]
    })
    .toSorted((x, y) => y.score - x.score || byText(x.id, y.id))
  const size = Math.max(3, median(recent.map((s) => s.ids.length)))
  const picked = ranked.slice(0, size)
  // The triceps that closes chest day after chest day has its place, even when its exercise
  // changes each time: it takes the one of the least usual exercise of a zone with several.
  for (const e of ranked.slice(size)) {
    const zone = zoneOf(e.id)
    if (!zone || picked.some((p) => zoneOf(p.id) === zone)) continue
    const days = recent.filter((s) => s.ids.some((id) => zoneOf(id) === zone)).length
    if (days < Math.max(2, recent.length / 2)) continue
    const spare = picked.findLastIndex(
      (p, i) => picked.findIndex((q) => zoneOf(q.id) === zoneOf(p.id)) !== i,
    )
    if (spare !== -1) picked.splice(spare, 1)
    picked.push(e)
  }
  const slots = picked
    .toSorted(
      (a, b) => Number(isBig(b.id)) - Number(isBig(a.id)) || median(a.places) - median(b.places),
    )
    .map(({ id, sets, reps }) => {
      const slot = slotFor(lookup(id))
      const [repMin, repMax] = repRange(median(reps), [slot.repMin, slot.repMax])
      const before = slotOf(id)
      // Letters are per session: the same one on two days is not the same superset.
      const { workout } = recent.find((s) => s.ids.includes(id))!
      return {
        ...slot,
        sets: Math.min(5, Math.max(2, median(sets))),
        repMin,
        repMax,
        ...(before ? { restSec: before.restSec } : {}),
        ...(before?.technique ? { technique: before.technique } : {}),
        ...(before?.superset ? { superset: `${workout.id}${before.superset}` } : {}),
      }
    })
  const tidy = tidySupersets(slots)
  const pairs = supersetOrder(tidy).map((i) => tidy[i]!)
  const letters = [...new Set(pairs.flatMap((s) => s.superset ?? []))]
  return pairs.map((s) =>
    s.superset ? { ...s, superset: 'ABCDEFGH'[letters.indexOf(s.superset)] ?? 'A' } : s,
  )
}

/**
 * The person's routines: sessions of the last two months about the same thing, done at least
 * twice. The one waiting longest goes first, which is the one that comes next.
 */
export function ownRoutines(
  workouts: readonly WorkoutFull[],
  sets: readonly LoggedSet[],
  lookup: Lookup,
  now: Date,
): Routine[] {
  const since = now.getTime() - WINDOW_DAYS * DAY_MS
  const byWorkout = setsByWorkout(sets)
  const groups = new Map<string, Session[]>()
  const recent = workouts
    .filter((w) => w.endedAt && Date.parse(w.startedAt) >= since)
    .toSorted((a, b) => byText(b.startedAt, a.startedAt))
  for (const workout of recent) {
    const work = (byWorkout.get(workout.id) ?? [])
      .filter((s) => s.kind !== 'warmup' && s.kind !== 'drop' && !s.paced)
      // As it was done, not as it was planned: with the machine taken, another goes first.
      .toSorted((a, b) => byText(a.doneAt, b.doneAt) || a.setIndex - b.setIndex)
    const focus = sessionFocus(work, lookup)
    if (!focus) continue
    const session = { workout, work, ids: [...new Set(work.map((s) => s.exerciseId))], focus }
    const key = focus.main ?? focus.title
    const group = groups.get(key)
    if (!group) groups.set(key, [session])
    else if (focus.main || jaccard(session.ids, group[0]!.ids) >= MIX_OVERLAP) group.push(session)
  }
  return [...groups]
    .filter(([, sessions]) => sessions.length >= 2)
    .map(([id, sessions]) => {
      const slots = usualSlots(sessions, lookup)
      return {
        id,
        // After the exercises it has, so the name never promises a muscle that is not there.
        name:
          focusOf(
            slots.map((s) => [s.exerciseId, s.sets]),
            lookup,
          )?.title ?? id,
        focus: '',
        weekday: null,
        slots,
        last: sessions[0]!.workout,
        times: sessions.length,
      }
    })
    .toSorted((a, b) => byText(a.last.startedAt, b.last.startedAt))
}

/**
 * Whether the person trains their own way: three of the last four finished sessions were not
 * days of the program. Then Hoy leads with their routines; going back to the program, the
 * program leads again on its own.
 */
export function trainsOwnWay(workouts: readonly WorkoutFull[], program: Program | null): boolean {
  if (!program) return true
  const last = workouts
    // A dynamic workout is on top of either way: it does not say which one is followed.
    .filter((w) => w.endedAt && !isDynamicWorkout(w))
    .toSorted((a, b) => byText(b.startedAt, a.startedAt))
    .slice(0, 4)
  return last.filter((w) => w.programId !== program.id).length >= 3
}

/** The routines as a program: their order is the rotation, no weekdays. */
export function programFromRoutines(
  routines: readonly Routine[],
  today: string,
  newId: () => string,
): Program {
  return {
    id: newId(),
    name: 'Mi rutina',
    templateId: null,
    mesoWeeks: 5,
    startedOn: today,
    archived: false,
    days: routines.map(({ name, focus, weekday, slots }) => ({
      id: newId(),
      name,
      focus,
      weekday,
      slots: slots.map((s) => ({ ...s, id: newId() })),
    })),
  }
}
