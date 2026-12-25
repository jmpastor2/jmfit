import { clsx } from 'clsx'
import { Check, Minus, Plus, Repeat } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { discsPerSide, formatNumber, loadModel } from '@/domain/training'
import type { Exercise, SetKind, SetTechnique } from '@/domain/types'
import { buzz, playSound, unlockAudio } from '@/lib/sound'
import { useNow } from '@/lib/useNow'
import type { RowState } from './model'
import { RepGuide } from './RepGuide'
import { fmtClock, restTimer } from './restTimer'
import { saveDraft, savedDraft } from './sessionUi'
import { targetText, upcoming } from './setText'

export interface SetValues {
  weight: number | null
  reps: number | null
  rir: number | null
  /** Marked as a ramp-up set: logged as a warm-up, does not use up a work set. */
  ramp?: boolean
}

/** What the short sets of each technique are called, and how they are done. */
const MINI: Partial<Record<SetTechnique, { name: string; how: string }>> = {
  drop: { name: 'Drop', how: 'Quita peso y sigue, sin descansar.' },
  rest_pause: { name: 'Rest-pause', how: 'Mismo peso: todas las que salgan bien.' },
  myo: { name: 'Myo', how: 'Mismo peso. Cuando no salgan, acaba aquí.' },
}

const parseNum = (s: string): number | null => {
  const n = Number(s.replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(n) ? n : null
}

/** The set to do now: big steppers, RIR, plate math and one gold button. */
export function ActiveSet({
  row,
  label,
  exercise,
  workoutId,
  draftAt,
  technique,
  onLog,
  onEndMinis,
  barKg,
  plates,
}: {
  row: RowState
  label: string
  exercise: Exercise
  workoutId: string
  /** Identifies this set for the values typed into it (kept if the app is left). */
  draftAt: string
  technique: SetTechnique | undefined
  onLog: (v: SetValues) => Promise<void>
  /** No more short sets of the technique: the exercise ends here. */
  onEndMinis: () => void
  barKg: number
  plates: number[]
}) {
  const t = row.target
  const [draft] = useState(() => savedDraft(workoutId, draftAt))
  const [weight, setWeight] = useState(
    draft?.weight ?? (t.weight == null ? '' : formatNumber(t.weight)),
  )
  const [reps, setReps] = useState(draft?.reps ?? String(t.repMin))
  const [rir, setRir] = useState<number | null>(
    draft ? draft.rir : t.kind === 'warmup' ? null : t.rir,
  )
  // Ramp-up set toggle: only offered on work sets of loaded, untimed exercises.
  const [ramp, setRamp] = useState(draft?.ramp ?? false)
  const mini = t.kind === 'drop' ? (MINI[technique ?? 'drop'] ?? MINI.drop!) : null
  const canRamp = t.kind !== 'warmup' && !exercise.timed && !mini
  const [guide, setGuide] = useState(false)
  const { toast } = useToast()

  // What is typed survives leaving the app; logging the set clears it.
  const touched = useRef(Boolean(draft))
  useEffect(() => {
    if (touched.current) saveDraft(workoutId, { at: draftAt, weight, reps, rir, ramp })
  }, [workoutId, draftAt, weight, reps, rir, ramp])
  const edit =
    <V,>(set: (v: V) => void) =>
    (v: V) => {
      touched.current = true
      set(v)
    }

  // This set takes the place of the one just logged, under the same thumb: a double tap on
  // «Serie hecha» logged both. The button listens only once it has been on screen a moment.
  const armed = useRef(false)
  useEffect(() => {
    const timer = window.setTimeout(() => (armed.current = true), 450)
    return () => window.clearTimeout(timer)
  }, [])

  const w = parseNum(weight)
  const r = parseNum(reps)
  // The rest running is for this set: its alert says what is typed here, not what was proposed.
  useEffect(() => {
    restTimer.setNext(
      upcoming(t, label.replace(/[C+]/, ''), exercise.timed, { weight: w, reps: r, rir, ramp }),
      exercise.name,
    )
  }, [t, label, exercise, w, r, rir, ramp])
  const step = exercise.increment || 2.5
  const changeWeight = edit(setWeight)
  const changeReps = edit(setReps)
  const changeRir = edit(setRir)
  const bump = (d: number) =>
    changeWeight(formatNumber(Math.max(0, Math.round(((w ?? 0) + d) * 100) / 100)))
  // What the number counts on this equipment (bar included, discs only, one dumbbell…) and,
  // with discs, what goes on each side.
  const model = loadModel(exercise.equipment, barKg)
  const load = exercise.timed ? null : discsPerSide(w, model, plates)
  const kindLabel: Record<SetKind, string> = {
    warmup: 'Calentamiento',
    work: 'Serie',
    drop: mini?.name ?? 'Drop',
    failure: 'Al fallo',
  }

  return (
    <li data-active-set className="my-2 rounded-[8px] border border-gold/40 bg-signal-soft p-3">
      <div className="mb-3 flex items-baseline justify-between">
        <span className="spec text-gold">
          {kindLabel[t.kind]} {label.replace(/[C+]/, '')}
        </span>
        <span className="text-[12.5px] text-ink-2">
          {mini ? 'Las que salgan' : `Objetivo ${targetText(t, exercise.timed)}`}
        </span>
      </div>
      {mini && <p className="mb-3 text-[14px] leading-snug text-ink">{mini.how}</p>}
      {exercise.timed ? (
        <HoldTimer seconds={reps} onSeconds={changeReps} target={t.repMin} />
      ) : (
        // The load takes more room than the reps: «102,5» has to fit on a small phone.
        <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2">
          <Stepper
            label={exercise.bodyweight ? 'Lastre kg' : model.label}
            value={weight}
            onChange={changeWeight}
            onMinus={() => bump(-step)}
            onPlus={() => bump(step)}
            decimal
          />
          <Stepper
            label="Reps"
            value={reps}
            onChange={changeReps}
            onMinus={() => changeReps(String(Math.max(0, (r ?? 0) - 1)))}
            onPlus={() => changeReps(String((r ?? 0) + 1))}
          />
        </div>
      )}
      {!exercise.timed && t.kind !== 'warmup' && (
        <button
          type="button"
          onClick={() => {
            unlockAudio()
            setGuide(true)
          }}
          className="mt-1 flex min-h-11 w-full items-center gap-2 text-left text-[13.5px] font-medium text-gold"
        >
          <Repeat className="size-4" aria-hidden /> Contar las repeticiones por mí
        </button>
      )}
      {!exercise.timed && !exercise.bodyweight && model.hint && (
        <p className="mt-2 text-[12px] text-muted">{model.hint}</p>
      )}
      {load && (load.perSide.length > 0 || load.remainder > 0) && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-[6px] border border-line bg-panel px-3 py-2">
          <span className="min-w-0">
            <span className="spec block">Cada lado</span>
            <span className="readout block text-[18px] font-semibold text-ink">
              {load.perSide.map((p) => formatNumber(p)).join(' + ') || '—'}
            </span>
          </span>
          <span className="shrink-0 text-right text-[12.5px] text-muted">
            {formatNumber(load.sideKg)} kg por lado
            {load.remainder > 0 && (
              <span className="block text-warn">faltan {formatNumber(load.remainder)} kg</span>
            )}
          </span>
        </div>
      )}
      {canRamp && (
        <button
          type="button"
          role="switch"
          aria-checked={ramp}
          onClick={() => edit(setRamp)(!ramp)}
          className="mt-3 flex min-h-11 w-full items-center justify-between gap-3 text-left"
        >
          <span>
            <span className="spec block">Aproximación</span>
            <span className="block text-[12px] text-muted">
              Serie de subida de peso: no cuenta como serie de trabajo
            </span>
          </span>
          <span
            className={clsx(
              'relative h-7 w-12 shrink-0 rounded-full border transition',
              ramp ? 'border-gold bg-gold' : 'border-line bg-panel-2',
            )}
          >
            <span
              className={clsx(
                'absolute top-0.5 size-[22px] rounded-full transition-[left]',
                ramp ? 'left-[22px] bg-signal-ink' : 'left-0.5 bg-ink-2',
              )}
            />
          </span>
        </button>
      )}
      {t.kind !== 'warmup' && !exercise.timed && !ramp && !mini && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="spec">Reps en recámara</span>
            <span className="text-[12px] text-muted">¿Cuántas más podías hacer?</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[0, 1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => changeRir(rir === n ? null : n)}
                className={clsx(
                  'readout h-11 rounded-[6px] border text-[18px] font-semibold transition',
                  rir === n
                    ? 'border-gold bg-gold text-signal-ink'
                    : 'border-line bg-panel-2 text-ink-2',
                )}
              >
                {n === 4 ? '4+' : n}
              </button>
            ))}
          </div>
        </div>
      )}
      <Button
        block
        size="lg"
        className="mt-3"
        data-log-set
        // A loaded exercise needs its weight; bodyweight (lastre 0) and held sets do not.
        disabled={r == null || (w == null && !exercise.bodyweight && !exercise.timed)}
        leading={<Check className="size-5" strokeWidth={2.6} />}
        onClick={() => {
          if (!armed.current) return
          armed.current = false
          window.setTimeout(() => (armed.current = true), 450)
          // The write is queued, not awaited: the next set shows at once.
          onLog(
            exercise.timed
              ? { weight: null, reps: r, rir: null }
              : { weight: w, reps: r, rir: ramp || mini ? null : rir, ramp },
          ).catch(() => toast('No se pudo registrar la serie', 'error'))
        }}
      >
        Serie hecha
      </Button>
      {mini && (
        <button
          type="button"
          onClick={onEndMinis}
          className="mt-1 flex min-h-11 w-full items-center justify-center text-[13.5px] font-medium text-ink-2"
        >
          No salen más: acabar el ejercicio
        </button>
      )}
      {guide && (
        <RepGuide
          exercise={exercise}
          target={{ min: t.repMin, max: t.repMax }}
          onClose={() => setGuide(false)}
          onDone={(n) => {
            setGuide(false)
            if (n > 0) changeReps(String(n))
          }}
        />
      )}
    </li>
  )
}

function Stepper({
  label,
  value,
  onChange,
  onMinus,
  onPlus,
  decimal,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  onMinus: () => void
  onPlus: () => void
  decimal?: boolean
}) {
  return (
    <div>
      <span className="spec mb-1 block">{label}</span>
      <div className="flex h-14 items-stretch overflow-hidden rounded-[6px] border border-line bg-panel">
        <button
          type="button"
          onClick={onMinus}
          aria-label={`Menos ${label}`}
          className="grid w-8 shrink-0 place-items-center text-ink-2 active:bg-panel-3 min-[360px]:w-10 min-[400px]:w-11"
        >
          <Minus className="size-4" />
        </button>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode={decimal ? 'decimal' : 'numeric'}
          aria-label={label}
          data-big
          className={clsx(
            'readout min-w-0 flex-1 bg-transparent text-center font-semibold outline-none',
            value.length > 4 ? 'text-[24px]' : 'text-[28px]',
          )}
        />
        <button
          type="button"
          onClick={onPlus}
          aria-label={`Más ${label}`}
          className="grid w-8 shrink-0 place-items-center text-ink-2 active:bg-panel-3 min-[360px]:w-10 min-[400px]:w-11"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  )
}

/**
 * Held sets (planks): a stopwatch that fills the seconds when stopped, plus a stepper to fix
 * them by hand. The target is marked; passing it vibrates once.
 */
function HoldTimer({
  seconds,
  onSeconds,
  target,
}: {
  seconds: string
  onSeconds: (v: string) => void
  target: number
}) {
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const now = useNow(startedAt ? 250 : 60_000)
  const elapsed = startedAt ? Math.max(0, Math.floor((now.getTime() - startedAt) / 1000)) : null
  const [buzzed, setBuzzed] = useState(false)
  if (elapsed !== null && elapsed >= target && !buzzed) {
    setBuzzed(true)
    buzz([120, 60, 120])
  }
  // Heard with the face to the floor, which is where a plank is done.
  useEffect(() => {
    if (!startedAt) return
    const cancel = playSound('go', target - (Date.now() - startedAt) / 1000)
    return cancel
  }, [startedAt, target])
  const n = parseNum(seconds) ?? 0
  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex items-center justify-between overflow-hidden rounded-[6px] border border-line bg-panel px-4 py-3">
        {elapsed !== null && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-full origin-left bg-signal-soft transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${Math.min(1, (elapsed + 1) / Math.max(1, target))})` }}
          />
        )}
        <span
          className={clsx(
            'readout relative text-[44px] font-semibold leading-none',
            elapsed !== null && elapsed >= target ? 'text-gold' : 'text-ink',
          )}
        >
          {fmtClock(elapsed ?? n)}
        </span>
        <Button
          className="relative"
          variant={startedAt ? 'primary' : 'secondary'}
          onClick={() => {
            if (startedAt) {
              onSeconds(String(elapsed ?? 0))
              setStartedAt(null)
            } else {
              unlockAudio()
              setBuzzed(false)
              setStartedAt(Date.now())
            }
          }}
        >
          {startedAt ? 'Parar' : 'Cronómetro'}
        </Button>
      </div>
      <Stepper
        label="Segundos"
        value={seconds}
        onChange={onSeconds}
        onMinus={() => onSeconds(String(Math.max(0, n - 5)))}
        onPlus={() => onSeconds(String(n + 5))}
      />
    </div>
  )
}
