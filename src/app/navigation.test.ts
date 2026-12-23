import { describe, expect, it } from 'vitest'
import { canStepBack, motionFor, type NavStep } from './navigation'

const TABS = ['/', '/log', '/more']
const go = (from: string, to: string, over: Partial<NavStep> = {}) =>
  motionFor({ from, to, delta: 0, dock: false, ...over }, TABS, ['/session'])

describe('motionFor', () => {
  it('slides between tabs towards the one tapped', () => {
    expect(go('/', '/more')).toBe('tab-next')
    expect(go('/more', '/log', { dock: true })).toBe('tab-prev')
  })

  it('goes into a screen and back out of it', () => {
    expect(go('/more', '/inventory')).toBe('forward')
    expect(go('/inventory', '/more', { delta: -1 })).toBe('back')
    expect(go('/more', '/inventory', { delta: 1 })).toBe('forward')
  })

  it('reads a back arrow that opens its parent as going back', () => {
    expect(go('/inventory', '/more')).toBe('back')
    expect(go('/protocols/abc/edit', '/protocols/abc')).toBe('back')
    expect(go('/protocols/abc', '/protocols/abc/edit')).toBe('forward')
  })

  it('cross-fades when a tab is tapped from a deeper screen', () => {
    expect(go('/inventory', '/', { dock: true })).toBe('fade')
  })

  it('raises a full-screen tool over the app and lowers it', () => {
    expect(go('/', '/session')).toBe('rise')
    expect(go('/session', '/session/1/summary')).toBe('sink')
  })
})

describe('canStepBack', () => {
  it('returns to the screen it was opened from, whichever it is', () => {
    expect(canStepBack('/more', '/programs')).toBe(true)
    expect(canStepBack('/programs', '/programs/abc')).toBe(true)
  })

  it('does not return to a detail that was closed, nor to nothing', () => {
    expect(canStepBack('/programs/abc', '/programs')).toBe(false)
    expect(canStepBack(undefined, '/programs')).toBe(false)
    expect(canStepBack('/programs', '/programs')).toBe(false)
  })

  it('does not open again a full-screen tool that has ended', () => {
    expect(canStepBack('/session', '/session/1/summary', ['/session'])).toBe(false)
  })
})
