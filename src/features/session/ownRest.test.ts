import { describe, expect, it } from 'vitest'
import type { WorkoutFull } from '@/data/rows'
import type { LoggedSet, Slot } from '@/domain/types'
import { ownRests, restToOffer, withOwnRest } from './ownRest'

const START = Date.parse('2026-12-23T18:00:00.000Z')
const workout = {
  id: 'w',
  startedAt: '2026-12-23T18:00:00.000Z',
  endedAt: '2026-12-23T19:00:00.000Z',
} as WorkoutFull
const lookup = (id: string) => ({ compound: id.startsWith('press') })

let n = 0
/** Sets of one exercise at those seconds from the start. */
const sets = (exerciseId: string, at: number[], over: Partial<LoggedSet> = {}): LoggedSet[] =>
  at.map((sec, setIndex) => ({
    id: `s${++n}`,
    workoutId: 'w',
    exerciseId,
    exerciseIndex: 0,
    setIndex,
    kind: 'work',
    weight: 60,
    reps: 8,
    rir: 1,
    doneAt: new Date(START + sec * 1000).toISOString(),
    ...over,
  }))
const slot = (exerciseId: string, restSec: number, over: Partial<Slot> = {}): Slot => ({
  id: exerciseId,
  exerciseId,
  sets: 4,
  repMin: 6,
  repMax: 10,
  rir: 2,
  restSec,
  ...over,
})

describe('ownRests', () => {
  it('takes the usual gap minus the set, in steps of 15 s', () => {
    const own = ownRests(sets('press', [0, 246, 507, 816, 1078]), [workout], lookup)
    // Gaps 246, 261, 309, 262 → 262 − 40 = 222.
    expect(own('press')).toBe(225)
    // Another press goes by its kind; a curl has nothing to go by.
    expect(own('press-incline')).toBe(225)
    expect(own('curl')).toBeNull()
  })
  it('leaves out sets logged together, breaks and warm-ups', () => {
    const own = ownRests(
      [...sets('press', [0, 3, 5, 1500, 1700]), ...sets('press', [1900, 2100], { kind: 'warmup' })],
      [workout],
      lookup,
    )
    expect(own('press')).toBeNull()
  })
  it('does not count the change to another exercise', () => {
    const own = ownRests(
      [...sets('press', [0, 400, 800]), ...sets('fly', [200, 600, 1000])],
      [workout],
      lookup,
    )
    expect(own('press')).toBeNull()
  })
})

describe('restToOffer', () => {
  const own = () => 225
  it('speaks only when the difference is worth it', () => {
    expect(restToOffer(slot('press', 120), own)).toBe(225)
    expect(restToOffer(slot('press', 195), own)).toBeNull()
    expect(restToOffer(undefined, own)).toBeNull()
    expect(restToOffer(slot('press', 120, { superset: 'A' }), own)).toBeNull()
  })
  it('sets the rests of the whole session at once', () => {
    const plan = [slot('press', 120), slot('fly', 210), slot('x', 60, { superset: 'A' })]
    expect(withOwnRest(plan, own).map((s) => s.restSec)).toEqual([225, 210, 60])
  })
})
