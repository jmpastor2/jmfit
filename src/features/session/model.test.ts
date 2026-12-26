import { describe, expect, it } from 'vitest'
import type { WorkoutFull } from '@/data/rows'
import type { Exercise, LoggedSet, Slot } from '@/domain/types'
import {
  buildBlock,
  groupSlots,
  historyFor,
  nextBlock,
  nextInSuperset,
  nextSetIndex,
  quickFill,
  topSets,
} from './model'
import { mesoWeek } from './useStartWorkout'

const bench: Exercise = {
  id: 'bench-press',
  name: 'Press banca con barra',
  primary: ['chest'],
  secondary: ['triceps', 'front_delts'],
  equipment: 'barbell',
  pattern: 'horizontal_push',
  compound: true,
  increment: 2.5,
  restSec: 180,
  cues: [],
  mistakes: [],
  videos: [],
}

const slot: Slot = {
  id: 's1',
  exerciseId: 'bench-press',
  sets: 3,
  repMin: 8,
  repMax: 10,
  rir: 2,
  restSec: 180,
}

const workout = (id: string, startedAt: string, ended = true): WorkoutFull => ({
  id,
  name: 'Empuje',
  programId: null,
  dayId: null,
  startedAt,
  endedAt: ended ? startedAt : null,
  notes: null,
  sessionRpe: null,
  bodyweight: 78,
  deload: false,
  plan: [slot],
})

const set = (
  workoutId: string,
  setIndex: number,
  weight: number,
  reps: number,
  rir: number | null = 2,
  kind: LoggedSet['kind'] = 'work',
): LoggedSet => ({
  id: `${workoutId}-${setIndex}`,
  workoutId,
  exerciseId: 'bench-press',
  exerciseIndex: 0,
  setIndex,
  kind,
  weight,
  reps,
  rir,
  doneAt: '2026-10-01T18:00:00Z',
})

describe('historyFor', () => {
  it('keeps finished sessions only, most recent first, without warm-ups or the current one', () => {
    const workouts = [
      workout('a', '2026-09-20T18:00:00Z'),
      workout('b', '2026-09-27T18:00:00Z'),
      workout('now', '2026-10-04T18:00:00Z', false),
    ]
    const sets = [
      set('a', 0, 60, 10, null, 'warmup'),
      set('a', 1, 80, 10),
      set('b', 0, 82.5, 9),
      set('now', 0, 85, 8),
    ]
    const h = historyFor('bench-press', sets, workouts, 'now')
    expect(h.map((x) => x.date)).toEqual(['2026-09-27T18:00:00Z', '2026-09-20T18:00:00Z'])
    expect(h[1]!.sets).toHaveLength(1)
  })
})

describe('buildBlock', () => {
  const history = [
    {
      date: '2026-09-27T18:00:00Z',
      sets: [set('b', 0, 80, 10), set('b', 1, 80, 10), set('b', 2, 80, 10)],
    },
  ]

  it('raises the weight after a completed range and pairs logged sets with targets', () => {
    const b = buildBlock({
      index: 0,
      slot,
      exercise: bench,
      history,
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
    })
    expect(b.recommendation.reason).toBe('add_weight')
    const work = b.rows.filter((r) => r.target.kind === 'work')
    expect(work).toHaveLength(3)
    expect(work[0]!.target.weight).toBe(82.5)
    expect(b.doneWork).toBe(0)
  })

  it('lowers the next set when the last one was much harder than planned', () => {
    const logged = [{ ...set('now', 4, 82.5, 6, 0), exerciseIndex: 0 }]
    const b = buildBlock({
      index: 0,
      slot,
      exercise: bench,
      history,
      logged,
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
    })
    const work = b.rows.filter((r) => r.target.kind === 'work')
    expect(work[0]!.done?.weight).toBe(82.5)
    expect(work[1]!.target.weight).toBeLessThan(82.5)
    expect(b.doneWork).toBe(1)
  })

  it('appends extra sets logged beyond the plan', () => {
    const logged = [0, 1, 2, 3].map((i) => set('now', 10 + i, 82.5, 10))
    const b = buildBlock({
      index: 0,
      slot,
      exercise: bench,
      history,
      logged,
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
    })
    expect(b.rows.filter((r) => r.target.kind !== 'warmup')).toHaveLength(4)
    expect(b.doneWork).toBe(4)
  })
})

describe('nextSetIndex', () => {
  it('continues after the highest index of that exercise', () => {
    expect(nextSetIndex([], 0)).toBe(0)
    expect(nextSetIndex([set('w', 3, 80, 8), set('w', 5, 80, 8)], 0)).toBe(6)
  })
})

describe('mesoWeek', () => {
  const program = {
    id: 'p',
    name: 'P',
    templateId: null,
    mesoWeeks: 4,
    startedOn: '2026-09-07',
    days: [],
    archived: false,
  }
  it('counts weeks from the start and closes each block with a deload week', () => {
    expect(mesoWeek(program, new Date('2026-09-08T12:00:00'))).toMatchObject({
      week: 1,
      deload: false,
    })
    expect(mesoWeek(program, new Date('2026-09-30T12:00:00'))).toMatchObject({
      week: 4,
      deload: false,
    })
    expect(mesoWeek(program, new Date('2026-10-06T12:00:00'))).toMatchObject({
      week: 5,
      deload: true,
    })
    expect(mesoWeek(program, new Date('2026-10-13T12:00:00'))).toMatchObject({
      week: 1,
      deload: false,
    })
    // With the workouts: a deload nobody earned (no sessions in three weeks) is postponed.
    expect(mesoWeek(program, new Date('2026-10-06T12:00:00'), [])).toMatchObject({
      deload: false,
      postponed: true,
    })
  })
})

describe('topSets', () => {
  const ramp = (w: number, r: number, i: number) => set('w', i, w, r)
  it('keeps the heavy sets of a pyramid and drops the ramp and drop sets', () => {
    const sets = [ramp(30, 14, 0), ramp(40, 10, 1), ramp(50, 8, 2), ramp(60, 6, 3), ramp(45, 10, 4)]
    expect(topSets(sets).map((s) => s.weight)).toEqual([60])
  })
  it('keeps straight sets and close ones', () => {
    const sets = [ramp(80, 10, 0), ramp(80, 9, 1), ramp(72.5, 10, 2)]
    expect(topSets(sets)).toHaveLength(3)
  })
  it('keeps bodyweight sets without load', () => {
    expect(topSets([ramp(0, 10, 0), ramp(0, 9, 1)])).toHaveLength(2)
  })
})

describe('historyFor with a pyramid', () => {
  it('recommends from the top set, with warm-ups below it', () => {
    const workouts = [workout('p', '2026-10-12T18:00:00Z')]
    const sets = [30, 40, 50, 60].map((w, i) => ({
      ...set('p', i, w, [14, 10, 8, 6][i]!, 2),
      id: `p-${i}`,
    }))
    const h = historyFor('bench-press', sets, workouts, null)
    expect(h[0]!.sets.map((s) => s.weight)).toEqual([60])
    const b = buildBlock({
      index: 0,
      slot: { ...slot, repMin: 6, repMax: 8, sets: 4 },
      exercise: bench,
      history: h,
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 79,
    })
    const work = b.rows.filter((r) => r.target.kind !== 'warmup')
    expect(work.every((r) => r.target.weight === 60)).toBe(true)
    expect(b.rows.some((r) => r.target.kind === 'warmup')).toBe(true)
  })
})

describe('a pyramid of the person', () => {
  const press: Exercise = { ...bench, id: 'bench-press', equipment: 'machine', increment: 5 }
  const done = [
    set('p', 0, 50, 14, 1),
    set('p', 1, 70, 12, 1),
    set('p', 2, 90, 8, 1),
    set('p', 3, 100, 6, 1),
  ]
  const build = (over: Partial<Parameters<typeof buildBlock>[0]> = {}) =>
    buildBlock({
      index: 0,
      slot: { ...slot, sets: 4, repMin: 6, repMax: 10, technique: 'pyramid' },
      exercise: press,
      history: historyFor('bench-press', done, [workout('p', '2026-12-23T20:22:00Z')], null),
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 76,
      ...over,
    })
  const loads = (b: ReturnType<typeof buildBlock>) => b.rows.map((r) => r.target.weight)

  it('comes back as it was done, with one more rep at the top and no warm-up before it', () => {
    const b = build()
    expect(loads(b)).toEqual([50, 70, 90, 100])
    // Not by itself, but there to choose.
    expect(b.warmup).toMatchObject({ on: false })
    expect(b.rows.map((r) => r.target.repMin)).toEqual([14, 12, 8, 7])
    expect(b.recommendation.message).toBe(
      'En la fuerte: mantén 100 kg y busca 7 reps (la última vez 6 a RIR 1).',
    )
    expect(b.recommendation.last?.sets).toHaveLength(4)
  })
  it('goes up when the heavy set reaches the top of the range', () => {
    const strong = [...done.slice(0, 3), set('p', 3, 100, 10, 2)]
    const b = build({
      history: historyFor('bench-press', strong, [workout('p', '2026-12-23T20:22:00Z')], null),
    })
    expect(loads(b)).toEqual([50, 70, 90, 105])
    expect(b.recommendation.reason).toBe('add_weight')
  })
  it('does not raise the top after an extra set or a heavier step', () => {
    const now = [set('now', 0, 50, 14), set('now', 1, 75, 12), set('now', 2, 95, 8)]
    expect(loads(build({ logged: now })).at(-1)).toBe(100)
    const five = { ...slot, sets: 5, repMin: 6, repMax: 10, technique: 'pyramid' as const }
    const b = build({ slot: five, logged: [...now, set('now', 3, 100, 7)] })
    expect(loads(b).at(-1)).toBe(100)
  })
  it('warms up below its first set when it starts heavy', () => {
    const b = build({ history: [{ date: '2026-12-20T18:00:00Z', sets: [set('a', 0, 80, 6, 2)] }] })
    const warm = b.rows.filter((r) => r.target.kind === 'warmup').map((r) => r.target.weight!)
    const first = b.rows.find((r) => r.target.kind === 'work')!.target.weight!
    expect(warm.length).toBeGreaterThan(0)
    expect(Math.max(...warm)).toBeLessThan(first)
  })
})

describe('the warm-up of the first exercise of each muscle', () => {
  const machine: Exercise = { ...bench, equipment: 'machine', increment: 5 }
  const history = [{ date: '2026-12-20T18:00:00Z', sets: [set('a', 0, 80, 8, 2)] }]
  const other: LoggedSet = {
    ...set('now', 0, 60, 10),
    id: 'other',
    exerciseId: 'other',
    exerciseIndex: 1,
    doneAt: '2026-12-23T19:00:00Z',
  }
  const build = (
    logged: LoggedSet[],
    muscle: Exercise['primary'][number] = 'chest',
    over: Partial<Slot> = {},
    exercise = machine,
  ) =>
    buildBlock({
      index: 0,
      slot: { ...slot, ...over },
      exercise,
      history,
      logged,
      deload: false,
      readiness: 'normal',
      bodyweight: 76,
      lookup: () => ({ primary: [muscle] }),
    })
  const warm = (b: ReturnType<typeof buildBlock>) =>
    b.rows.filter((r) => r.target.kind === 'warmup').map((r) => r.target.weight)

  it('comes on by itself in the first exercise of the session', () => {
    const b = build([])
    expect(b.warmup?.on).toBe(true)
    expect(warm(b)).toEqual([30, 50, 65])
  })
  it('is there to choose, off, in the first one of another muscle', () => {
    const b = build([other], 'back')
    expect(b.warmup).toMatchObject({ on: false })
    expect(warm(b)).toEqual([])
    expect(warm(build([other], 'back', { warmup: true }))).toEqual([30, 50, 65])
  })
  it('is not there with the muscle already worked, not even for the bar', () => {
    expect(build([other]).warmup).toBeNull()
    expect(warm(build([other], 'chest', { warmup: true }, bench))).toEqual([])
    const press: Exercise = { ...machine, primary: ['front_delts'] }
    expect(build([other], 'side_delts', {}, press).warmup).toBeNull()
  })
  it('can be taken off, keeping what was done of it', () => {
    expect(warm(build([], 'chest', { warmup: false }))).toEqual([])
    const first = { ...set('now', 0, 30, 8, null, 'warmup'), doneAt: '2026-12-23T18:50:00Z' }
    const b = build([first], 'chest', { warmup: false })
    expect(b.rows.filter((r) => r.target.kind === 'warmup' && r.done)).toHaveLength(1)
    expect(b.rows.find((r) => !r.done)?.target.kind).toBe('work')
  })
  it('does not change with the exercise started, and goes once the work has', () => {
    const first = { ...set('now', 0, 30, 8, null, 'warmup'), doneAt: '2026-12-23T18:50:00Z' }
    expect(warm(build([first, other]))).toHaveLength(3)
    const work = { ...set('now', 1, 80, 8), doneAt: '2026-12-23T18:55:00Z' }
    const b = build([first, work])
    expect(b.warmup).toBeNull()
    expect(warm(b)).toHaveLength(1)
  })
})

describe('quickFill', () => {
  const history = [
    {
      date: '2026-09-27T18:00:00Z',
      sets: [set('b', 0, 80, 10), set('b', 1, 80, 10), set('b', 2, 80, 10)],
    },
  ]
  const now = new Date('2026-10-18T19:00:00Z')
  it('copies the last work set into every pending one', () => {
    const logged = [set('now', 0, 82.5, 9, 2)]
    const b = buildBlock({
      index: 0,
      slot,
      exercise: bench,
      history,
      logged,
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
    })
    const q = quickFill(b, 'now', logged, now)!
    expect(q.source).toBe('last')
    expect(q.sets).toHaveLength(2)
    expect(q.sets.every((s) => s.weight === 82.5 && s.reps === 9 && s.kind === 'work')).toBe(true)
    expect(q.sets.map((s) => s.setIndex)).toEqual([1, 2])
    expect(q.summary).toBe('2 × 82,5 kg × 9')
  })
  it('uses the prescription when nothing is done yet', () => {
    const b = buildBlock({
      index: 0,
      slot,
      exercise: bench,
      history,
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
    })
    const q = quickFill(b, 'now', [], now)!
    expect(q.source).toBe('target')
    expect(q.sets).toHaveLength(3)
    expect(q.sets[0]!.weight).toBe(82.5)
  })
  it('keeps the target reps of each set from the prescription', () => {
    const pyramid = [{ date: '2026-10-12T18:00:00Z', sets: [set('p', 0, 60, 6, 1)] }]
    const s4 = { ...slot, sets: 4, repMin: 6, repMax: 8 }
    const b = buildBlock({
      index: 0,
      slot: s4,
      exercise: bench,
      history: pyramid,
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 79,
    })
    const q = quickFill(b, 'now', [], now)!
    expect(q.sets.map((x) => x.reps)).toEqual([7, 6, 6, 6])
    expect(q.summary).toBe('60 kg (7-6-6-6)')
  })
  it('gives up without a weight to log on a loaded exercise', () => {
    const b = buildBlock({
      index: 0,
      slot,
      exercise: bench,
      history: [],
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
    })
    expect(quickFill(b, 'now', [], now)).toBeNull()
  })
})

describe('an exercise done climbing the last time', () => {
  const climb = [set('a', 0, 50, 10), set('a', 1, 60, 8), set('a', 2, 80, 6)]
  const block = (over: Partial<Slot> = {}, free = true) =>
    buildBlock({
      index: 0,
      slot: { ...slot, ...over },
      exercise: bench,
      history: [{ date: '2026-12-20T18:00:00Z', sets: topSets(climb), climb }],
      logged: [],
      deload: false,
      readiness: 'normal',
      bodyweight: 78,
      free,
    })
  const loads = (b: ReturnType<typeof block>) =>
    b.rows.filter((r) => r.target.kind === 'work').map((r) => r.target.weight)

  it('is asked for climbing, and says it was not chosen', () => {
    const b = block()
    expect(loads(b)).toEqual([50, 60, 80])
    expect(b.slot.technique).toBe('pyramid')
    expect(b.own).toBe(true)
  })
  it('stays straight when picked by hand, or written in a program', () => {
    expect(loads(block({ technique: 'straight' }))).toEqual([80, 80, 80])
    expect(block({}, false).own).toBe(false)
    expect(loads(block({}, false))).toEqual([80, 80, 80])
  })
})

describe('supersets', () => {
  const plan = (n: number, letters: Record<number, string> = {}): Slot[] =>
    Array.from({ length: n }, (_, i) => ({
      ...slot,
      id: `s${i}`,
      restSec: 60 + i * 30,
      ...(letters[i] ? { superset: letters[i] } : {}),
    }))
  /** The session with so many work sets done in each exercise. */
  const blocksOf = (slots: Slot[], done: number[]) => {
    const logged = done.flatMap((n, exerciseIndex) =>
      Array.from({ length: n }, (_, i) => ({ ...set('now', i, 80, 8), exerciseIndex })),
    )
    return slots.map((s, index) =>
      buildBlock({
        index,
        slot: s,
        exercise: bench,
        history: [],
        logged,
        deload: false,
        readiness: 'normal',
        bodyweight: 78,
      }),
    )
  }
  const turn = (done: number[], at: number) => {
    const blocks = blocksOf(plan(3, { 0: 'A', 2: 'A' }), done)
    const t = nextInSuperset(blocks, blocks[at]!)
    return t && [t.block.index, t.rest]
  }

  it('goes from one to the other and rests when the round closes', () => {
    expect(turn([1, 0, 0], 0)).toEqual([2, 0])
    expect(turn([1, 0, 1], 2)).toEqual([0, 120])
    // Joined with one of them already started.
    expect(turn([3, 0, 1], 2)).toEqual([2, 120])
    expect(turn([3, 0, 3], 2)).toBeNull()
    expect(turn([0, 1, 0], 1)).toBeNull()
  })
  it('takes three in turn', () => {
    const go = (done: number[], at: number) => {
      const blocks = blocksOf(plan(3, { 0: 'A', 1: 'A', 2: 'A' }), done)
      const t = nextInSuperset(blocks, blocks[at]!)
      return t && [t.block.index, t.rest]
    }
    expect(go([1, 0, 0], 0)).toEqual([1, 0])
    expect(go([1, 1, 0], 1)).toEqual([2, 0])
    expect(go([1, 1, 1], 2)).toEqual([0, 120])
    // One with fewer sets is left out of the last rounds.
    expect(go([3, 2, 3], 0)).toEqual([1, 0])
    expect(go([2, 3, 2], 0)).toEqual([2, 0])
  })
  describe('groupSlots', () => {
    const grouped = (slots: Slot[], at: number, others: number[]) => {
      const { plan: p, from } = groupSlots(slots, at, others)
      return [p.map((s) => s.superset ?? '-').join(''), from.join('')]
    }
    it('puts them together where the first one is', () => {
      expect(grouped(plan(5), 0, [3])).toEqual(['AA---', '03124'])
      expect(grouped(plan(5), 1, [4, 3])).toEqual(['-AAA-', '01342'])
      // The one being done joins another that was skipped before.
      expect(grouped(plan(4), 3, [1])).toEqual(['-AA-', '0132'])
    })
    it('adds, takes out and undoes', () => {
      const trio = plan(5, { 0: 'A', 1: 'A', 2: 'A' })
      expect(grouped(trio, 0, [1, 2, 4])).toEqual(['AAAA-', '01243'])
      expect(grouped(trio, 0, [2])).toEqual(['AA---', '02134'])
      expect(grouped(trio, 1, [])).toEqual(['AA---', '02134'])
      expect(grouped(plan(3, { 0: 'A', 1: 'A' }), 0, [])).toEqual(['---', '012'])
    })
    it('takes one from another superset and leaves nobody alone', () => {
      expect(grouped(plan(4, { 0: 'A', 1: 'A' }), 2, [1])).toEqual(['-BB-', '0123'])
    })
  })
  it('goes back to the exercise skipped once there is nothing after', () => {
    const at = (done: number[], from: number) => nextBlock(blocksOf(plan(3), done), from)?.index
    expect(at([3, 0, 0], 0)).toBe(1)
    expect(at([3, 0, 3], 2)).toBe(1)
    // One left half done was left on purpose.
    expect(at([3, 1, 3], 2)).toBeUndefined()
  })
})
