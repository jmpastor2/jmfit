import { describe, expect, it } from 'vitest'
import { halvesOf, repAt, TEMPOS } from './tempo'

const control = TEMPOS.find((t) => t.id === 'control')!

describe('repAt', () => {
  it('counts a rep when both halves are over', () => {
    const squat = halvesOf('squat', control)
    expect(repAt(-1, squat)).toEqual({ rep: 0, half: 0 })
    expect(repAt(2.4, squat)).toEqual({ rep: 0, half: 0 })
    expect(repAt(2.5, squat)).toEqual({ rep: 0, half: 1 })
    expect(repAt(3.5, squat)).toEqual({ rep: 1, half: 0 })
    expect(repAt(35, squat)).toEqual({ rep: 10, half: 0 })
  })
})

describe('halvesOf', () => {
  it('follows the order of the movement', () => {
    expect(halvesOf('squat', control).map((h) => h.word)).toEqual(['Baja', 'Sube'])
    expect(halvesOf('vertical_pull', control).map((h) => h.word)).toEqual(['Tira', 'Estira'])
    expect(halvesOf('vertical_push', control)[0].lowers).toBe(false)
    // Whatever comes first, lowering is the slow half.
    expect(halvesOf('isolation_upper', control)[1].sec).toBe(2.5)
  })
})
