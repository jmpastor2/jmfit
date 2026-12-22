import { Trophy } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CountUp } from '@/components/kpi/CountUp'
import { Delta, Kpi } from '@/components/kpi/Kpi'
import { Meter } from '@/components/kpi/Meter'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { EmptyState, Skeleton } from '@/components/ui/primitives'
import { MUSCLE_LABEL } from '@/content/exercises'
import { useScans, useSets, useWorkouts } from '@/data/hooks'
import type { WorkoutFull } from '@/data/rows'
import { formatNumber, isDynamicWorkout } from '@/domain/training'
import type { Exercise, LoggedSet, PersonalRecord } from '@/domain/types'
import {
  earlierRuns,
  formatInfo,
  keyOfWorkout,
  resultOf,
  resultText,
} from '@/features/dynamic/engine'
import { useExerciseLookup } from '@/features/exercise/lookup'
import {
  PR_LABEL,
  formatInt,
  formatLongDate,
  formatShortDate,
  prValue,
  signed,
} from '@/features/train/history'
import { useNow } from '@/lib/useNow'
import { GainSection } from '@/features/rewards/GainSection'
import { BandSessionCard } from '@/features/state/BandSession'
import { ProgramSwapsSection } from './ProgramSwaps'
import {
  changeOf,
  exerciseProgress,
  type ExerciseProgress,
  previousAlike,
  sessionMuscleSets,
  sessionRecords,
  sessionTotals,
  type SessionTotals,
} from './summary'
import { useSessionName } from '@/features/train/useSessionName'

export function SummaryPage() {
  const { workoutId } = useParams()
  const workoutsQ = useWorkouts()
  const workout = workoutsQ.data?.find((w) => w.id === workoutId) ?? null
  if (workoutsQ.isPending) return <Skeleton className="mt-16 h-80 w-full" />
  if (!workout) {
    return (
      <>
        <PageHeader title="Resumen" back="/" />
        <EmptyState
          title="No encuentro esta sesión"
          description="Puede que se descartara o se borrara."
          action={
            <Link to="/" className="spec tap-link text-gold">
              Volver a hoy
            </Link>
          }
        />
      </>
    )
  }
  return <Summary workout={workout} workouts={workoutsQ.data ?? []} />
}

function Summary({ workout, workouts }: { workout: WorkoutFull; workouts: WorkoutFull[] }) {
  const nav = useNavigate()
  const now = useNow()
  const allSets = useSets().data
  const scans = useScans().data
  const lookup = useExerciseLookup()
  const sessionName = useSessionName()

  const data = useMemo(() => {
    const all = allSets ?? []
    const mine = all.filter((s) => s.workoutId === workout.id)
    const exercisesById: Record<string, Exercise> = {}
    for (const s of mine) exercisesById[s.exerciseId] ??= lookup(s.exerciseId)
    const bodyweight = workout.bodyweight ?? scans?.at(-1)?.peso ?? null
    const prev = previousAlike(workout, workouts, all, lookup)
    const prevSets = prev ? all.filter((s) => s.workoutId === prev.id) : []
    return {
      totals: sessionTotals(mine, { exercisesById, bodyweight }),
      prev,
      prevTotals: prev
        ? sessionTotals(prevSets, {
            exercisesById: Object.fromEntries(
              prevSets.map((s) => [s.exerciseId, lookup(s.exerciseId)]),
            ),
            bodyweight: prev.bodyweight ?? bodyweight,
          })
        : null,
      records: sessionRecords(mine, all),
      progress: exerciseProgress(mine, all),
      muscles: sessionMuscleSets(mine, lookup),
    }
  }, [allSets, scans, workout, workouts, lookup])

  // While the session is being closed the end time may not be in the cache yet.
  const end = workout.endedAt ? new Date(workout.endedAt) : now
  const minutes = Math.max(
    0,
    Math.round((end.getTime() - new Date(workout.startedAt).getTime()) / 60_000),
  )
  const maxMuscle = data.muscles[0]?.sets ?? 0
  const dynamic = workout.plan.some((s) => s.dynamic)
  // All of it to the clock: what counts is its result, not how each set compares.
  const clockOnly = isDynamicWorkout(workout)

  return (
    <>
      <PageHeader
        eyebrow={<span className="text-gold">Sesión terminada</span>}
        title={sessionName(workout)}
        subtitle={formatLongDate(new Date(workout.startedAt))}
      />

      {dynamic && <DynamicSection workout={workout} workouts={workouts} sets={allSets ?? []} />}
      <section className="grid grid-cols-2 gap-x-4 gap-y-5 pb-6">
        <Kpi label="Duración" value={<CountUp value={minutes} />} unit="min" size="lg" />
        <Kpi label="Series" value={<CountUp value={data.totals.sets} />} size="lg" />
        <Kpi label="Repeticiones" value={<CountUp value={data.totals.reps} />} size="lg" />
        {(data.totals.tonnage > 0 || !clockOnly) && (
          <Kpi
            label="Tonelaje"
            value={<CountUp value={Math.round(data.totals.tonnage)} format={formatInt} />}
            unit="kg"
            size="lg"
          />
        )}
      </section>

      <GainSection workoutId={workout.id} live={now.getTime() - end.getTime() < 3_600_000} />

      {data.records.length > 0 && <Records records={data.records} lookup={lookup} />}

      {!clockOnly && (
        <section className="border-t border-line py-5">
          <h2 className="spec mb-3 text-ink-2">Frente a la última vez</h2>
          {data.prev && data.prevTotals ? (
            <>
              <p className="mb-3 text-[13px] text-muted">
                {sessionName(data.prev)} del {formatShortDate(data.prev.startedAt, now)}
              </p>
              <div className="grid grid-cols-3 gap-3">
                <Compare
                  label="Series"
                  cur={data.totals}
                  prev={data.prevTotals}
                  pick={(t) => t.sets}
                  fmt={String}
                />
                <Compare
                  label="Reps"
                  cur={data.totals}
                  prev={data.prevTotals}
                  pick={(t) => t.reps}
                  fmt={String}
                />
                <Compare
                  label="Tonelaje"
                  cur={data.totals}
                  prev={data.prevTotals}
                  pick={(t) => t.tonnage}
                  fmt={formatInt}
                  unit="kg"
                />
              </div>
            </>
          ) : (
            <p className="text-[13.5px] text-muted">
              Primera vez con esta sesión: hoy queda como tu referencia para la próxima.
            </p>
          )}
        </section>
      )}

      {!clockOnly && <ProgressSection rows={data.progress} lookup={lookup} now={now} />}

      <BandSessionCard workout={workout} />

      {!data.records.length && !clockOnly && (
        <section className="border-t border-line py-5">
          <h2 className="spec mb-3 text-ink-2">Récords batidos</h2>
          <p className="text-[13.5px] text-muted">
            Hoy no ha caído ningún récord. Las sesiones sólidas son las que los preparan.
          </p>
        </section>
      )}

      {data.muscles.length > 0 && (
        <section className="border-t border-line py-5">
          <h2 className="spec mb-1 text-ink-2">Series efectivas por músculo</h2>
          <p className="mb-3 text-[12px] text-muted">
            Principal 1 serie, secundario media. Sin calentamientos ni series con RIR 5 o más.
          </p>
          <ul className="flex flex-col gap-3">
            {data.muscles.map((m) => (
              <li key={m.muscle}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[14px]">{MUSCLE_LABEL[m.muscle]}</span>
                  <span className="readout text-[17px] font-semibold">
                    {formatNumber(m.sets, 1)}
                  </span>
                </div>
                <Meter value={m.sets} max={maxMuscle} className="mt-1.5" height={4} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ProgramSwapsSection workout={workout} lookup={lookup} />

      <div className="border-t border-line pt-5">
        <Button block size="lg" onClick={() => nav('/', { replace: true })}>
          Listo
        </Button>
        <Link
          to={`/workout/${workout.id}`}
          className="spec tap-link mx-auto mt-2 flex min-h-11 items-center justify-center text-muted"
        >
          Ver o corregir series
        </Link>
      </div>
    </>
  )
}

/** The part done to the clock: its result, and how it stands against the same one before. */
function DynamicSection({
  workout,
  workouts,
  sets,
}: {
  workout: WorkoutFull
  workouts: readonly WorkoutFull[]
  sets: readonly LoggedSet[]
}) {
  const { result, earlier } = useMemo(() => {
    const key = keyOfWorkout(workout)
    return {
      result: resultOf(
        workout,
        sets.filter((s) => s.workoutId === workout.id),
      ),
      earlier: key ? earlierRuns(key, workouts, sets, workout.startedAt) : null,
    }
  }, [workout, workouts, sets])
  if (!result) return null
  const beaten = earlier && result.score > earlier.best.result.score
  return (
    <section className="pb-6">
      <h2 className="spec text-gold">
        {formatInfo(result.spec.format).name}
        {result.spec.minutes ? ` ${result.spec.minutes} min` : ''}
      </h2>
      <div className="font-display text-[clamp(44px,14vw,64px)] font-bold uppercase leading-[0.92] tracking-[0.01em]">
        {resultText(result)}
      </div>
      <p className="mt-2 text-[14px] text-ink-2">
        {beaten
          ? `Tu mejor marca en este. Antes, ${resultText(earlier.best.result)}.`
          : earlier
            ? `Tu mejor: ${resultText(earlier.best.result)}, del ${formatShortDate(earlier.best.date)}.`
            : 'La primera vez: queda como referencia. Repítelo desde el historial para compararte.'}
      </p>
    </section>
  )
}

/**
 * What was beaten, right under the totals: the best news of the day does not wait below. One
 * row per exercise, however many of its marks fell.
 */
function Records({
  records,
  lookup,
}: {
  records: readonly PersonalRecord[]
  lookup: (id: string) => Exercise
}) {
  const byExercise = new Map<string, PersonalRecord[]>()
  for (const pr of records)
    byExercise.set(pr.exerciseId, [...(byExercise.get(pr.exerciseId) ?? []), pr])
  return (
    <section className="border-t border-gold-dark py-5">
      <h2 className="spec mb-1 text-gold">
        {records.length === 1 ? 'Un récord batido' : `${records.length} récords batidos`}
      </h2>
      <ul className="divide-y divide-line">
        {[...byExercise].map(([id, prs], i) => {
          const delay = { animationDelay: `${350 + i * 130}ms` }
          return (
            <li
              key={id}
              className="set-flash -mx-2 flex gap-3 rounded-[6px] px-2 py-3"
              style={delay}
            >
              <Trophy className="pop mt-0.5 size-4 shrink-0 text-gold" style={delay} aria-hidden />
              <div className="min-w-0 flex-1">
                <span className="block break-words text-[14.5px] font-medium">
                  {lookup(id).name}
                </span>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {prs.map((pr) => (
                    <li key={pr.kind} className="flex items-baseline justify-between gap-3">
                      <span className="text-[12.5px] text-muted">
                        {PR_LABEL[pr.kind]}
                        {pr.previous != null &&
                          ` · antes ${pr.kind === 'reps' ? `${pr.previous} reps` : `${formatNumber(pr.previous)} kg`}`}
                      </span>
                      <span className="readout shrink-0 text-[17px] font-semibold text-gold">
                        {prValue(pr, (n) => formatNumber(n))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Compare({
  label,
  cur,
  prev,
  pick,
  fmt,
  unit,
}: {
  label: string
  cur: SessionTotals
  prev: SessionTotals
  pick: (t: SessionTotals) => number
  fmt: (n: number) => string
  unit?: string
}) {
  const c = changeOf(pick(cur), pick(prev))
  return (
    <Kpi
      size="sm"
      label={label}
      value={fmt(pick(prev))}
      unit={unit}
      caption={
        <>
          Hoy <Delta text={signed(c.diff, fmt)} direction={c.direction} tone={c.tone} />
        </>
      }
    />
  )
}

const setText = (s: { weight: number | null; reps: number }) =>
  s.weight ? `${formatNumber(s.weight)} × ${s.reps}` : `${s.reps} reps`

const TREND = {
  up: { direction: 'up', tone: 'good', text: 'sube' },
  flat: { direction: 'flat', tone: 'neutral', text: 'igual' },
  down: { direction: 'down', tone: 'bad', text: 'baja' },
} as const

/** Exercise by exercise: today's best set against the last time. */
function ProgressSection({
  rows,
  lookup,
  now,
}: {
  rows: ExerciseProgress[]
  lookup: (id: string) => Exercise
  now: Date
}) {
  const compared = rows.filter((r) => r.trend)
  if (!compared.length) return null
  const up = compared.filter((r) => r.trend === 'up').length
  return (
    <section className="border-t border-line py-5">
      <h2 className="spec mb-1 text-ink-2">Ejercicio a ejercicio</h2>
      <p className="mb-3 text-[14px]">
        <span className="readout text-[22px] font-semibold text-gold">{up}</span>
        <span className="text-muted"> de {compared.length} </span>
        {up === 1 ? 'ejercicio ha subido' : 'ejercicios han subido'} frente a la última vez.
      </p>
      <ul className="divide-y divide-line">
        {rows.map((r) => {
          const ex = lookup(r.exerciseId)
          const unit = (v: { weight: number | null; reps: number }) =>
            ex.timed ? `${v.reps} s` : setText(v)
          return (
            <li key={r.exerciseId} className="flex min-h-[52px] items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[14.5px] font-medium">{ex.name}</span>
                <span className="block text-[12.5px] text-muted">
                  {r.before
                    ? `Antes ${unit(r.before)} · ${formatShortDate(r.before.date, now)}`
                    : 'Primera vez'}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end">
                <span className="readout text-[18px] font-semibold">{unit(r.today)}</span>
                {r.trend && (
                  <Delta
                    text={TREND[r.trend].text}
                    direction={TREND[r.trend].direction}
                    tone={TREND[r.trend].tone}
                  />
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-[12px] text-muted">
        Mejor serie de cada ejercicio (peso × reps, sin contar la recámara).
      </p>
    </section>
  )
}
