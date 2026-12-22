import { clsx } from 'clsx'
import { Pause, Play, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Ring } from '@/components/fx/Ring'
import { Button } from '@/components/ui/Button'
import { Sheet } from '@/components/ui/Sheet'
import { useSets, useWorkouts } from '@/data/hooks'
import { formatNumber } from '@/domain/training'
import type { Exercise } from '@/domain/types'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { buzz, playSound, scheduleCountdown, speak, unlockAudio } from '@/lib/sound'
import { useSoundPrefs } from '@/lib/useSoundPrefs'
import { useWakeLock } from '@/lib/wakeLock'
import {
  clockText,
  earlierRuns,
  keyOfPlan,
  planName,
  READY_SEC,
  resultText,
  rungReps,
  totalSec,
  type DynamicItem,
  type Phase,
} from './engine'
import { Review } from './Review'
import { runActions, useClock, useRun, type ClockView, type Run } from './run'

/** The clock, full screen: read from two metres away, and heard without looking. */
export function PlayPage() {
  const run = useRun()
  // Saving or leaving clears the run and goes somewhere of its own: only arriving here with
  // nothing running sends back to the setup.
  const [had] = useState(run !== null)
  if (!run) return had ? null : <Navigate to="/dynamic" replace />
  return run.tookSec === null ? <Player run={run} /> : <Review run={run} />
}

function Player({ run }: { run: Run }) {
  const nav = useNavigate()
  const lookup = useExerciseLookup()
  const view = useClock(run)
  const [leaving, setLeaving] = useState(false)
  const { plan } = run
  const byRounds = plan.setup.format === 'amrap' || plan.setup.format === 'ladder'
  useWakeLock(true)
  useClockSounds(run, view, lookup)

  // The clock ran out, here or while the app was closed.
  const over = !view.phase
  useEffect(() => {
    if (!over) return
    buzz([300, 100, 300, 100, 500])
    runActions.finish(totalSec(view.phases) - READY_SEC)
  }, [over, view.phases])
  if (!view.phase) return null

  const ask = () => {
    runActions.pause()
    setLeaving(true)
  }
  const goOn = () => {
    setLeaving(false)
    unlockAudio()
    runActions.resume()
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black pb-[max(env(safe-area-inset-bottom),14px)] pt-[max(env(safe-area-inset-top),10px)]">
      {view.phase.kind === 'work' && <span key={view.index} aria-hidden className="work-flash" />}
      <header className="relative flex items-center gap-3 px-5 landscape:px-8">
        <h1 className="min-w-0 flex-1 truncate font-display text-[18px] font-semibold uppercase tracking-[0.06em] text-ink-2">
          {planName(plan)}
        </h1>
        <button
          type="button"
          onClick={ask}
          aria-label="Terminar"
          className="-mr-3 grid size-12 shrink-0 place-items-center text-ink-2"
        >
          <X className="size-6" />
        </button>
      </header>
      <Track run={run} view={view} />
      {byRounds && view.phase.kind === 'work' ? (
        <Rounds run={run} view={view} lookup={lookup} />
      ) : (
        <Interval run={run} view={view} phase={view.phase} lookup={lookup} />
      )}

      <Sheet
        open={leaving}
        onClose={goOn}
        title="¿Lo dejamos aquí?"
        description="El reloj está parado."
        footer={
          <div className="flex flex-col gap-2 pb-1">
            <Button block size="lg" onClick={goOn}>
              Seguir
            </Button>
            {view.phase.kind !== 'ready' && (
              <Button variant="secondary" block onClick={() => runActions.finish()}>
                Terminar y guardar lo hecho
              </Button>
            )}
            <Button
              variant="ghost"
              block
              onClick={() => {
                runActions.clear()
                nav('/dynamic', { replace: true })
              }}
            >
              Descartarlo
            </Button>
          </div>
        }
      >
        <span />
      </Sheet>
    </div>
  )
}

/* ───────────── Sound and voice ───────────── */

function useClockSounds(run: Run, view: ClockView, lookup: (id: string) => Exercise) {
  const { index, phases } = view
  const { countdown } = useSoundPrefs()
  const { zeroAt, pausedAt, plan } = run
  const { items, setup } = plan

  // The end of the phase, on the audio clock: exact even with the page busy.
  useEffect(() => {
    const phase = phases[index]
    if (pausedAt || !phase || !Number.isFinite(phase.to)) return
    const next = phases[index + 1]
    const end = !next ? 'reward' : next.kind === 'rest' ? 'stop' : 'go'
    const endsAt = zeroAt + phase.to * 1000
    let cancel = scheduleCountdown(endsAt, end)
    // iOS stops the audio clock with the app in the background: set it right on coming back.
    const back = () => {
      if (document.visibilityState !== 'visible') return
      cancel()
      unlockAudio()
      cancel = scheduleCountdown(endsAt, end)
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      if (Date.now() < endsAt - 60) cancel()
    }
  }, [index, phases, zeroAt, pausedAt, countdown])

  useEffect(() => {
    const phase = phases[index]
    if (!phase) return
    const item = items[phase.item]!
    const { name } = lookup(item.exerciseId)
    if (phase.kind === 'work') {
      buzz([180, 60, 180])
      if (setup.format === 'emom') speak(`${item.reps} ${name}`)
    } else speak(phase.kind === 'ready' ? `Prepárate. ${name}` : `Siguiente: ${name}`)
    // The names are there from the start: only a new phase speaks.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  const lastMinute = setup.format === 'amrap' && view.phase?.kind === 'work' && view.left === 60
  useEffect(() => {
    if (!lastMinute) return
    playSound('half')
    speak('Último minuto')
  }, [lastMinute])
}

/* ───────────── What is on screen ───────────── */

/** The whole workout in a line: a stretch per go, the ones done in gold. */
function Track({ run, view }: { run: Run; view: ClockView }) {
  const { setup, spec } = run.plan
  if (setup.format === 'ladder') {
    const rungs = spec.rounds ?? 10
    return (
      <Bars
        items={Array.from({ length: rungs }, (_, i) => ({ size: rungs - i }))}
        done={run.marks.length}
        part={0}
      />
    )
  }
  if (setup.format === 'amrap')
    return <Bars items={[{ size: 1 }]} done={0} part={view.gone / (setup.minutes * 60)} />
  const work = view.phases.filter((p) => p.kind === 'work')
  const done = work.filter((p) => p.to <= (view.phase?.from ?? 0)).length
  const now = view.phase?.kind === 'work' ? view.phase : null
  const part = now ? 1 - (view.left - 1) / (now.to - now.from) : 0
  return <Bars items={work.map(() => ({ size: 1 }))} done={done} part={part} />
}

function Bars({
  items,
  done,
  part,
}: {
  items: readonly { size: number }[]
  done: number
  part: number
}) {
  return (
    <div className="relative mt-1 flex h-1 gap-[3px] px-5 landscape:px-8" aria-hidden>
      {items.map((it, i) => (
        <span
          key={i}
          className="relative overflow-hidden rounded-[1px] bg-panel-3"
          style={{ flex: it.size }}
        >
          <span
            className="absolute inset-0 origin-left bg-gold transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${i < done ? 1 : i === done ? Math.min(1, part) : 0})` }}
          />
        </span>
      ))}
    </div>
  )
}

const amount = (it: DynamicItem) =>
  [it.reps ? `${it.reps} reps` : null, it.weight ? `${formatNumber(it.weight)} kg` : null]
    .filter(Boolean)
    .join(' · ')

/** One thing at a time, with its clock: circuit, tabata, EMOM and the seconds to get ready. */
function Interval({
  run,
  view,
  phase,
  lookup,
}: {
  run: Run
  view: ClockView
  phase: Phase
  lookup: (id: string) => Exercise
}) {
  const { plan, pausedAt } = run
  const working = phase.kind === 'work'
  const item = plan.items[phase.item]!
  const next = view.phases.slice(view.index + 1).find((p) => p.kind === 'work')
  const following = working && next && next.item !== phase.item ? plan.items[next.item]! : null
  const word = pausedAt
    ? 'En pausa'
    : working
      ? 'Trabajo'
      : phase.kind === 'ready'
        ? 'Prepárate'
        : 'Descansa'
  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center justify-between gap-3 px-5 pt-4 landscape:flex-row landscape:justify-center landscape:gap-10 landscape:px-8">
      <div className="grid min-h-0 flex-1 place-items-center landscape:flex-none">
        <Ring
          key={view.index}
          frac={(view.left - 1) / (phase.to - phase.from)}
          smoothMs={pausedAt ? 0 : 1000}
          color={working ? 'var(--gold)' : 'var(--ink-2)'}
          className="w-[min(82vw,44vh)] landscape:w-[min(72vh,42vw)]"
        >
          <div className="text-center">
            <div
              className={clsx(
                'font-display text-[clamp(18px,5.6vw,26px)] font-semibold uppercase tracking-[0.16em] landscape:text-[clamp(16px,6vh,26px)]',
                working && !pausedAt ? 'text-gold' : 'text-ink-2',
              )}
            >
              {word}
            </div>
            <div
              role="timer"
              aria-live="off"
              className={clsx(
                'readout text-[clamp(104px,38vw,200px)] font-semibold leading-[0.86] landscape:text-[clamp(90px,40vh,190px)]',
                !working && 'text-ink-2',
                view.left <= 3 && 'text-gold',
              )}
            >
              {view.left}
            </div>
            <div className="mt-2 text-[14px] text-muted">{roundText(plan.setup.format, phase)}</div>
          </div>
        </Ring>
      </div>
      <div className="w-full max-w-md landscape:max-w-sm">
        <div key={view.index} className="alert-in mb-5 text-center landscape:text-left">
          {!working && (
            <div className="spec text-gold">
              {phase.kind === 'ready' ? 'Empiezas con' : 'Siguiente'}
            </div>
          )}
          <div className="text-balance font-display text-[clamp(30px,9.6vw,46px)] font-semibold uppercase leading-[0.98] tracking-[0.02em] landscape:text-[clamp(26px,9vh,42px)]">
            {lookup(item.exerciseId).name}
          </div>
          {amount(item) && (
            <div className="readout mt-1.5 text-[24px] font-semibold text-gold">{amount(item)}</div>
          )}
          <div className="mt-1.5 min-h-5 text-[14px] text-muted">
            {following ? `Luego: ${lookup(following.exerciseId).name}` : ''}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PauseButton run={run} wide={working} />
          {!working && (
            <Button variant="secondary" size="lg" onClick={() => runActions.skipTo(phase.to)}>
              Saltar
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function roundText(format: string, p: Phase): string {
  if (p.kind === 'ready') return 'El reloj arranca solo'
  if (format === 'emom') return `Minuto ${p.round} de ${p.of}`
  if (format === 'tabata') return `${p.round} de ${p.of}`
  return `Ronda ${p.round} de ${p.of}`
}

/** The whole list in view and one big button: AMRAP and ladder. */
function Rounds({
  run,
  view,
  lookup,
}: {
  run: Run
  view: ClockView
  lookup: (id: string) => Exercise
}) {
  const { plan, marks, pausedAt } = run
  const ladder = plan.setup.format === 'ladder'
  const rungs = plan.spec.rounds ?? 10
  const reps = rungReps(plan.spec, marks.length)
  const workouts = useWorkouts().data
  const sets = useSets().data
  const best = useMemo(
    () => (workouts && sets ? earlierRuns(keyOfPlan(plan), workouts, sets)?.best : null),
    [plan, workouts, sets],
  )
  const last = marks.length ? marks.at(-1)! - (marks.at(-2) ?? 0) : null

  const done = () => {
    unlockAudio()
    playSound('strike')
    buzz(40)
    runActions.mark()
    if (ladder && marks.length + 1 >= rungs) {
      playSound('reward', 0.25)
      runActions.finish()
    } else if (ladder) speak(String(reps - 1))
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-4 px-5 pt-3 landscape:flex-row landscape:gap-8 landscape:px-8">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="spec">{pausedAt ? 'En pausa' : ladder ? 'Tiempo' : 'Quedan'}</div>
            <div
              role="timer"
              aria-live="off"
              className={clsx(
                'readout text-[clamp(64px,21vw,112px)] font-semibold leading-[0.88] landscape:text-[clamp(52px,24vh,96px)]',
                !ladder && view.left <= 60 && 'text-gold',
              )}
            >
              {clockText(ladder ? view.gone : view.left)}
            </div>
          </div>
          <div className="text-right">
            <div className="spec">{ladder ? 'Repeticiones' : 'Rondas'}</div>
            <div
              key={marks.length}
              className="pop readout text-[clamp(64px,21vw,112px)] font-semibold leading-[0.88] text-gold landscape:text-[clamp(52px,24vh,96px)]"
            >
              {ladder ? reps : marks.length}
            </div>
          </div>
        </div>
        <ul className="mt-4 min-h-0 divide-y divide-line overflow-y-auto border-y border-line">
          {plan.items.map((it) => (
            <li
              key={it.exerciseId}
              className="flex min-h-[52px] items-center gap-4 py-1.5 landscape:min-h-8 landscape:py-0.5"
            >
              <span className="readout w-12 shrink-0 text-right text-[34px] font-semibold leading-none landscape:text-[24px]">
                {ladder ? reps : it.reps}
              </span>
              <span className="min-w-0">
                <span className="block text-[17px] font-medium leading-tight landscape:text-[15px]">
                  {lookup(it.exerciseId).name}
                </span>
                {it.weight && (
                  <span className="block text-[13px] text-muted">{formatNumber(it.weight)} kg</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 min-h-5 text-[13.5px] text-muted">
          {last != null ? `La última, en ${clockText(last)}` : ''}
          {last != null && best ? ' · ' : ''}
          {best ? `Tu mejor: ${resultText(best.result)}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-col gap-2 landscape:w-[38%] landscape:justify-end">
        <button
          type="button"
          onClick={done}
          disabled={Boolean(pausedAt)}
          className="press min-h-[clamp(96px,17vh,160px)] rounded-[10px] bg-gold font-display text-[clamp(30px,9.4vw,44px)] font-bold uppercase leading-none tracking-[0.04em] text-signal-ink disabled:bg-panel-3 disabled:text-muted landscape:min-h-0 landscape:flex-1 landscape:text-[clamp(26px,4.4vw,40px)]"
        >
          {ladder ? 'Hechas' : 'Ronda hecha'}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <PauseButton run={run} />
          <Button
            variant="secondary"
            size="lg"
            disabled={!marks.length}
            leading={<Undo2 className="size-5" />}
            onClick={() => runActions.unmark()}
          >
            Deshacer
          </Button>
        </div>
      </div>
    </div>
  )
}

function PauseButton({ run, wide = false }: { run: Run; wide?: boolean }) {
  const paused = run.pausedAt !== null
  return (
    <Button
      variant={paused ? 'primary' : 'secondary'}
      size="lg"
      className={wide ? 'col-span-2' : ''}
      leading={paused ? <Play className="size-5" /> : <Pause className="size-5" />}
      onClick={() => {
        unlockAudio()
        if (paused) runActions.resume()
        else runActions.pause()
      }}
    >
      {paused ? 'Seguir' : 'Pausa'}
    </Button>
  )
}
