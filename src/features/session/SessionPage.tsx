import { clsx } from 'clsx'
import { ChevronLeft, Plus, Timer } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import {
  queued,
  useActiveProgram,
  useActiveWorkout,
  useMe,
  useProgramActions,
  useSets,
  useTrainingActions,
  useWorkouts,
} from '@/data/hooks'
import type { WorkoutFull } from '@/data/rows'
import { detectPRs, formatNumber } from '@/domain/training'
import type { Exercise, LoggedSet, PersonalRecord, SetTechnique, Slot } from '@/domain/types'
import { DynamicBlock } from '@/features/dynamic/DynamicBlock'
import { ExercisePicker } from '@/features/exercise/ExercisePicker'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { useReadiness } from '@/features/today/useReadiness'
import { buzz, speak } from '@/lib/sound'
import { useNow } from '@/lib/useNow'
import { useWakeLock } from '@/lib/wakeLock'
import type { SetValues } from './ActiveSet'
import { ExerciseCard } from './ExerciseCard'
import { FinishSheet } from './FinishSheet'
import { QuickCheckin } from './QuickCheckin'
import {
  blockDone,
  buildBlock,
  historyFor,
  groupSlots,
  isMini,
  newId,
  nextBlock,
  nextInSuperset,
  nextSetIndex,
  quickFill,
  restAfter,
  slotFor,
  supersetOf,
  tidySupersets,
  withExercise,
  type ExerciseBlock,
  type RowState,
} from './model'
import { RecordBurst, type Burst } from './RecordBurst'
import { RestPanel } from './RestPanel'
import { spoken } from './restSound'
import { fmtClock, restTimer, type RestState } from './restTimer'
import { saveDraft, saveFocus, savedFocus } from './sessionUi'
import { upcoming } from './setText'

/**
 * Keep the set to do in view, between the sticky header and the rest panel docked at the
 * bottom. Only scrolls when it is (partly) hidden, and only as far as needed: scrolling a set
 * that was already visible made the screen jump back up after every set.
 */
function revealActiveSet(behavior: ScrollBehavior) {
  // Next frame: the rest panel that starts with the set has been laid out by then.
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>('[data-active-set]')
    if (!el) return
    const r = el.getBoundingClientRect()
    const header = document.querySelector('[data-session-header]')?.getBoundingClientRect()
    const panel = document.querySelector('[data-rest-panel]')?.getBoundingClientRect()
    const top = (header?.bottom ?? 0) + 8
    const bottom = window.innerHeight - (panel?.height ?? 0) - 8
    let delta = 0
    if (r.top < top || r.height > bottom - top) delta = r.top - top
    else if (r.bottom > bottom) delta = r.bottom - bottom
    if (Math.abs(delta) < 2) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollBy({ top: delta, behavior: reduce ? 'instant' : behavior })
  })
}

/** Stable empties: a fresh `[]` each render would recompute every block. */
const NO_SETS: LoggedSet[] = []
const NO_WORKOUTS: WorkoutFull[] = []

/** Event-time clock (sets are stamped when logged, never during render). */
const nowIso = () => new Date().toISOString()
const nowDate = () => new Date()

export function SessionPage() {
  const workout = useActiveWorkout()
  const workouts = useWorkouts()
  if (workouts.isPending) return null
  if (!workout) return <NoActiveSession />
  return <Session key={workout.id} workout={workout} />
}

/**
 * No session open: back to Hoy. Not at once: closing a session empties this screen in the same
 * moment it navigates to the summary, and an immediate redirect used to win that race and send
 * the person home instead of to the summary.
 */
function NoActiveSession() {
  const nav = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (pathname === '/session') nav('/', { replace: true })
    }, 150)
    return () => window.clearTimeout(t)
  }, [nav, pathname])
  return null
}

function Session({ workout }: { workout: WorkoutFull }) {
  const nav = useNavigate()
  const me = useMe()
  const { toast } = useToast()
  const sets = useSets().data ?? NO_SETS
  const workouts = useWorkouts().data ?? NO_WORKOUTS
  const lookup = useExerciseLookup()
  const readiness = useReadiness()
  const { saveSets, saveWorkout, deleteSets } = useTrainingActions()
  const { program } = useActiveProgram()
  // Only shapes the quick-fill previews; the sets themselves are stamped when logged.
  const renderNow = useNow(60_000)
  const { save: saveProgram } = useProgramActions()

  useWakeLock(true)

  const logged = useMemo(() => sets.filter((s) => s.workoutId === workout.id), [sets, workout.id])

  const blockAt = useCallback(
    (slot: Slot, index: number, done: readonly LoggedSet[]) => {
      const exercise = lookup(slot.exerciseId)
      return buildBlock({
        index,
        slot,
        exercise,
        history: historyFor(exercise.id, sets, workouts, workout.id),
        logged: done,
        deload: workout.deload,
        readiness: readiness.level,
        bodyweight: workout.bodyweight,
        lookup,
        free: workout.programId == null,
      })
    },
    [workout, lookup, sets, workouts, readiness.level],
  )
  const blocks = useMemo(
    () => workout.plan.map((slot, index) => blockAt(slot, index, logged)),
    [workout.plan, blockAt, logged],
  )

  const inSession = useMemo(() => new Set(workout.plan.map((s) => s.exerciseId)), [workout.plan])
  const [focus, setFocusState] = useState<number | null>(() => {
    // Back in the app (or reopened after the phone closed it): the exercise that was open.
    const saved = savedFocus(workout.id)
    if (saved !== undefined && (saved === null || saved < blocks.length)) return saved
    const firstOpen = blocks.findIndex((b) => !blockDone(b))
    return firstOpen === -1 ? null : firstOpen
  })

  // Opening one card closes another, often above it. iOS has no scroll anchoring, so the
  // whole list jumped by the height of the card that closed: keep the card being opened (or
  // tapped) where it was on screen.
  const anchor = useRef<{ index: number; top: number } | null>(null)
  const setFocus = useCallback(
    (next: number | null, keep: number | null = next) => {
      const el = keep == null ? null : document.querySelector(`[data-card="${keep}"]`)
      anchor.current =
        el && keep != null ? { index: keep, top: el.getBoundingClientRect().top } : null
      setFocusState(next)
      saveFocus(workout.id, next)
    },
    [workout.id],
  )
  // Every commit, before paint: a no-op unless a focus change left an anchor.
  useLayoutEffect(() => {
    const a = anchor.current
    if (!a) return
    anchor.current = null
    const el = document.querySelector(`[data-card="${a.index}"]`)
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - a.top)
  })

  // The set to do changed (logged, next exercise, card opened): bring it into view. Without
  // animation the first time, so coming back to the app lands straight on it.
  const activeRow = focus == null ? -1 : (blocks[focus]?.rows.findIndex((r) => !r.done) ?? -1)
  const activeKey = activeRow === -1 ? null : `${focus}:${activeRow}`
  // Logging a set puts its row above the next one (and a work set is taller than a warm-up),
  // which pushed «Serie hecha» down every time. The button stays where it was on screen, so a
  // run of sets is logged without moving the thumb.
  const hold = useRef<{ key: string | null; focus: number | null; top: number } | null>(null)
  const holdActiveSet = () => {
    const el = document.querySelector('[data-log-set]')
    hold.current = el ? { key: activeKey, focus, top: el.getBoundingClientRect().top } : null
  }
  useLayoutEffect(() => {
    const h = hold.current
    if (!h || h.key === activeKey) return
    hold.current = null
    const el = h.focus === focus ? document.querySelector('[data-log-set]') : null
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - h.top)
  })

  const revealed = useRef(false)
  useEffect(() => {
    if (activeKey == null) return
    revealActiveSet(revealed.current ? 'smooth' : 'instant')
    revealed.current = true
  }, [activeKey])
  const [picker, setPicker] = useState<
    { mode: 'add' } | { mode: 'swap' | 'join'; index: number } | null
  >(null)
  const [finishing, setFinishing] = useState(false)
  // The set just logged (and whether it broke a record): its row flashes once.
  const [fresh, setFresh] = useState<{ id: string; pr: boolean } | null>(null)
  const [burst, setBurst] = useState<Burst | null>(null)
  const endBurst = useCallback(() => setBurst(null), [])

  const prior = (exerciseId: string, excludeId: string) =>
    sets.filter((s) => s.exerciseId === exerciseId && s.id !== excludeId)

  const logSet = async (block: ExerciseBlock, row: RowState, values: SetValues) => {
    const set: LoggedSet = {
      id: newId(),
      workoutId: workout.id,
      exerciseId: block.exercise.id,
      exerciseIndex: block.index,
      setIndex: nextSetIndex(logged, block.index),
      kind: values.ramp ? 'warmup' : row.target.kind,
      weight: values.weight,
      reps: values.reps,
      rir: row.target.kind === 'warmup' || values.ramp ? null : values.rir,
      doneAt: nowIso(),
    }
    const prs = set.kind === 'warmup' ? [] : detectPRs(set, prior(set.exerciseId, set.id))
    // The exercise as it stands with this set in: what is next, and with how much.
    const after = blockAt(block.slot, block.index, [...logged, set])
    const finished = blockDone(after)
    const pendingMinis = after.doneWork >= after.plannedWork && !finished
    const turn = set.kind !== 'warmup' && !pendingMinis ? nextInSuperset(blocks, after) : null
    saveDraft(workout.id, null)
    setFresh({ id: set.id, pr: prs.length > 0 })
    buzz(prs.length ? [15, 40, 30] : 12)
    if (prs.length) setBurst({ ...prBurst(prs[0]!), exercise: block.exercise.name })
    // On to the next exercise. With none left (the last one, a free session) this card stays
    // open with «Añadir serie» at hand, instead of folding the screen away under the thumb.
    const next = turn?.block ?? (finished ? nextBlock(blocks, block.index) : after)
    const rest = turn ? turn.rest : restAfter(block, set, values.ramp)
    if (next && rest > 0)
      restTimer.start(
        rest,
        next.index === block.index ? block.exercise.name : `Siguiente: ${next.exercise.name}`,
        comingUp(next),
      )
    else restTimer.stop()
    if (next && next.index !== block.index) setFocus(next.index)
    // No rest before this one: it is said now, with the hands already on the next machine.
    if (turn && !rest) sayNext(turn.block)
    holdActiveSet()
    queued(saveSets([set]))
  }

  /** The short sets of a technique ended before the usual number: the exercise is done. */
  const endMinis = (block: ExerciseBlock) => {
    const plan = workout.plan.map((s, i) =>
      i === block.index ? { ...s, minis: block.doneMinis } : s,
    )
    restTimer.stop()
    const next = nextBlock(blocks, block.index)
    if (next) {
      restTimer.start(block.slot.restSec, `Siguiente: ${next.exercise.name}`, comingUp(next))
      setFocus(next.index)
    }
    queued(saveWorkout({ ...workout, plan }))
  }

  const setTechnique = (index: number, technique: SetTechnique | undefined) => {
    const plan = workout.plan.map((s, i) => {
      if (i !== index) return s
      const { technique: _old, minis: _done, ...rest } = s
      // Straight sets picked by hand stay so, whatever was done the last time.
      return { ...rest, technique: technique ?? 'straight' }
    })
    saveDraft(workout.id, null)
    queued(saveWorkout({ ...workout, plan }))
  }

  /** One exercise back to back with those others; `plan` when one of them is new. */
  const group = (index: number, others: readonly number[], plan = workout.plan) => {
    const { plan: next, from } = groupSlots(plan, index, others)
    const to = from.indexOf(index)
    const card = document.querySelector(`[data-card="${index}"]`)
    if (card) anchor.current = { index: to, top: card.getBoundingClientRect().top }
    setFocusState(to)
    saveFocus(workout.id, to)
    // Out of a superset, one that had no rest of its own takes the usual one.
    const rested = next.map((s) =>
      s.superset || s.restSec ? s : { ...s, restSec: lookup(s.exerciseId).restSec },
    )
    const moved = logged
      .map((s) => ({ ...s, exerciseIndex: from.indexOf(s.exerciseIndex) }))
      .filter((s, i) => s.exerciseIndex !== logged[i]!.exerciseIndex)
    queued(saveWorkout({ ...workout, plan: rested }))
    if (moved.length) queued(saveSets(moved))
  }

  const setWarmup = (index: number, warmup: boolean) => {
    const plan = workout.plan.map((s, i) => (i === index ? { ...s, warmup } : s))
    saveDraft(workout.id, null)
    queued(saveWorkout({ ...workout, plan }))
  }

  const addExercise = async (e: Exercise) => {
    const plan = [...workout.plan, slotFor(e)]
    setFocus(plan.length - 1)
    queued(saveWorkout({ ...workout, plan }))
  }

  /**
   * The same swap keeps happening (the machine of the plan is always taken, or another one
   * suits better): offer to make it part of the program, so the next session starts right.
   */
  const offerProgramSwap = (slotId: string, from: Exercise, to: Exercise) => {
    if (!program || workout.programId !== program.id) return
    const day = program.days.find((d) => d.slots.some((s) => s.id === slotId))
    if (!day) return
    toast(`¿Usar ${to.name} siempre en ${day.name}?`, 'info', {
      action: {
        label: 'Guardar',
        onAction: () => {
          queued(
            saveProgram({
              ...program,
              days: program.days.map((d) =>
                d.id !== day.id
                  ? d
                  : {
                      ...d,
                      slots: d.slots.map((s) => (s.id === slotId ? withExercise(s, from, to) : s)),
                    },
              ),
            }),
          )
          toast(`${day.name}: ${from.name} → ${to.name}`, 'success')
        },
      },
    })
  }

  const swapExercise = async (index: number, e: Exercise) => {
    const slot = workout.plan[index]
    if (!slot) return
    const from = lookup(slot.exerciseId)
    offerProgramSwap(slot.id, from, e)
    const mine = logged.filter((s) => s.exerciseIndex === index)
    const doneWork = mine.filter((s) => s.kind !== 'warmup' && !isMini(s)).length
    if (doneWork === 0) {
      // Nothing but warm-ups (or nothing): swap in place; those warm-ups were for the old one.
      const plan = workout.plan.map((s, i) => (i === index ? withExercise(s, from, e) : s))
      // Queued together, sent in this order; the screen does not wait for the network.
      queued(saveWorkout({ ...workout, plan }))
      queued(deleteSets(mine.map((s) => s.id)))
      return
    }
    // Work sets already done stay with the exercise they were done on; the replacement comes
    // right after it with the sets that were left, and later exercises move down one place.
    const { superset: _goesOn, ...own } = slot
    const kept = { ...own, sets: doneWork }
    const replacement = {
      ...withExercise(slot, from, e),
      id: newId(),
      sets: Math.max(1, slot.sets - doneWork),
    }
    const plan = [
      ...workout.plan.slice(0, index),
      kept,
      replacement,
      ...workout.plan.slice(index + 1),
    ]
    const moved = logged
      .filter((s) => s.exerciseIndex > index)
      .map((s) => ({ ...s, exerciseIndex: s.exerciseIndex + 1 }))
    setFocus(index + 1)
    queued(saveWorkout({ ...workout, plan }))
    queued(saveSets(moved))
  }

  /** Log every pending work set of an exercise at once (done while resting, or written later). */
  const fillRemaining = async (block: ExerciseBlock) => {
    const q = quickFill(block, workout.id, logged, nowDate())
    if (!q) return
    const next = block.plannedMinis ? undefined : nextBlock(blocks, block.index)
    if (next) setFocus(next.index)
    const prs = q.sets.flatMap((s) => detectPRs(s, prior(s.exerciseId, s.id)))
    if (prs.length) setBurst({ ...prBurst(prs[0]!), exercise: block.exercise.name })
    queued(saveSets(q.sets))
  }

  const addSet = async (index: number) => {
    const plan = workout.plan.map((s, i) => (i === index ? { ...s, sets: s.sets + 1 } : s))
    queued(saveWorkout({ ...workout, plan }))
  }

  const removeExercise = async (index: number) => {
    const ids = logged.filter((s) => s.exerciseIndex === index).map((s) => s.id)
    // Later exercises move up one position: their sets follow.
    const moved = logged
      .filter((s) => s.exerciseIndex > index)
      .map((s) => ({ ...s, exerciseIndex: s.exerciseIndex - 1 }))
    const plan = tidySupersets(workout.plan.filter((_, i) => i !== index))
    setFocus(null)
    queued(saveWorkout({ ...workout, plan }))
    queued(deleteSets(ids))
    queued(saveSets(moved))
  }

  /** The dynamic part goes as a whole: its exercises are one thing, done to one clock. */
  const removeDynamic = () => {
    const kept = workout.plan.flatMap((s, i) => (s.dynamic ? [] : [i]))
    const ids = logged.filter((s) => workout.plan[s.exerciseIndex]?.dynamic).map((s) => s.id)
    const moved = logged
      .filter(
        (s) => kept.includes(s.exerciseIndex) && kept.indexOf(s.exerciseIndex) !== s.exerciseIndex,
      )
      .map((s) => ({ ...s, exerciseIndex: kept.indexOf(s.exerciseIndex) }))
    setFocus(null)
    queued(saveWorkout({ ...workout, plan: workout.plan.filter((s) => !s.dynamic) }))
    queued(deleteSets(ids))
    if (moved.length) queued(saveSets(moved))
  }

  return (
    // Scroll anchoring off: the focus change above keeps the place by hand, on every browser.
    <div className="min-h-dvh pb-[60vh] [overflow-anchor:none]">
      <SessionHeader
        workout={workout}
        blocks={blocks}
        focus={focus}
        onBack={() => nav('/')}
        onFinish={() => setFinishing(true)}
      />
      <div className="px-4">
        <QuickCheckin />
        {workout.deload && (
          <p className="mb-3 border-l-2 border-gold pl-3 text-[13.5px] text-ink-2">
            Semana de descarga: menos series y más margen. Tu cuerpo consolida lo ganado.
          </p>
        )}
        {readiness.level === 'easy' && (
          <p className="mb-3 border-l-2 border-warn pl-3 text-[13.5px] text-ink-2">
            Hoy vas justo de recuperación: el plan no sube pesos y deja una repetición más en
            recámara.
          </p>
        )}
        <ol className="flex flex-col gap-3">
          {blocks.map((b) =>
            b.slot.dynamic ? (
              // One card for all of it, where it starts.
              !blocks[b.index - 1]?.slot.dynamic && (
                <DynamicBlock
                  key="dynamic"
                  plan={workout.plan}
                  sets={logged}
                  onRemove={removeDynamic}
                />
              )
            ) : (
              <ExerciseCard
                key={`${b.index}-${b.exercise.id}`}
                block={b}
                workoutId={workout.id}
                fresh={fresh}
                total={blocks.length}
                open={focus === b.index}
                onToggle={() => setFocus(focus === b.index ? null : b.index, b.index)}
                onLog={(row, v) => logSet(b, row, v)}
                onSwap={() => setPicker({ mode: 'swap', index: b.index })}
                onAddSet={() => addSet(b.index)}
                onRemove={() => removeExercise(b.index)}
                onTechnique={(t) => setTechnique(b.index, t)}
                onWarmup={(on) => setWarmup(b.index, on)}
                group={supersetOf(blocks, b.slot)}
                joinable={blocks.filter(
                  (o) =>
                    o.index !== b.index &&
                    !o.slot.dynamic &&
                    (!blockDone(o) || (o.slot.superset && o.slot.superset === b.slot.superset)),
                )}
                onGroup={(others) => group(b.index, others)}
                onGroupNew={() => setPicker({ mode: 'join', index: b.index })}
                onGo={(index) => setFocus(index)}
                onEndMinis={() => endMinis(b)}
                onEditSet={async (set) => queued(saveSets([set]))}
                quick={quickFill(b, workout.id, logged, renderNow)}
                onQuick={() => fillRemaining(b)}
                onDeleteSet={async (set) => queued(deleteSets([set.id]))}
                barKg={me.barKg}
                plates={me.platesKg}
                allSets={sets}
              />
            ),
          )}
        </ol>
        {!blocks.length && (
          <p className="py-10 text-center text-[14px] text-muted">
            Sesión libre: añade el primer ejercicio.
          </p>
        )}
        <Button
          variant="secondary"
          block
          className="mt-4"
          leading={<Plus className="size-4" />}
          onClick={() => setPicker({ mode: 'add' })}
        >
          Añadir ejercicio
        </Button>
        <Button
          variant="ghost"
          block
          className="mt-1"
          leading={<Timer className="size-4" />}
          onClick={() => nav('/dynamic')}
        >
          Acabar con un final dinámico
        </Button>
        <Button block size="lg" className="mt-3" onClick={() => setFinishing(true)}>
          Terminar entreno
        </Button>
      </div>

      <RestPanel />
      <RecordBurst burst={burst} onEnd={endBurst} />

      <ExercisePicker
        open={picker !== null}
        onClose={() => setPicker(null)}
        title={
          picker?.mode === 'swap'
            ? 'Cambiar ejercicio'
            : picker?.mode === 'join'
              ? 'Unir otro ejercicio'
              : 'Añadir ejercicio'
        }
        {...(picker?.mode === 'swap' ? { suggestFor: blocks[picker.index]?.exercise } : {})}
        exclude={inSession}
        onPick={(e) => {
          if (picker?.mode === 'swap') void swapExercise(picker.index, e)
          else if (picker?.mode === 'join') {
            const { index } = picker
            const others = supersetOf(blocks, workout.plan[index]!).map((b) => b.index)
            group(
              index,
              [...others.filter((o) => o !== index), workout.plan.length],
              [...workout.plan, slotFor(e)],
            )
          } else void addExercise(e)
        }}
      />
      <FinishSheet
        open={finishing}
        onClose={() => setFinishing(false)}
        workout={workout}
        logged={logged}
        pending={blocks
          .filter((b) => b.plannedWork > 0 && b.doneWork === 0)
          .map((b) => ({
            key: `${b.index}-${b.exercise.id}`,
            name: b.exercise.name,
            summary: quickFill(b, workout.id, logged, renderNow)?.summary ?? null,
            onLog: () => fillRemaining(b),
          }))}
      />
    </div>
  )
}

/** The next set of an exercise, for the end of the rest: «Serie 3», «60 kg × 8–10 · RIR 2». */
function comingUp(b: ExerciseBlock): NonNullable<RestState['next']> | undefined {
  const row = b.rows.find((r) => !r.done)
  if (!row) return undefined
  const { kind } = row.target
  const n = b.rows.filter((r) => r.target.kind === kind).indexOf(row) + 1
  return upcoming(row.target, n, b.exercise.timed)
}

/** The next exercise of the round, read out when the voice is on. */
function sayNext(b: ExerciseBlock) {
  const next = comingUp(b)
  if (next) speak(`${b.exercise.name}. ${spoken(next.target)}`)
}

function prBurst(pr: PersonalRecord): Omit<Burst, 'exercise'> {
  const v = formatNumber(pr.value)
  const id = pr.setId
  if (pr.kind === 'e1rm') return { id, title: 'Récord · 1RM estimado', value: `${v} kg` }
  if (pr.kind === 'weight') return { id, title: 'Récord de peso', value: `${v} kg` }
  if (pr.kind === 'reps')
    return {
      id,
      title: pr.atWeight ? `Récord con ${formatNumber(pr.atWeight)} kg` : 'Récord de repeticiones',
      value: `${v} reps`,
    }
  return { id, title: 'Récord de volumen', value: `${v} kg` }
}

/* ───────────── Header ───────────── */

function SessionHeader({
  workout,
  blocks,
  focus,
  onBack,
  onFinish,
}: {
  workout: WorkoutFull
  blocks: readonly ExerciseBlock[]
  focus: number | null
  onBack: () => void
  onFinish: () => void
}) {
  const now = useNow(1000)
  const elapsed = Math.max(
    0,
    Math.floor((now.getTime() - new Date(workout.startedAt).getTime()) / 1000),
  )
  const h = Math.floor(elapsed / 3600)
  const clock = h ? `${h}:${fmtClock(elapsed % 3600).padStart(5, '0')}` : fmtClock(elapsed)
  return (
    <header
      data-session-header
      className="safe-top sticky top-0 z-30 mb-4 border-b border-line bg-canvas/90 backdrop-blur-xl"
    >
      <div className="flex items-center gap-2 px-4 pb-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver (la sesión sigue abierta)"
          className="-ml-2 grid size-11 place-items-center text-ink-2"
        >
          <ChevronLeft className="size-6" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="spec text-gold">En curso · {clock}</div>
          <h1 className="truncate font-display text-[22px] font-semibold uppercase tracking-[0.05em]">
            {workout.name}
          </h1>
        </div>
        <button type="button" onClick={onFinish} className="spec tap-link px-1 text-gold">
          Terminar
        </button>
      </div>
      <div className="flex h-[3px] w-full gap-[3px]" aria-hidden>
        {/* One stretch per exercise, as long as its sets: how far along, and in which one. */}
        {blocks.map((b) => {
          const all = b.plannedWork + b.plannedMinis
          const done = Math.min(1, all ? (b.doneWork + b.doneMinis) / all : 1)
          return (
            <span
              key={b.index}
              className={clsx(
                'relative overflow-hidden transition-colors duration-300',
                focus === b.index ? 'bg-line-strong' : 'bg-panel-3',
              )}
              style={{ flex: Math.max(1, all) }}
            >
              <span
                className="absolute inset-0 origin-left bg-gold transition-transform duration-500 ease-out"
                style={{ transform: `scaleX(${done})` }}
              />
            </span>
          )
        })}
      </div>
    </header>
  )
}
