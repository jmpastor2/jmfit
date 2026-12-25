import { describe, expect, it } from 'vitest'
import type { LoggedSet, SetTarget } from '../types'
import {
  learnShape,
  miniTargets,
  minisOf,
  nextInShape,
  ownTechnique,
  shapeLike,
  shapeWork,
  stepOf,
  techniquesFor,
  topsOf,
} from './technique'

const bench = { increment: 2.5, equipment: 'barbell' as const }
const work = (n: number, weight: number | null = 80): SetTarget[] =>
  Array.from({ length: n }, (_, i) => ({
    setIndex: i,
    kind: 'work',
    weight,
    repMin: 6,
    repMax: 8,
    rir: 2,
  }))

describe('shapeWork', () => {
  it('climbs to the heaviest set, with more reps on the lighter ones', () => {
    const p = shapeWork(work(4), 'pyramid', bench)
    expect(p.map((t) => t.weight)).toEqual([67.5, 72.5, 75, 80])
    expect(p.map((t) => t.repMin)).toEqual([12, 10, 8, 6])
    // Every set stays a work set for the progression (85 % of the heaviest, give or take a disc).
    expect(p[0]!.weight! / 80).toBeGreaterThan(0.84)
  })

  it('starts heavy in a reverse pyramid', () => {
    const p = shapeWork(work(3), 'reverse', bench)
    expect(p.map((t) => t.weight)).toEqual([80, 72.5, 65])
    expect(p.map((t) => t.repMax)).toEqual([8, 10, 12])
  })

  it('leaves straight sets, single sets and first times alone', () => {
    expect(shapeWork(work(3), undefined, bench)).toEqual(work(3))
    expect(shapeWork(work(1), 'pyramid', bench)).toEqual(work(1))
    expect(shapeWork(work(3, null), 'pyramid', bench).map((t) => t.weight)).toEqual([
      null,
      null,
      null,
    ])
  })
})

/** A session as it was done: load × reps. */
const climbed = (...sets: [number, number][]) => ({
  date: '2026-12-23T20:00:00Z',
  sets: [],
  climb: sets.map(([weight, reps], i): LoggedSet => ({
    id: `c${i}`,
    workoutId: 'w',
    exerciseId: 'press',
    exerciseIndex: 0,
    setIndex: i,
    kind: 'work',
    weight,
    reps,
    rir: 1,
    doneAt: '2026-12-23T20:00:00Z',
  })),
})

describe('learnShape', () => {
  it('reads the pyramid from the last session that climbed', () => {
    const flat = climbed([80, 8], [80, 8], [80, 7])
    const up = climbed([50, 14], [70, 12], [90, 8], [100, 6])
    expect(learnShape([flat, up], 'pyramid')?.map((s) => s.weight)).toEqual([50, 70, 90, 100])
    expect(learnShape([up], 'reverse')).toBeNull()
    expect(learnShape([climbed([100, 6], [80, 10], [70, 12])], 'reverse')).toHaveLength(3)
  })
  it('says nothing without a real climb', () => {
    expect(learnShape([climbed([80, 8], [80, 8])], 'pyramid')).toBeNull()
    expect(learnShape([climbed([50, 10], [100, 5], [60, 10], [100, 5])], 'pyramid')).toBeNull()
    expect(learnShape([], 'pyramid')).toBeNull()
  })
})

describe('shapeLike', () => {
  const mine = learnShape([climbed([50, 14], [70, 12], [90, 8], [100, 6])], 'pyramid')!
  const loads = (heavy: SetTarget[], count: number) =>
    shapeLike(mine, heavy, count, { increment: 5, equipment: 'machine' }).map((t) => t.weight)

  it('repeats the steps as they were while the top is the same', () => {
    const p = shapeLike(mine, work(1, 100), 4, { increment: 5, equipment: 'machine' })
    expect(p.map((t) => t.weight)).toEqual([50, 70, 90, 100])
    expect(p.map((t) => t.repMin)).toEqual([14, 12, 8, 6])
  })
  it('keeps the plates of the light steps when only the top goes up', () => {
    expect(loads(work(1, 105), 4)).toEqual([50, 70, 90, 105])
  })
  it('spreads the steps with fewer sets and repeats the top with more', () => {
    expect(loads(work(1, 100), 3)).toEqual([50, 90, 100])
    expect(loads(work(1, 100), 2)).toEqual([50, 100])
    expect(loads(work(1, 100), 5)).toEqual([50, 70, 90, 100, 100])
  })
  it('gives each set at the top its own target', () => {
    const two = learnShape([climbed([40, 12], [60, 12], [80, 9], [80, 6])], 'pyramid')
    expect(topsOf(two)).toBe(2)
    const heavy = [
      { ...work(1, 80)[0]!, repMin: 10 },
      { ...work(1, 80)[0]!, repMin: 7 },
    ]
    const p = shapeLike(two!, heavy, 4, bench)
    expect(p.map((t) => `${t.weight}×${t.repMin}`)).toEqual(['40×12', '60×12', '80×10', '80×7'])
  })
})

describe('nextInShape', () => {
  it('never asks for more than the top of the day because a light step was heavier', () => {
    const [, , c, d] = shapeWork(work(4), 'pyramid', bench)
    expect(nextInShape(d!, c!, { weight: 80 }, 80).weight).toBe(80)
    expect(nextInShape(d!, c!, { weight: 85 }, 80).weight).toBe(85)
  })
  it('moves the rest of the pyramid with the load really used', () => {
    const [a, b] = shapeWork(work(4), 'pyramid', bench)
    expect(nextInShape(b!, a!, { weight: 70 }).weight).toBe(75)
    expect(nextInShape(b!, a!, { weight: 67.5 }).weight).toBe(72.5)
  })
})

describe('miniTargets', () => {
  it('drops a fifth of the load each time', () => {
    const m = miniTargets('drop', { weight: 50, reps: 10 }, bench, 4)
    expect(m.map((t) => t.weight)).toEqual([40, 32.5])
    expect(m.every((t) => t.kind === 'drop' && t.rir === 0)).toBe(true)
    expect(m.map((t) => t.setIndex)).toEqual([4, 5])
  })

  it('always drops at least one step, and never below zero', () => {
    const stack = { increment: 5, equipment: 'machine' as const }
    expect(miniTargets('drop', { weight: 10, reps: 12 }, stack, 0).map((t) => t.weight)).toEqual([
      5, 0,
    ])
  })

  it('keeps the load in rest-pause and myo-reps', () => {
    expect(miniTargets('rest_pause', { weight: 50, reps: 9 }, bench, 0)).toHaveLength(2)
    const myo = miniTargets('myo', { weight: 20, reps: 15 }, bench, 0)
    expect(myo.map((t) => [t.weight, t.repMin])).toEqual([
      [20, 5],
      [20, 5],
      [20, 5],
      [20, 5],
    ])
    expect(minisOf('pyramid')).toBe(0)
  })
})

describe('techniquesFor', () => {
  it('offers what the exercise allows', () => {
    expect(techniquesFor(bench)).toHaveLength(5)
    expect(
      techniquesFor({ increment: 2.5, equipment: 'bodyweight', bodyweight: true }).map((t) => t.id),
    ).toEqual(['rest_pause', 'myo'])
    expect(techniquesFor({ increment: 5, equipment: 'bodyweight', timed: true })).toEqual([])
  })
})

describe('ownTechnique', () => {
  const machine = { increment: 5, equipment: 'machine' as const }
  const flat = climbed([60, 9], [60, 10], [60, 8])
  const up = climbed([60, 10], [70, 8], [75, 6], [80, 6])
  it('does the exercise the way it was done the last time', () => {
    expect(ownTechnique([up, flat], machine)).toBe('pyramid')
    expect(ownTechnique([flat, up], machine)).toBeUndefined()
    expect(ownTechnique([], machine)).toBeUndefined()
  })
  it('needs three sets, and an exercise with a load to climb', () => {
    expect(ownTechnique([climbed([60, 10], [80, 6])], machine)).toBeUndefined()
    expect(ownTechnique([up], { ...machine, bodyweight: true })).toBeUndefined()
  })
})

describe('stepOf', () => {
  const lifted = (...loads: number[]) => [climbed(...loads.map((w): [number, number] => [w, 8]))]
  const cable = { increment: 2.5, equipment: 'cable' as const }
  it('finds the plates of a cable that only moves in fives', () => {
    expect(stepOf(cable, lifted(50, 55, 60, 65))).toBe(5)
    expect(stepOf(cable, lifted(50, 55, 60))).toBe(2.5)
    expect(stepOf(cable, lifted(50, 55, 60, 62.5))).toBe(2.5)
  })
  it('finds the half steps of a machine', () => {
    const machine = { increment: 5, equipment: 'machine' as const }
    expect(stepOf(machine, lifted(27.5, 30, 35))).toBe(2.5)
    expect(stepOf(machine, lifted(30, 35))).toBe(5)
    expect(stepOf(machine, lifted(31, 35))).toBe(5)
  })
  it('leaves the bar as it is: small discs are always there', () => {
    expect(stepOf(bench, lifted(60, 65, 70, 80, 90))).toBe(2.5)
  })
})
