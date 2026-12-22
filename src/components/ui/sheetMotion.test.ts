import { describe, expect, it } from 'vitest'
import { closesOnRelease } from './sheetMotion'

describe('closesOnRelease', () => {
  it('closes when let go far enough down, not after a nudge', () => {
    expect(closesOnRelease(300, 700, 0)).toBe(true)
    expect(closesOnRelease(60, 700, 0)).toBe(false)
  })

  it('closes on a flick however short, and stays when the finger was going back up', () => {
    expect(closesOnRelease(40, 700, 0.9)).toBe(true)
    expect(closesOnRelease(300, 700, -0.6)).toBe(false)
  })
})
