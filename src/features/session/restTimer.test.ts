import { beforeEach, describe, expect, it, vi } from 'vitest'
import { restTimer, type RestState } from './restTimer'

vi.mock('@/lib/sound', () => ({ unlockAudio: () => {} }))

const saved = () => JSON.parse(localStorage.getItem('forja.rest') ?? 'null') as RestState | null

describe('what comes after the rest', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    restTimer.start(90, 'Siguiente: Remo en T', { title: 'Serie 1', target: '25 kg × 8–10' })
    return () => vi.useRealTimers()
  })

  it('follows what is typed while it runs, without moving its end', () => {
    const { endsAt } = saved()!
    restTimer.setNext({ title: 'Serie 1', target: '35 kg × 8–10' }, 'Remo en T')
    expect(saved()).toMatchObject({
      endsAt,
      label: 'Siguiente: Remo en T',
      next: { target: '35 kg × 8–10' },
    })
  })
  it('changes the name with another exercise opened', () => {
    restTimer.setNext({ title: 'Serie 1', target: '60 kg × 6–10' }, 'Jalón al pecho')
    expect(saved()!.label).toBe('Jalón al pecho')
  })
  it('stays as announced once it is over', () => {
    vi.advanceTimersByTime(91_000)
    restTimer.setNext({ title: 'Serie 1', target: '35 kg × 8–10' }, 'Remo en T')
    expect(saved()!.next!.target).toBe('25 kg × 8–10')
    restTimer.stop()
    restTimer.setNext({ title: 'Serie 1', target: '35 kg × 8–10' }, 'Remo en T')
    expect(saved()).toBeNull()
  })
})
