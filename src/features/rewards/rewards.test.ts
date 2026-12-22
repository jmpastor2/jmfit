import { describe, expect, it } from 'vitest'
import { exerciseById } from '@/content/exercises'
import type { WorkoutFull } from '@/data/rows'
import type { LoggedSet } from '@/domain/types'
import { recordsBySet } from '@/features/train/history'
import { challengesFor, gainOf, levelOf, levelSize, MEDALS, rewardsOf } from './rewards'

const lookup = (id: string) => exerciseById(id)!
const at = (day: string, h = 18) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`)

let n = 0
function session(day: string, sets: [exercise: string, kg: number, reps: number][]) {
  const id = `w${++n}`
  const startedAt = at(day).toISOString()
  const workout = {
    id,
    name: 'Entreno libre',
    startedAt,
    endedAt: at(day, 19).toISOString(),
    bodyweight: null,
    plan: [],
  } as unknown as WorkoutFull
  return {
    workout,
    sets: sets.map(([exerciseId, weight, reps], i): LoggedSet => ({
      id: `${id}-${i}`,
      workoutId: id,
      exerciseId,
      exerciseIndex: 0,
      setIndex: i,
      kind: 'work',
      weight,
      reps,
      rir: 1,
      doneAt: new Date(at(day).getTime() + i * 120_000).toISOString(),
    })),
  }
}
function rewards(list: ReturnType<typeof session>[], now = at('2026-12-27')) {
  const sets = list.flatMap((s) => s.sets)
  return rewardsOf({
    workouts: list.map((s) => s.workout),
    sets,
    records: recordsBySet(sets),
    lookup,
    now,
  })
}

describe('levels', () => {
  it('grow a little each time and add up', () => {
    expect(levelOf(0)).toMatchObject({ n: 1, rank: 'Hierro', into: 0 })
    expect(levelOf(199)).toMatchObject({ n: 1, into: 199 })
    expect(levelOf(200)).toMatchObject({ n: 2, into: 0 })
    let xp = 0
    for (let l = 1; l < 25; l++) {
      expect(levelOf(xp).n).toBe(l)
      xp += levelSize(l)
      expect(levelSize(l + 1)).toBeGreaterThanOrEqual(levelSize(l))
    }
    expect(levelOf(xp).rank).toBe('Oro')
  })
})

describe('the ledger', () => {
  it('gives nothing without a finished session', () => {
    const r = rewards([])
    expect(r.xp).toBe(0)
    expect(r.medals.every((m) => m.won.length === 0)).toBe(true)
    expect(r.challenges).toHaveLength(3)
  })

  it('pays the session, its sets, the records and the second one of the week', () => {
    const a = session('2026-11-02', [
      ['pec-deck', 50, 10],
      ['pec-deck', 50, 10],
    ])
    const b = session('2026-11-04', [['pec-deck', 55, 10]])
    const r = rewards([a, b])
    expect(gainOf(r, a.workout.id)!.xp).toBe(50 + 4)
    const second = gainOf(r, b.workout.id)!
    expect(second.entries.map((e) => [e.kind, e.xp])).toEqual([
      ['session', 50],
      ['sets', 2],
      ['records', 15],
      ['week', 40],
    ])
    expect(r.xp).toBe(54 + 107)
    expect(second.before.into).toBe(54)
  })

  it('takes the points of a deleted session with it', () => {
    const a = session('2026-11-02', [['pec-deck', 50, 10]])
    const b = session('2026-11-09', [['pec-deck', 50, 10]])
    expect(rewards([a, b]).xp).toBeGreaterThan(rewards([a]).xp)
    expect(rewards([a]).xp).toBe(52)
  })
})

describe('medals', () => {
  it('remember the session that won them', () => {
    const list = Array.from({ length: 10 }, (_, i) =>
      session(`2026-11-${String(i + 2).padStart(2, '0')}`, [['pec-deck', 50, 10]]),
    )
    const r = rewards(list)
    const m = r.medals.find((x) => x.info.id === 'sessions')!
    expect(m).toMatchObject({ value: 10, next: 25 })
    expect(m.won).toHaveLength(1)
    expect(gainOf(r, list[9]!.workout.id)!.medals.map((x) => x.info.id)).toContain('sessions')
    expect(gainOf(r, list[8]!.workout.id)!.medals.map((x) => x.info.id)).not.toContain('sessions')
  })

  it('count weeks in a row with two sessions, and start over after a gap', () => {
    const two = (monday: number, month = 11) => {
      const d = (x: number) => `2026-${month}-${String(x).padStart(2, '0')}`
      return [session(d(monday), [['squat', 80, 5]]), session(d(monday + 2), [['squat', 80, 5]])]
    }
    // 2, 9 and 16 November, a week off, and the last of the month.
    const streak = (list: ReturnType<typeof session>[]) =>
      rewards(list).medals.find((m) => m.info.id === 'streak')!.value
    expect(streak([...two(2), ...two(9), ...two(16)])).toBe(3)
    expect(streak([...two(2), ...two(16), ...two(23)])).toBe(2)
    expect(streak([session('2026-11-02', [['squat', 80, 5]]), ...two(9)])).toBe(1)
  })

  it('have tiers that go up', () => {
    for (const m of MEDALS) expect(m.tiers).toEqual(m.tiers.toSorted((a, b) => a - b))
  })
})

describe('challenges', () => {
  it('are the same whenever they are asked for, and pay once', () => {
    const week = at('2026-12-21')
    week.setHours(0)
    expect(challengesFor(week, [])).toEqual(challengesFor(week, []))
    const asked = challengesFor(week, []).find((c) => c.kind === 'muscle')!
    const exercise = {
      chest: 'pec-deck',
      back: 'lat-pulldown',
      side_delts: 'dumbbell-lateral-raise',
    }[asked.muscle as 'chest' | 'back' | 'side_delts']
    const sets = Array.from({ length: 6 }, () => [exercise, 20, 12] as [string, number, number])
    const r = rewards([session('2026-12-22', sets), session('2026-12-23', sets)])
    expect(
      r.ledger.filter((e) => e.kind === 'challenge' && e.workoutId === `w${n - 1}`).length,
    ).toBeGreaterThan(0)
    const muscle = r.challenges.find((c) => c.kind === 'muscle')!
    expect(muscle).toMatchObject({ value: 12, done: true })
  })

  it('do not judge the weeks before they existed', () => {
    const sets = Array.from({ length: 12 }, () => ['pec-deck', 20, 12] as [string, number, number])
    const r = rewards([session('2026-12-14', sets), session('2026-12-16', sets)])
    expect(r.ledger.some((e) => e.kind === 'challenge')).toBe(false)
  })
})
