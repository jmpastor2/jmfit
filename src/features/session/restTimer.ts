/**
 * Rest timer shared by the session screen and the bar shown on other screens. It stores the
 * moment the rest ends (not a countdown), so it survives the screen locking, a reload or
 * leaving the app: when you come back it shows the right time, or that the rest is over.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { unlockAudio } from '@/lib/sound'

export interface RestState {
  endsAt: number
  totalSec: number
  label: string
  /** What comes after it, for the alert: «Serie 3», «60 kg × 8–10». */
  next?: { title: string; target: string }
}

const KEY = 'forja.rest'
const listeners = new Set<() => void>()
let state: RestState | null = read()

function read(): RestState | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as RestState) : null
  } catch {
    return null
  }
}

function write(next: RestState | null) {
  state = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    /* private mode: the timer still works for this page */
  }
  listeners.forEach((l) => l())
}

export const restTimer = {
  start(totalSec: number, label: string, next?: RestState['next']) {
    // Called from the tap on «Serie hecha»: iOS only lets a page sound after a tap.
    unlockAudio()
    write({
      endsAt: Date.now() + totalSec * 1000,
      totalSec,
      label,
      ...(next ? { next } : {}),
    })
  },
  add(sec: number) {
    if (!state) return
    const endsAt = Math.max(Date.now(), state.endsAt + sec * 1000)
    write({ ...state, endsAt, totalSec: Math.max(1, state.totalSec + sec) })
  },
  /** What comes next changed (another load typed, another exercise opened): the alert says it. */
  setNext(next: NonNullable<RestState['next']>, exercise: string) {
    // Once it has ended it was already announced: touching it would announce it again.
    if (!state || state.endsAt <= Date.now()) return
    const { next: was } = state
    // «Siguiente: Remo» stays so for the row.
    const label = state.label.endsWith(exercise) ? state.label : exercise
    if (was?.title === next.title && was.target === next.target && state.label === label) return
    write({ ...state, next, label })
  },
  stop() {
    write(null)
  },
}

/** Every change of the rest (started, extended, stopped), for the push alarm sync. */
export function onRestChange(l: (rest: RestState | null) => void): () => void {
  const wrapped = () => l(state)
  listeners.add(wrapped)
  return () => listeners.delete(wrapped)
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Whole seconds left; below zero, how long ago it ended. */
const secondsLeft = (rest: RestState | null) =>
  rest ? Math.ceil((rest.endsAt - Date.now()) / 1000) : 0

/**
 * Current rest, the seconds left and, once over, the seconds since. Checks four times a second
 * but only re-renders when the second shown changes.
 */
export function useRest(): { rest: RestState | null; left: number; over: number } {
  const rest = useSyncExternalStore(subscribe, () => state)
  const [tick, setTick] = useState(() => ({ rest, left: secondsLeft(rest) }))
  useEffect(() => {
    const update = () =>
      setTick((prev) => {
        const left = secondsLeft(rest)
        return prev.rest === rest && prev.left === left ? prev : { rest, left }
      })
    update()
    if (!rest) return
    const t = window.setInterval(update, 250)
    return () => window.clearInterval(t)
  }, [rest])
  const left = tick.rest === rest ? tick.left : secondsLeft(rest)
  return { rest, left: Math.max(0, left), over: Math.max(0, -left) }
}

export function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
