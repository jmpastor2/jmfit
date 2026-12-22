/**
 * The dynamic workout in progress. Kept on the device, as moments in time and not as a running
 * count: a reload, a call or the phone locking do not lose it, and the clock is right on
 * coming back. It becomes a workout only when it is saved, so none is ever left half open.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { phaseAt, READY_SEC, timeline, totalSec, type DynamicPlan, type Phase } from './engine'

export interface Run {
  plan: DynamicPlan
  /** When the clock read zero, ms; pauses push it forward. */
  zeroAt: number
  pausedAt: number | null
  /** Clock seconds of each round done (amrap, ladder), from the first go. */
  marks: number[]
  /** Clock seconds at the end, from the first go; set when only the review is left. */
  tookSec: number | null
}

const KEY = 'forja.dynamic'
const SETUP_KEY = 'forja.dynamic.setup'
/** A run nobody came back to. */
const STALE_MS = 6 * 3_600_000
const listeners = new Set<() => void>()

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function keep(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: it lasts until the page closes */
  }
}

let state: Run | null = load()

function load(): Run | null {
  const run = read<Run>(KEY)
  return run && Date.now() - (run.pausedAt ?? run.zeroAt) < STALE_MS ? run : null
}

function write(next: Run | null) {
  state = next
  keep(KEY, next)
  listeners.forEach((l) => l())
}

const update = (change: (run: Run) => Run) => {
  if (state) write(change(state))
}

/** Seconds on the clock, getting ready included. */
export const clockOf = (run: Run, now = Date.now()) => ((run.pausedAt ?? now) - run.zeroAt) / 1000

export const runActions = {
  start(plan: DynamicPlan) {
    write({ plan, zeroAt: Date.now(), pausedAt: null, marks: [], tookSec: null })
  },
  pause() {
    update((r) => (r.pausedAt ? r : { ...r, pausedAt: Date.now() }))
  },
  resume() {
    update((r) =>
      r.pausedAt ? { ...r, zeroAt: r.zeroAt + (Date.now() - r.pausedAt), pausedAt: null } : r,
    )
  },
  /** On to the end of the current phase (a rest cut short). */
  skipTo(sec: number) {
    update((r) => ({ ...r, zeroAt: r.zeroAt - Math.max(0, sec - clockOf(r)) * 1000 }))
  },
  mark() {
    update((r) => ({ ...r, marks: [...r.marks, Math.max(0, clockOf(r) - READY_SEC)] }))
  },
  unmark() {
    update((r) => ({ ...r, marks: r.marks.slice(0, -1) }))
  },
  /** The clock stops for good: at its end or, for one left early, where it is. */
  finish(at?: number) {
    update((r) => {
      const now = at ?? Math.max(0, clockOf(r) - READY_SEC)
      return { ...r, pausedAt: r.pausedAt ?? Date.now(), tookSec: now }
    })
  },
  clear() {
    write(null)
  },
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useRun = () => useSyncExternalStore(subscribe, () => state)

export interface ClockView {
  phases: Phase[]
  /** Null once it is all over. */
  phase: Phase | null
  index: number
  /** Whole seconds left of the phase (infinite in a ladder), and gone since the first go. */
  left: number
  gone: number
}

function viewOf(run: Run, phases: Phase[]): ClockView {
  const sec = clockOf(run)
  const at = phaseAt(phases, sec)
  return {
    phases,
    phase: at?.phase ?? null,
    index: at?.index ?? -1,
    left: at ? Math.ceil(at.phase.to - sec) : 0,
    gone: Math.max(0, Math.floor(Math.min(sec, totalSec(phases)) - READY_SEC)),
  }
}

/** The clock as the screen needs it: looked at ten times a second, drawn once. */
export function useClock(run: Run): ClockView {
  const [phases] = useState(() => timeline(run.plan))
  const [view, setView] = useState(() => viewOf(run, phases))
  useEffect(() => {
    const tick = () =>
      setView((prev) => {
        const next = viewOf(run, phases)
        return prev.index === next.index && prev.left === next.left && prev.gone === next.gone
          ? prev
          : next
      })
    tick()
    if (run.pausedAt) return
    const t = window.setInterval(tick, 100)
    // Browsers slow timers down in the background: right on coming back.
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [run, phases])
  return view
}

/** The last setup chosen: next time the screen opens on it. */
export const savedSetup = <T>() => read<T>(SETUP_KEY)
export const saveSetup = (setup: unknown) => keep(SETUP_KEY, setup)
