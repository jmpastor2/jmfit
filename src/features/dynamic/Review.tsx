import { clsx } from 'clsx'
import { Minus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sparks } from '@/components/fx/Sparks'
import { Button } from '@/components/ui/Button'
import {
  queued,
  useActiveWorkout,
  useScans,
  useSets,
  useTrainingActions,
  useWorkouts,
} from '@/data/hooks'
import type { WorkoutFull } from '@/data/rows'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { newId } from '@/features/session/model'
import { formatShortDate } from '@/features/train/history'
import {
  clockText,
  earlierRuns,
  goesOf,
  keyOfPlan,
  planName,
  READY_SEC,
  resultOf,
  resultText,
  toWorkout,
} from './engine'
import { runActions, type Run } from './run'

const RPE: readonly (readonly [number, string])[] = [
  [6, 'Cómodo'],
  [7, 'Exigente'],
  [8, 'Duro'],
  [9, 'Muy duro'],
  [10, 'Al límite'],
]

/**
 * The end of a dynamic workout: what came out, against the best one, how hard it was, and it is
 * saved. With a session in progress it goes in as its last part; otherwise it is one of its own.
 */
export function Review({ run }: { run: Run }) {
  const nav = useNavigate()
  const lookup = useExerciseLookup()
  const workouts = useWorkouts().data
  const sets = useSets().data
  const scans = useScans().data
  const active = useActiveWorkout()
  const { saveWorkout, saveSets } = useTrainingActions()
  const { plan, marks } = run
  const tookSec = run.tookSec ?? 0
  const amrap = plan.setup.format === 'amrap'
  // Everything the clock gave is taken as done; one that was left out is taken off here.
  const all = useMemo(
    () => goesOf(plan, { workStartedAt: 0, tookSec, marks }),
    [plan, tookSec, marks],
  )
  const [missed, setMissed] = useState(0)
  const [extra, setExtra] = useState(0)
  const [rpe, setRpe] = useState<number | null>(null)
  const [saved, setSaved] = useState(false)

  const goes = useMemo(
    () =>
      amrap
        ? goesOf(plan, { workStartedAt: 0, tookSec, marks, extra })
        : all.slice(0, all.length - missed),
    [amrap, plan, tookSec, marks, extra, all, missed],
  )
  const build = (workoutId: string, firstIndex: number) =>
    toWorkout({
      plan,
      log: { workStartedAt: run.zeroAt + READY_SEC * 1000, tookSec, marks },
      goes,
      workoutId,
      firstIndex,
      lookup,
      newId,
    })
  const result = useMemo(() => {
    const w = toWorkout({
      plan,
      log: { workStartedAt: 0, tookSec, marks },
      goes,
      workoutId: '',
      firstIndex: 0,
      lookup,
      newId: () => '',
    })
    return resultOf({ plan: w.slots }, w.sets)
  }, [plan, tookSec, marks, goes, lookup])
  const earlier = useMemo(
    () => (workouts && sets ? earlierRuns(keyOfPlan(plan), workouts, sets) : null),
    [plan, workouts, sets],
  )
  const beaten = Boolean(result && earlier && result.score > earlier.best.result.score)

  const discard = () => {
    runActions.clear()
    nav(active ? '/session' : '/dynamic', { replace: true })
  }

  const save = () => {
    setSaved(true)
    if (active) {
      const { slots, sets: done } = build(active.id, active.plan.length)
      queued(saveWorkout({ ...active, plan: [...active.plan, ...slots] }))
      queued(saveSets(done))
      nav('/session', { replace: true })
    } else {
      const id = newId()
      const { slots, sets: done } = build(id, 0)
      const startedAt = run.zeroAt + READY_SEC * 1000
      const workout: WorkoutFull = {
        id,
        name: planName(plan),
        programId: null,
        dayId: null,
        startedAt: new Date(startedAt).toISOString(),
        // By the clock: the pauses are not training.
        endedAt: new Date(startedAt + tookSec * 1000).toISOString(),
        notes: null,
        sessionRpe: rpe,
        bodyweight: workouts?.find((w) => w.bodyweight)?.bodyweight ?? scans?.at(-1)?.peso ?? null,
        deload: false,
        plan: slots,
      }
      queued(saveWorkout(workout, { quiet: true }))
      queued(saveSets(done))
      nav(`/session/${id}/summary`, { replace: true })
    }
    runActions.clear()
  }

  if (!result || !goes.length)
    return (
      <Frame>
        <h1 className="font-display text-[30px] font-semibold uppercase tracking-[0.04em]">
          Nada que guardar
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">
          {amrap || plan.setup.format === 'ladder'
            ? 'No llegaste a cerrar ninguna ronda.'
            : 'Paraste antes de acabar el primer ejercicio.'}
        </p>
        {amrap && (
          <Count
            label="Ejercicios hechos de la primera ronda"
            value={extra}
            max={plan.items.length - 1}
            onChange={setExtra}
          />
        )}
        <Button block size="lg" className="mt-8" onClick={discard}>
          Salir
        </Button>
      </Frame>
    )

  return (
    <Frame>
      <Sparks burst={run.zeroAt} x={0.5} y={0.26} />
      <div className="relative">
        <div className="spec text-gold">{planName(plan)}</div>
        <h1 className="alert-word mt-2 text-balance font-display text-[clamp(52px,17vw,88px)] font-bold uppercase leading-[0.88] tracking-[0.01em]">
          {resultText(result)}
        </h1>
        <p className="mt-3 text-[14.5px] text-ink-2">
          {beaten ? (
            <span className="font-semibold text-gold">
              Tu mejor marca. Antes, {resultText(earlier!.best.result)}.
            </span>
          ) : earlier ? (
            `Tu mejor sigue siendo ${resultText(earlier.best.result)}, del ${formatShortDate(earlier.best.date)}.`
          ) : (
            `${clockText(tookSec)} de reloj. Queda como referencia para la próxima.`
          )}
        </p>
      </div>

      {amrap ? (
        <Count
          label="Y de la ronda a medias, ejercicios hechos"
          value={extra}
          max={plan.items.length - 1}
          onChange={setExtra}
        />
      ) : (
        plan.setup.format !== 'ladder' && (
          <Count
            label="¿Te saltaste alguno?"
            value={missed}
            max={all.length - 1}
            onChange={setMissed}
          />
        )
      )}

      {!active && (
        <fieldset className="mt-7">
          <legend className="spec mb-2 flex w-full justify-between">
            <span>Cómo ha sido</span>
            <span className="text-gold">{RPE.find(([n]) => n === rpe)?.[1]}</span>
          </legend>
          <div className="grid grid-cols-5 gap-1.5">
            {RPE.map(([n, label]) => (
              <button
                key={n}
                type="button"
                aria-pressed={rpe === n}
                aria-label={`${n}, ${label}`}
                onClick={() => setRpe(n)}
                className={clsx(
                  'press readout h-14 rounded-[6px] border text-[24px] font-semibold',
                  rpe === n
                    ? 'border-gold bg-gold text-signal-ink'
                    : 'border-line bg-panel-2 text-ink-2',
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-8 flex flex-col gap-1">
        <Button block size="lg" loading={saved} onClick={save}>
          {active ? `Añadir a ${active.name}` : 'Guardar'}
        </Button>
        <Button variant="ghost" block disabled={saved} onClick={discard}>
          Descartar
        </Button>
      </div>
    </Frame>
  )
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-[max(env(safe-area-inset-top),28px)]">
        {children}
      </div>
    </div>
  )
}

function Count({
  label,
  value,
  max,
  onChange,
}: {
  label: string
  value: number
  max: number
  onChange: (n: number) => void
}) {
  const step = (by: number) => onChange(Math.min(max, Math.max(0, value + by)))
  return (
    <div className="mt-7 flex items-center justify-between gap-4 border-y border-line py-3">
      <span className="text-[14.5px]">{label}</span>
      <span className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label="Uno menos"
          disabled={value <= 0}
          onClick={() => step(-1)}
          className="press grid size-12 place-items-center rounded-[6px] border border-line disabled:opacity-40"
        >
          <Minus className="size-5" />
        </button>
        <span className="readout w-10 text-center text-[28px] font-semibold" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          aria-label="Uno más"
          disabled={value >= max}
          onClick={() => step(1)}
          className="press grid size-12 place-items-center rounded-[6px] border border-line disabled:opacity-40"
        >
          <Plus className="size-5" />
        </button>
      </span>
    </div>
  )
}
