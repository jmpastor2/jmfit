import { describe, expect, it } from 'vitest'
import { exerciseById } from '@/content/exercises'
import type { Slot } from '@/domain/types'
import { formatPrescription } from '@/features/programs/labels'
import { slotFor, withExercise } from './model'

const ex = (id: string) => exerciseById(id)!
const slot = (id: string, partial: Partial<Slot> = {}) => slotFor(ex(id), partial)

describe('withExercise', () => {
  it('keeps the sets, the range and the technique between two alike', () => {
    const s = slot('pec-deck', { sets: 5, repMin: 9, repMax: 11, technique: 'drop' })
    const next = withExercise(s, ex('pec-deck'), ex('lat-pulldown'))
    expect(next).toMatchObject({ id: s.id, sets: 5, repMin: 9, repMax: 11, technique: 'drop' })
    expect(next.exerciseId).toBe('lat-pulldown')
    expect(next.restSec).toBe(ex('lat-pulldown').restSec)
  })

  it('leaves behind a technique the new one cannot do', () => {
    const s = slot('pec-deck', { technique: 'drop' })
    expect(withExercise(s, ex('pec-deck'), ex('push-up'))).not.toHaveProperty('technique')
  })

  it('changes reps for seconds, and back', () => {
    const hold = withExercise(slot('pec-deck'), ex('pec-deck'), ex('plank'))
    expect(hold).toMatchObject({ repMin: 30, repMax: 60 })
    const back = withExercise(hold, ex('plank'), ex('pec-deck'))
    expect(back.repMax).toBeLessThanOrEqual(20)
  })
})

describe('formatPrescription', () => {
  it('says seconds by time, and the technique instead of the RIR', () => {
    expect(formatPrescription(slot('plank'), true)).toMatch(/^3 × 30–60 s · /)
    const s = slot('pec-deck', { sets: 3, repMin: 10, repMax: 12, rir: 1, restSec: 90 })
    expect(formatPrescription(s)).toBe('3 × 10–12 · RIR 1 · 1:30')
    expect(formatPrescription({ ...s, technique: 'drop' })).not.toMatch('RIR')
  })
})
