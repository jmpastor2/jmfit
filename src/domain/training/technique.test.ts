import { describe, expect, it } from 'vitest'
import type { SetTarget } from '../types'
import { miniTargets, minisOf, nextInShape, shapeWork, techniquesFor } from './technique'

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

describe('nextInShape', () => {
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
