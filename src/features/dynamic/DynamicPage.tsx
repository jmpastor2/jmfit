import { clsx } from 'clsx'
import { RefreshCw, Shuffle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Chip, Segmented } from '@/components/ui/primitives'
import { DYNAMIC_MOVES, type DynamicGear } from '@/content/dynamic'
import { useActiveWorkout, useSets, useWorkouts } from '@/data/hooks'
import { formatNumber } from '@/domain/training'
import type { DynamicFocus, DynamicLevel, Exercise } from '@/domain/types'
import { ExerciseThumb } from '@/features/exercise/ExerciseRow'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { TechniqueSheet } from '@/features/exercise/TechniqueSheet'
import { restTimer } from '@/features/session/restTimer'
import { formatShortDate } from '@/features/train/history'
import { unlockAudio } from '@/lib/sound'
import {
  buildPlan,
  earlierRuns,
  FOCUS_LABEL,
  formatInfo,
  FORMATS,
  itemOf,
  keyOfPlan,
  LEVEL_LABEL,
  replaceMove,
  resultText,
  timeline,
  totalSec,
  READY_SEC,
  type DynamicPlan,
  type DynamicSetup,
} from './engine'
import { Rhythm } from './Rhythm'
import { runActions, savedSetup, saveSetup, useRun } from './run'

const DEFAULT_SETUP: DynamicSetup = {
  format: 'circuit',
  minutes: 12,
  level: 'medium',
  focus: 'full',
  gear: 'free',
}

const GEAR: { value: DynamicGear; label: string }[] = [
  { value: 'none', label: 'Sin material' },
  { value: 'free', label: 'Mancuernas' },
  { value: 'gym', label: 'Toda la sala' },
]

/** The clock decides: choose the format and the time, and Forja puts the exercises. */
export function DynamicPage() {
  const nav = useNavigate()
  const run = useRun()
  const active = useActiveWorkout()
  const lookup = useExerciseLookup()
  const workouts = useWorkouts().data
  const sets = useSets().data
  // «Repetir» of one already done arrives with its plan.
  const given = (useLocation().state as { plan?: DynamicPlan } | null)?.plan

  /** The load used last time in a dynamic workout: what is lifted fresh says nothing here. */
  const weightOf = (id: string) => {
    let last: { at: string; kg: number } | null = null
    for (const s of sets ?? [])
      if (s.paced && s.exerciseId === id && s.weight && (!last || s.doneAt > last.at))
        last = { at: s.doneAt, kg: s.weight }
    return last?.kg ?? null
  }
  const [plan, setPlan] = useState<DynamicPlan>(
    () =>
      given ??
      buildPlan(savedSetup<DynamicSetup>() ?? DEFAULT_SETUP, DYNAMIC_MOVES, Math.random, weightOf),
  )
  const [technique, setTechnique] = useState<Exercise | null>(null)
  const { setup, spec } = plan
  const info = formatInfo(setup.format)

  const earlier = useMemo(
    () => (workouts && sets ? earlierRuns(keyOfPlan(plan), workouts, sets) : null),
    [plan, workouts, sets],
  )

  const change = (patch: Partial<DynamicSetup>) => {
    const next = { ...setup, ...patch }
    const { minutes } = formatInfo(next.format)
    // The nearest length the format has.
    next.minutes = minutes.length
      ? minutes.reduce((a, b) =>
          Math.abs(b - (next.minutes || 12)) < Math.abs(a - (next.minutes || 12)) ? b : a,
        )
      : 0
    saveSetup(next)
    setPlan(buildPlan(next, DYNAMIC_MOVES, Math.random, weightOf))
  }
  const shuffle = () =>
    setPlan(
      buildPlan(
        setup,
        DYNAMIC_MOVES,
        Math.random,
        weightOf,
        new Set(plan.items.map((i) => i.exerciseId)),
      ),
    )
  const swap = (index: number) => {
    const move = replaceMove(plan, index, DYNAMIC_MOVES, Math.random)
    if (!move) return
    setPlan({
      ...plan,
      items: plan.items.map((it, i) =>
        i === index ? itemOf(move, setup, weightOf(move.exerciseId)) : it,
      ),
    })
  }
  const setWeight = (index: number, weight: number | null) =>
    setPlan({
      ...plan,
      items: plan.items.map((it, i) => (i === index ? { ...it, weight } : it)),
    })

  const start = () => {
    // From the tap: iOS only lets a page sound after one.
    unlockAudio()
    restTimer.stop()
    runActions.start(plan)
    nav('/dynamic/play')
  }

  return (
    <>
      <PageHeader
        back
        title="Dinámico"
        subtitle={active ? `Como final de «${active.name}»` : 'El reloj manda'}
      />

      {run && (
        <button
          type="button"
          onClick={() => {
            unlockAudio()
            nav('/dynamic/play')
          }}
          className="mb-5 flex min-h-14 w-full items-center justify-between gap-3 border-y border-gold-dark py-2 text-left"
        >
          <span>
            <span className="spec block text-gold">Tienes uno a medias</span>
            <span className="text-[14.5px] font-medium">
              {formatInfo(run.plan.setup.format).name}
            </span>
          </span>
          <span className="spec text-gold">Seguir</span>
        </button>
      )}

      <div
        role="radiogroup"
        aria-label="Formato"
        className="mb-5 divide-y divide-line border-y border-line"
      >
        {FORMATS.map((f) => {
          const on = f.id === setup.format
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => change({ format: f.id })}
              className="flex min-h-[60px] w-full items-center gap-4 py-2 text-left active:bg-panel-2"
            >
              <Rhythm format={f.id} on={on} />
              <span className="min-w-0">
                <span
                  className={clsx(
                    'block font-display text-[19px] font-semibold uppercase leading-tight tracking-[0.05em]',
                    on ? 'text-gold' : 'text-ink',
                  )}
                >
                  {f.name}
                </span>
                <span className="block text-[13px] leading-snug text-muted">{f.what}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="mb-6 flex flex-col gap-4">
        {info.minutes.length > 0 && (
          <Choice label="Minutos">
            {info.minutes.map((m) => (
              <Chip key={m} active={setup.minutes === m} onClick={() => change({ minutes: m })}>
                {m}
              </Chip>
            ))}
          </Choice>
        )}
        <Choice label="Zona">
          {(Object.keys(FOCUS_LABEL) as DynamicFocus[]).map((f) => (
            <Chip key={f} active={setup.focus === f} onClick={() => change({ focus: f })}>
              {FOCUS_LABEL[f]}
            </Chip>
          ))}
        </Choice>
        <div>
          <span className="spec mb-1.5 block">Material</span>
          <Segmented value={setup.gear} onChange={(gear) => change({ gear })} options={GEAR} />
        </div>
        <div>
          <span className="spec mb-1.5 block">Intensidad</span>
          <Segmented
            value={setup.level}
            onChange={(level) => change({ level })}
            options={(Object.keys(LEVEL_LABEL) as DynamicLevel[]).map((l) => ({
              value: l,
              label: LEVEL_LABEL[l],
            }))}
          />
        </div>
      </div>

      <section>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h2 className="spec text-ink-2">{describe(plan)}</h2>
          <button
            type="button"
            onClick={shuffle}
            className="spec tap-link flex items-center gap-1.5 text-gold"
          >
            <Shuffle className="size-4" aria-hidden /> Otros
          </button>
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {plan.items.map((it, i) => {
            const ex = lookup(it.exerciseId)
            const loaded = ex.equipment === 'dumbbell' || ex.equipment === 'kettlebell'
            return (
              <li key={it.exerciseId} className="page-in flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setTechnique(ex)}
                  aria-label={`Técnica: ${ex.name}`}
                  className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left active:opacity-70"
                >
                  <ExerciseThumb exercise={ex} className="w-[64px]" />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium leading-snug">{ex.name}</span>
                    <span className="block text-[13px] text-muted">
                      {it.reps ? `${it.reps} reps` : amountText(plan)}
                    </span>
                  </span>
                </button>
                {loaded && (
                  <WeightField
                    key={`${it.exerciseId}:${it.weight ?? ''}`}
                    value={it.weight}
                    label={`Peso de ${ex.name}`}
                    onChange={(w) => setWeight(i, w)}
                  />
                )}
                <button
                  type="button"
                  onClick={() => swap(i)}
                  aria-label={`Cambiar ${ex.name}`}
                  className="-mr-2 grid size-11 shrink-0 place-items-center text-muted active:text-gold"
                >
                  <RefreshCw className="size-[18px]" />
                </button>
              </li>
            )
          })}
        </ul>
        {earlier && (
          <p className="mt-3 text-[13px] text-muted">
            Tu mejor en este:{' '}
            <span className="font-semibold text-gold">{resultText(earlier.best.result)}</span>
            {` (${formatShortDate(earlier.best.date)})`}
          </p>
        )}
      </section>

      <div className="sticky bottom-[calc(max(env(safe-area-inset-bottom),10px)+52px)] z-20 -mx-4 mt-5 bg-linear-to-t from-canvas from-70% to-transparent px-4 pb-3 pt-7">
        <Button block size="lg" onClick={start}>
          Empezar{spec.format === 'ladder' ? '' : ` · ${minutesOf(plan)} min`}
        </Button>
      </div>

      {technique && <TechniqueSheet exercise={technique} open onClose={() => setTechnique(null)} />}
    </>
  )
}

const minutesOf = (plan: DynamicPlan) => Math.ceil((totalSec(timeline(plan)) - READY_SEC) / 60)

/** «3 rondas de 4 · 40 s y 20 s de aire». */
function describe({ setup, spec, items }: DynamicPlan): string {
  switch (setup.format) {
    case 'circuit':
      return `${spec.rounds} rondas · ${spec.workSec} s y ${spec.restSec} de aire`
    case 'tabata':
      return `${items.length / 2 === 1 ? '1 bloque' : `${items.length / 2} bloques`} · ${spec.workSec} s y ${spec.restSec} de aire`
    case 'emom':
      return `Uno por minuto, ${setup.minutes} minutos`
    case 'amrap':
      return `Rondas en ${setup.minutes} minutos`
    case 'ladder':
      return `De ${spec.rounds} a 1 de cada uno`
  }
}

const amountText = ({ setup, spec }: DynamicPlan) =>
  setup.format === 'ladder'
    ? `${spec.rounds}, ${spec.rounds! - 1}, ${spec.rounds! - 2}… 1`
    : `${spec.workSec} s`

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <span className="spec block">{label}</span>
      <div className="flex flex-wrap gap-x-1.5">{children}</div>
    </div>
  )
}

function WeightField({
  value,
  label,
  onChange,
}: {
  value: number | null
  label: string
  onChange: (w: number | null) => void
}) {
  const [text, setText] = useState(value == null ? '' : formatNumber(value))
  const save = () => {
    const n = Number(text.replace(',', '.'))
    onChange(text.trim() && Number.isFinite(n) && n > 0 && n <= 200 ? n : null)
  }
  return (
    <label className="flex h-11 shrink-0 items-center gap-1 rounded-[6px] border border-line bg-panel-2 px-2 focus-within:border-gold">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        inputMode="decimal"
        placeholder="—"
        aria-label={label}
        className="readout w-9 bg-transparent text-right text-[17px] font-semibold outline-none placeholder:text-muted"
      />
      <span className="text-[12px] text-muted">kg</span>
    </label>
  )
}
