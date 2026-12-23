import { describe, expect, it } from 'vitest'
import { exerciseById } from '@/content/exercises'
import type { Program, WorkoutFull } from '@/data/rows'
import type { LoggedSet } from '@/domain/types'
import { fallbackExercise } from '@/features/exercise/lookup'
import {
  FREE_WORKOUT,
  ownRoutines,
  programFromRoutines,
  sessionFocus,
  trainsOwnWay,
} from './routines'

const lookup = (id: string) => exerciseById(id) ?? fallbackExercise(id)

type Done = [exerciseId: string, sets: number, reps?: number]

let n = 0
/** A finished session of 40 minutes and its sets, 50 kg each. */
function session(day: string, done: Done[], extra: Partial<WorkoutFull> = {}) {
  const id = `w${++n}`
  const startedAt = `${day}T18:00:00.000Z`
  const workout: WorkoutFull = {
    id,
    name: FREE_WORKOUT,
    programId: null,
    dayId: null,
    startedAt,
    endedAt: `${day}T18:40:00.000Z`,
    notes: null,
    sessionRpe: null,
    bodyweight: null,
    deload: false,
    plan: [],
    ...extra,
  }
  const sets = done.flatMap(([exerciseId, count, reps = 10], exerciseIndex) =>
    Array.from({ length: count }, (_, setIndex): LoggedSet => ({
      id: `${id}-${exerciseIndex}-${setIndex}`,
      workoutId: id,
      exerciseId,
      exerciseIndex,
      setIndex,
      kind: 'work',
      weight: 50,
      reps,
      rir: 1,
      doneAt: startedAt,
    })),
  )
  return { workout, sets }
}

const all = (list: ReturnType<typeof session>[]) => ({
  workouts: list.map((s) => s.workout),
  sets: list.flatMap((s) => s.sets),
})

const NOW = new Date('2026-12-22T10:00:00Z')
const BACK: Done[] = [
  ['lat-pulldown', 4],
  ['plate-loaded-row', 4],
  ['reverse-pec-deck', 3],
  ['machine-preacher-curl', 3],
]
const CHEST: Done[] = [
  ['plate-loaded-chest-press', 4],
  ['dumbbell-fly', 3],
  ['triceps-pushdown', 3],
]
const LEGS: Done[] = [
  ['leg-press', 4],
  ['leg-extension', 3],
  ['seated-leg-curl', 3],
]

describe('sessionFocus', () => {
  const focus = (done: Done[]) => sessionFocus(session('2026-12-01', done).sets, lookup)

  it('names a session after what it trained', () => {
    expect(focus(BACK)).toEqual({ title: 'Espalda y bíceps', main: 'Espalda' })
    expect(focus(CHEST)).toEqual({ title: 'Pecho y tríceps', main: 'Pecho' })
    expect(focus(LEGS)).toEqual({ title: 'Pierna', main: 'Pierna' })
  })

  it('counts the rear delt as back on a back day and as shoulder on its own', () => {
    expect(
      focus([
        ['reverse-pec-deck', 3],
        ['lateral-raise', 3],
      ]),
    ).toEqual({ title: 'Hombro', main: 'Hombro' })
  })

  it('does not name an aside, nor a mix after one of its parts', () => {
    expect(focus([...LEGS, ['triceps-pushdown', 1]])!.title).toBe('Pierna')
    expect(
      focus([
        ['plate-loaded-chest-press', 3],
        ['lat-pulldown', 3],
        ['machine-preacher-curl', 3],
        ['lateral-raise', 2],
      ]),
    ).toEqual({ title: 'Torso', main: null })
  })

  it('leaves warm-ups out and says nothing without work sets', () => {
    const { sets } = session('2026-12-01', LEGS)
    expect(
      sessionFocus(
        sets.map((s) => ({ ...s, kind: 'warmup' })),
        lookup,
      ),
    ).toBeNull()
    expect(sessionFocus([], lookup)).toBeNull()
  })
})

describe('ownRoutines', () => {
  it('finds what repeats, the one waiting longest first', () => {
    const { workouts, sets } = all([
      session('2026-12-03', BACK),
      session('2026-12-07', CHEST),
      session('2026-12-10', LEGS),
      session('2026-12-17', CHEST),
      session('2026-12-19', BACK),
      session('2026-12-20', LEGS),
    ])
    const routines = ownRoutines(workouts, sets, lookup, NOW)
    expect(routines.map((r) => [r.name, r.times])).toEqual([
      ['Pecho y tríceps', 2],
      ['Espalda y bíceps', 2],
      ['Pierna', 2],
    ])
  })

  it('takes the usual exercises, in order, with the sets and reps really done', () => {
    const { workouts, sets } = all([
      session('2026-12-01', [
        ['leg-press', 4, 14],
        ['leg-extension', 3],
        ['seated-leg-curl', 3],
      ]),
      session('2026-12-10', [
        ['leg-press', 4, 14],
        ['leg-extension', 3],
        ['hip-abduction', 3],
      ]),
      session('2026-12-20', [
        ['leg-press', 5, 14],
        ['leg-extension', 2],
        ['triceps-pushdown', 5],
      ]),
    ])
    const [legs] = ownRoutines(workouts, sets, lookup, NOW)
    expect(legs!.slots.map((s) => s.exerciseId)).toEqual([
      'leg-press',
      'leg-extension',
      'hip-abduction',
    ])
    expect(legs!.slots[0]).toMatchObject({ sets: 4, repMin: 10, repMax: 15 })
  })

  it('names it after the exercises it has', () => {
    const { workouts, sets } = all([
      session('2026-12-01', [...LEGS, ['triceps-pushdown', 2]]),
      session('2026-12-07', [
        ['plate-loaded-chest-press', 4],
        ['dumbbell-fly', 3],
        ['pec-deck', 3],
        ['triceps-pushdown', 3],
      ]),
      session('2026-12-10', LEGS),
      session('2026-12-17', [
        ['plate-loaded-chest-press', 4],
        ['dumbbell-fly', 3],
        ['pec-deck', 3],
        ['rope-pushdown', 3],
      ]),
      session('2026-12-19', LEGS),
    ])
    const [chest, legs] = ownRoutines(workouts, sets, lookup, NOW)
    expect(chest!.name).toBe('Pecho y tríceps')
    expect(chest!.slots.some((s) => lookup(s.exerciseId).primary[0] === 'triceps')).toBe(true)
    expect(legs!.name).toBe('Pierna')
  })

  it('needs two sessions in two months, and two alike when they are a mix', () => {
    const { workouts, sets } = all([
      session('2026-08-20', LEGS),
      session('2026-12-20', LEGS),
      session('2026-12-11', [
        ['plate-loaded-chest-press', 3],
        ['lat-pulldown', 3],
        ['machine-preacher-curl', 3],
      ]),
      session('2026-12-13', [
        ['dumbbell-fly', 3],
        ['plate-loaded-row', 3],
        ['triceps-pushdown', 3],
      ]),
    ])
    expect(ownRoutines(workouts, sets, lookup, NOW)).toEqual([])
  })
})

describe('trainsOwnWay', () => {
  const program: Program = {
    id: 'p',
    name: 'P',
    templateId: null,
    mesoWeeks: 5,
    startedOn: '2026-10-01',
    archived: false,
    days: [],
  }
  const free = (day: string) => session(day, LEGS).workout
  const planned = (day: string) => session(day, LEGS, { programId: 'p', dayId: 'd' }).workout

  it('needs three of the last four sessions outside the program', () => {
    const own = [free('2026-12-11'), planned('2026-12-17'), free('2026-12-19'), free('2026-12-20')]
    expect(trainsOwnWay(own, program)).toBe(true)
    expect(trainsOwnWay([...own, planned('2026-12-21')], program)).toBe(false)
    expect(trainsOwnWay([], program)).toBe(false)
    expect(trainsOwnWay([], null)).toBe(true)
  })
})

it('turns the routines into a program that keeps their order', () => {
  const { workouts, sets } = all([
    session('2026-12-03', BACK),
    session('2026-12-10', LEGS),
    session('2026-12-19', BACK),
    session('2026-12-20', LEGS),
  ])
  let k = 0
  const p = programFromRoutines(
    ownRoutines(workouts, sets, lookup, NOW),
    '2026-12-22',
    () => `id${++k}`,
  )
  expect(p.days.map((d) => [d.name, d.weekday])).toEqual([
    ['Espalda y bíceps', null],
    ['Pierna', null],
  ])
  const ids = p.days.flatMap((d) => [d.id, ...d.slots.map((s) => s.id)])
  expect(new Set(ids).size).toBe(ids.length)
})

it('keeps a movement done every time, whichever the machine', () => {
  const chest = (incline: string, second: Done): Done[] => [
    ['plate-loaded-chest-press', 4],
    [incline, 4],
    ['low-cable-fly', 3],
    second,
  ]
  const { workouts, sets } = all([
    session('2026-12-01', chest('smith-incline-press', ['triceps-pushdown', 3])),
    session('2026-12-07', chest('incline-dumbbell-press', ['dumbbell-fly', 3])),
    session('2026-12-20', chest('plate-loaded-incline-press', ['triceps-pushdown', 3])),
  ])
  const [r] = ownRoutines(workouts, sets, lookup, NOW)
  // Three inclines, once each: the last one done has the place.
  expect(r!.slots.map((s) => s.exerciseId)).toEqual([
    'plate-loaded-chest-press',
    'plate-loaded-incline-press',
    'low-cable-fly',
    'triceps-pushdown',
  ])
})

describe('a routine learns from how it was done', () => {
  const PUSH: Done[] = [
    ['plate-loaded-chest-press', 4],
    ['plate-loaded-incline-press', 4],
    ['low-cable-fly', 3],
  ]
  it('follows the order of the clock and keeps the rest chosen', () => {
    const day = (date: string) => {
      const s = session(date, PUSH)
      // The incline went first: the other machine was taken.
      const order = [1, 0, 2]
      return {
        workout: {
          ...s.workout,
          plan: PUSH.map(([exerciseId], i) => ({
            id: `s${i}`,
            exerciseId,
            sets: 4,
            repMin: 6,
            repMax: 10,
            rir: 2,
            restSec: 225,
          })),
        },
        sets: s.sets.map((x) => ({
          ...x,
          doneAt: `${date}T18:${order[x.exerciseIndex]}${x.setIndex}:00.000Z`,
        })),
      }
    }
    const { workouts, sets } = all([day('2026-12-14'), day('2026-12-20')])
    const [r] = ownRoutines(workouts, sets, lookup, NOW)
    expect(r!.slots.map((s) => s.exerciseId)).toEqual([
      'plate-loaded-incline-press',
      'plate-loaded-chest-press',
      'low-cable-fly',
    ])
    expect(r!.slots.every((s) => s.restSec === 225)).toBe(true)
  })
})
