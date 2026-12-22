import { describe, expect, it } from 'vitest'
import { DYNAMIC_MOVES } from '@/content/dynamic'
import { exerciseById } from '@/content/exercises'
import type { DynamicFormat } from '@/domain/types'
import {
  buildPlan,
  earlierRuns,
  keyOfPlan,
  keyOfWorkout,
  planOfWorkout,
  resultText,
  FORMATS,
  goesOf,
  itemCount,
  phaseAt,
  pickMoves,
  planName,
  poolFor,
  READY_SEC,
  replaceMove,
  resultOf,
  timeline,
  totalSec,
  toWorkout,
  type DynamicSetup,
} from './engine'

const setup = (format: DynamicFormat, minutes: number, more: Partial<DynamicSetup> = {}) => ({
  format,
  minutes,
  level: 'medium' as const,
  focus: 'full' as const,
  gear: 'none' as const,
  ...more,
})
/** A repeatable «random». */
const seeded = (seed = 7) => {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}
let n = 0
const newId = () => `id-${++n}`
const lookup = (id: string) => exerciseById(id)!

describe('the pool', () => {
  it('only has catalogue exercises, and counts reps only where they can be counted', () => {
    for (const m of DYNAMIC_MOVES) {
      const ex = exerciseById(m.exerciseId)
      expect(ex, m.exerciseId).toBeDefined()
      expect(Boolean(ex!.timed), m.exerciseId).toBe(m.reps == null)
    }
    expect(new Set(DYNAMIC_MOVES.map((m) => m.exerciseId)).size).toBe(DYNAMIC_MOVES.length)
  })

  it('fills every setup with different moves', () => {
    for (const f of FORMATS)
      for (const minutes of f.minutes.length ? f.minutes : [0])
        for (const level of ['soft', 'medium', 'hard'] as const)
          for (const gear of ['none', 'free', 'gym'] as const)
            for (const focus of ['full', 'upper', 'lower', 'core', 'cardio'] as const) {
              const s = setup(f.id, minutes, { level, gear, focus })
              const got = pickMoves(s, DYNAMIC_MOVES, seeded())
              expect(got).toHaveLength(itemCount(s))
              expect(new Set(got).size).toBe(got.length)
            }
  })

  it('respects the equipment and the level', () => {
    expect(poolFor(setup('circuit', 12), DYNAMIC_MOVES).every((m) => m.gear === 'none')).toBe(true)
    const soft = poolFor(setup('circuit', 12, { level: 'soft' }), DYNAMIC_MOVES)
    expect(soft.every((m) => m.demand === 1)).toBe(true)
  })

  it('swaps a move for another one that is not in the list', () => {
    const plan = buildPlan(setup('circuit', 12), DYNAMIC_MOVES, seeded())
    const other = replaceMove(plan, 0, DYNAMIC_MOVES, seeded(3))!
    expect(plan.items.map((i) => i.exerciseId)).not.toContain(other.exerciseId)
  })
})

describe('timeline', () => {
  it('lasts what was asked for', () => {
    for (const minutes of [8, 12, 16, 20, 24]) {
      const plan = buildPlan(setup('circuit', minutes), DYNAMIC_MOVES, seeded())
      // The last station has no rest after it.
      expect(totalSec(timeline(plan)) - READY_SEC + plan.spec.restSec!).toBe(minutes * 60)
      expect(Number.isInteger(plan.spec.rounds)).toBe(true)
    }
    for (const minutes of [4, 9, 14, 19]) {
      const plan = buildPlan(setup('tabata', minutes), DYNAMIC_MOVES, seeded())
      const phases = timeline(plan)
      expect(phases.filter((p) => p.kind === 'work')).toHaveLength(((minutes + 1) / 5) * 8)
      expect(totalSec(phases) - READY_SEC).toBeGreaterThanOrEqual(minutes * 60 - 60)
      expect(totalSec(phases) - READY_SEC).toBeLessThanOrEqual(minutes * 60)
    }
    const emom = buildPlan(setup('emom', 12), DYNAMIC_MOVES, seeded())
    expect(totalSec(timeline(emom))).toBe(READY_SEC + 720)
  })

  it('says in the rest what comes next', () => {
    const phases = timeline(buildPlan(setup('circuit', 12), DYNAMIC_MOVES, seeded()))
    const at = phaseAt(phases, READY_SEC + 41)!
    expect(at.phase.kind).toBe('rest')
    expect(at.phase.item).toBe(1)
    expect(phaseAt(phases, 5)!.phase.kind).toBe('ready')
    expect(phaseAt(phases, 99_999)).toBeNull()
  })
})

describe('what gets written down', () => {
  const start = Date.parse('2026-12-23T18:00:00Z')
  const run = (
    plan: ReturnType<typeof buildPlan>,
    tookSec: number,
    marks: number[] = [],
    extra = 0,
  ) => {
    const log = { workStartedAt: start, tookSec, marks, extra }
    return toWorkout({
      plan,
      log,
      goes: goesOf(plan, log),
      workoutId: 'w',
      firstIndex: 0,
      lookup,
      newId,
    })
  }

  it('counts only what was done of a circuit left half way', () => {
    const plan = buildPlan(setup('circuit', 12), DYNAMIC_MOVES, seeded())
    // Four stations, and ten seconds of the fifth: those do not count.
    const { slots, sets } = run(plan, 4 * 60 + 10)
    expect(sets).toHaveLength(4)
    expect(slots.map((s) => s.sets)).toEqual([1, 1, 1, 1])
    // Nobody counted the reps of a move done by time: they stay empty.
    for (const s of sets) expect(s.reps).toBe(lookup(s.exerciseId).timed ? plan.spec.workSec : null)
  })

  it('logs the reps of each minute of an EMOM', () => {
    const plan = buildPlan(setup('emom', 12), DYNAMIC_MOVES, seeded())
    const { slots, sets } = run(plan, 720)
    expect(sets).toHaveLength(12)
    expect(slots).toHaveLength(3)
    expect(sets.every((s) => s.reps! > 0)).toBe(true)
    expect(sets.at(-1)!.doneAt <= new Date(start + 720_000).toISOString()).toBe(true)
  })

  it('knows the rounds of an AMRAP and what was left of the last one', () => {
    const plan = buildPlan(setup('amrap', 10), DYNAMIC_MOVES, seeded())
    const { slots, sets } = run(plan, 600, [130, 270, 430], 2)
    const r = resultOf({ plan: slots }, sets)!
    expect(r.rounds).toBe(3)
    expect(r.extra).toBe(2)
    expect(r.tookSec).toBe(600)
  })

  it('goes down one rep per rung of a ladder, and the faster one wins', () => {
    const plan = buildPlan(setup('ladder', 0, { level: 'soft' }), DYNAMIC_MOVES, seeded())
    const marks = [40, 75, 105, 130, 150, 165, 175]
    const a = run(plan, 175, marks)
    const first = a.sets.filter((s) => s.exerciseIndex === 0).map((s) => s.reps)
    expect(first).toEqual([7, 6, 5, 4, 3, 2, 1])
    const b = run(
      plan,
      170,
      marks.map((m) => m - 5),
    )
    expect(resultOf({ plan: b.slots }, b.sets)!.score).toBeGreaterThan(
      resultOf({ plan: a.slots }, a.sets)!.score,
    )
    expect(resultText(resultOf({ plan: a.slots }, a.sets)!)).toBe('2:55')
    expect(keyOfWorkout({ plan: a.slots })).toBe(keyOfPlan(plan))
  })

  it('finds the best and the last time of the same workout, and can do it again', () => {
    const plan = buildPlan(setup('amrap', 10), DYNAMIC_MOVES, seeded())
    const done = [[100, 200, 300], [90, 180], [100]].map((marks, i) => {
      const r = run(plan, 600, marks)
      const id = `run-${i}`
      const day = `2026-12-0${i + 1}T18:00:00Z`
      return {
        w: { id, startedAt: day, endedAt: day, plan: r.slots },
        sets: r.sets.map((s) => ({ ...s, workoutId: id })),
      }
    })
    const got = earlierRuns(
      keyOfPlan(plan),
      done.map((d) => d.w),
      done.flatMap((d) => d.sets),
      '2026-12-03T18:00:00Z',
    )!
    expect(got.times).toBe(2)
    expect(resultText(got.best.result)).toBe('3 rondas')
    expect(resultText(got.last.result)).toBe('2 rondas')
    const again = planOfWorkout(done[0]!.w, done[0]!.sets)!
    expect(again.items.map((i) => [i.exerciseId, i.reps])).toEqual(
      plan.items.map((i) => [i.exerciseId, i.reps]),
    )
    expect(keyOfPlan(again)).toBe(keyOfPlan(plan))
  })

  it('has a name that says what it is', () => {
    expect(
      planName(buildPlan(setup('emom', 12, { focus: 'upper' }), DYNAMIC_MOVES, seeded())),
    ).toBe('EMOM 12 min · Torso')
    expect(planName(buildPlan(setup('ladder', 0), DYNAMIC_MOVES, seeded()))).toBe(
      'Escalera de 10 · Cuerpo completo',
    )
  })
})
