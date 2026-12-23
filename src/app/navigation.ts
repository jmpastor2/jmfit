/**
 * How screens follow one another. Every in-app navigation runs as a view transition: the
 * browser keeps a picture of the screen being left and slides it against the new one, on the
 * compositor, while the dock stays put (see "Screen transitions" in globals.css). This module
 * says which way it goes, through `data-nav` on <html>, and keeps the trail of screens so the
 * back button really goes back instead of piling up history.
 */
import type { createHashRouter } from 'react-router-dom'

type Router = ReturnType<typeof createHashRouter>

export type NavMotion =
  /** Between two tabs of the dock, towards the right or the left one. */
  | 'tab-next'
  | 'tab-prev'
  /** Any other change that is not deeper nor shallower: a plain cross-fade. */
  | 'fade'
  /** Into a screen, and out of it. */
  | 'forward'
  | 'back'
  /** A full-screen tool rising over the app, and leaving. */
  | 'rise'
  | 'sink'

/** Link state the dock sets: a tab is a jump, never a step back, wherever it is tapped from. */
export const FROM_DOCK = { dock: true } as const

export interface NavStep {
  from: string
  to: string
  /** Entries moved in the history: negative going back, 0 when it is not a history move. */
  delta: number
  dock: boolean
}

/** Which way a step goes. `tabs` are the dock's screens, in order; `overlays` cover the app. */
export function motionFor(
  { from, to, delta, dock }: NavStep,
  tabs: readonly string[],
  overlays: readonly string[] = [],
): NavMotion {
  if (overlays.includes(to)) return 'rise'
  if (overlays.includes(from)) return 'sink'
  const [a, b] = [tabs.indexOf(from), tabs.indexOf(to)]
  if (a >= 0 && b >= 0) return b >= a ? 'tab-next' : 'tab-prev'
  if (dock) return 'fade'
  if (delta) return delta < 0 ? 'back' : 'forward'
  // A header's back arrow may name where it goes: a tab, or the screen this one hangs from.
  if (b >= 0 || (to !== '/' && from.startsWith(`${to}/`))) return 'back'
  return 'forward'
}

/** The path at each entry of this session's history, by the index React Router keeps there. */
const trail: string[] = []
/** Full-screen tools: the back arrow of another screen never opens one again. */
let covers: readonly string[] = []
const historyIndex = () => Number((window.history.state as { idx?: number } | null)?.idx ?? 0)

let arriving = 0

/**
 * Marks the page while a screen comes in: what it already has to show is just there, instead
 * of fading in piece by piece on top of the slide (`data-arriving` in globals.css).
 */
function arrive(root: HTMLElement) {
  root.toggleAttribute('data-arriving', true)
  window.clearTimeout(arriving)
  // Longer than anything it cuts short, or it would go on from where it would have been.
  arriving = window.setTimeout(() => root.removeAttribute('data-arriving'), 1200)
}

/**
 * Gives `router` its motion. Navigations that replace the entry (redirects, a filter kept in
 * the address) change nothing on screen worth a transition, so they stay instant.
 */
export function withMotion(router: Router, tabs: readonly string[], overlays?: readonly string[]) {
  if (typeof document === 'undefined') return router
  const root = document.documentElement
  // The app puts each screen where it was (useScrollMemory). Left to the browser, going back moved
  // the screen being left to the scroll of the other one just before its picture was taken.
  window.history.scrollRestoration = 'manual'
  covers = overlays ?? []
  const navigate = router.navigate.bind(router) as (to: unknown, opts?: object) => Promise<void>
  router.navigate = ((to: unknown, opts?: { replace?: boolean }) =>
    // After `opts`: a link passes every option it knows, undefined ones included.
    typeof to === 'number' || to === null || opts?.replace
      ? navigate(to, opts)
      : navigate(to, { ...opts, viewTransition: true, flushSync: true })) as Router['navigate']

  let last = { path: router.state.location.pathname, index: historyIndex() }
  trail[last.index] = last.path
  // The app's own subscription draws the screen; this one was here first, so the direction is
  // set by the time the new screen is pictured.
  router.subscribe(({ location, historyAction, navigation }) => {
    if (navigation.state !== 'idle' || location.pathname === last.path) return
    const index = historyIndex()
    const step: NavStep = {
      from: last.path,
      to: location.pathname,
      delta: historyAction === 'POP' ? index - last.index : 0,
      dock: Boolean((location.state as { dock?: boolean } | null)?.dock),
    }
    root.dataset.nav = motionFor(step, tabs, overlays)
    arrive(root)
    trail[index] = location.pathname
    last = { path: location.pathname, index }
  })

  // Swiping back from the edge of the screen already slides the page: do not slide it twice.
  window.addEventListener('popstate', (e) => {
    root.toggleAttribute('data-nav-native', Boolean(e.hasUAVisualTransition))
  })
  return router
}

/**
 * Whether the back arrow of `current` can simply go back to `previous`, the screen before it: not
 * to one that hangs from it (a detail that was closed by opening its list) nor to a full-screen
 * tool that has ended.
 */
export function canStepBack(
  previous: string | undefined,
  current: string,
  overlays: readonly string[] = [],
): boolean {
  if (previous === undefined || previous === current) return false
  return !previous.startsWith(`${current}/`) && !overlays.includes(previous)
}

/**
 * The back arrow: to the screen this one was opened from, where it was scrolled. `target` is for
 * when there is none to go back to (a shared link, a notification).
 */
export function backTo(target: string | true): string | -1 {
  const index = historyIndex()
  const previous = index > 0 ? trail[index - 1] : undefined
  if (canStepBack(previous, trail[index] ?? '', covers)) return -1
  return target === true ? '/' : target
}

/**
 * Loads the code of every screen once the app is quiet, one at a time, so the first visit to
 * each is as quick as the second.
 */
export async function preloadScreens(loaders: readonly (() => Promise<unknown>)[]) {
  for (const load of loaders) {
    // oxlint-disable-next-line no-await-in-loop -- one by one on purpose: never in the way
    await load().catch(() => undefined)
  }
}
