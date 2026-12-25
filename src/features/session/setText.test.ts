import { describe, expect, it } from 'vitest'
import type { SetTarget } from '@/domain/types'
import { targetText, upcoming } from './setText'

const work: SetTarget = { setIndex: 0, kind: 'work', weight: 25, repMin: 8, repMax: 10, rir: 2 }
const typed = { weight: 25, reps: 8, rir: 2, ramp: false }

describe('upcoming', () => {
  it('says what was asked for while nothing is changed', () => {
    const asked = { title: 'Serie 3', target: '25 kg × 8–10 · RIR 2' }
    expect(upcoming(work, 3)).toEqual(asked)
    expect(upcoming(work, 3, false, typed)).toEqual(asked)
  })
  it('says the load and the reps typed for the set', () => {
    expect(upcoming(work, 3, false, { ...typed, weight: 35 }).target).toBe('35 kg × 8–10 · RIR 2')
    expect(upcoming(work, 3, false, { ...typed, weight: 30, reps: 12, rir: 1 }).target).toBe(
      '30 kg × 12 · RIR 1',
    )
  })
  it('names warm-ups, ramp-up sets and short sets', () => {
    const warm: SetTarget = { ...work, kind: 'warmup', repMax: 8, rir: 5 }
    expect(upcoming(warm, 1, false, { ...typed, weight: 30, rir: null })).toEqual({
      title: 'Calentamiento 1',
      target: '30 kg × 8',
    })
    expect(upcoming(work, 1, false, { ...typed, ramp: true })).toEqual({
      title: 'Aproximación',
      target: '25 kg × 8–10',
    })
    expect(upcoming({ ...work, kind: 'drop' }, 1, false, typed).target).toBe('Las que salgan')
  })
  it('falls back to what was asked for with a field left empty', () => {
    expect(upcoming(work, 1, false, { ...typed, weight: null, reps: null }).target).toBe(
      '25 kg × 8–10 · RIR 2',
    )
  })
})

it('leaves out a load of nothing', () => {
  expect(targetText({ ...work, weight: 0 })).toBe('8–10 · RIR 2')
})
