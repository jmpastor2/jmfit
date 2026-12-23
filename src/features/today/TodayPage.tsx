import { clsx } from 'clsx'
import { ChevronRight, Play, Trophy } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Delta, Kpi } from '@/components/kpi/Kpi'
import { Meter } from '@/components/kpi/Meter'
import { Ticks } from '@/components/kpi/Ticks'
import { BrandRow } from '@/components/brand/Brand'
import { Button } from '@/components/ui/Button'
import { Badge, Chip, Skeleton } from '@/components/ui/primitives'
import {
  useActiveProgram,
  useActiveWorkout,
  useGoals,
  useHealthConnection,
  queued,
  useMe,
  useScans,
  useSets,
  useUpdateProfile,
  useWorkouts,
} from '@/data/hooks'
import type { Program, WorkoutFull } from '@/data/rows'
import { formatNumber, goalProgress, isDynamicWorkout, startOfLocalWeek } from '@/domain/training'
import type { Exercise, ProgramDay, ReadinessLevel, Scan } from '@/domain/types'
import { resultOf, resultText } from '@/features/dynamic/engine'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { mesoWeek, useStartWorkout } from '@/features/session/useStartWorkout'
import { DayPickerSheet } from '@/features/train/DayPickerSheet'
import { activityLoads, activityName } from '@/features/train/activities'
import { expressOptions, fitToMinutes } from '@/features/train/express'
import { useSessionMinutes } from '@/features/train/useSessionMinutes'
import { useOtherActivities } from '@/features/train/useActivities'
import {
  STALE_DAYS,
  muscleFreshness,
  tailoredSession,
  weekStreak,
} from '@/features/train/freshness'
import { FREE_WORKOUT, type Routine } from '@/features/train/routines'
import { useOwnRoutines } from '@/features/train/useOwnRoutines'
import { useSessionName } from '@/features/train/useSessionName'
import { cadence, fitsCadence, nextProgramDay, realDaysPerWeek } from '@/features/train/rotation'
import { PROGRAM_TEMPLATES } from '@/content/programs'
import { recommendTemplate } from '@/features/programs/recommendTemplate'
import {
  PR_LABEL,
  estimateMinutes,
  formatInt,
  formatLongDate,
  formatShortDate,
  lastLoads,
  prValue,
  prescription,
  signed,
  workoutMinutes,
} from '@/features/train/history'
import { useNow } from '@/lib/useNow'
import { dailyWeights, weightEntries, weightSourceLabel } from '@/features/body/weight'
import { CheckinSheet } from './CheckinSheet'
import { FoodBlock } from './FoodBlock'
import { LevelBadge } from '@/features/rewards/LevelBadge'
import { challengeProgress, challengeText } from '@/features/rewards/text'
import { useRewards } from '@/features/rewards/useRewards'
import { StateStrip } from '@/features/state/StateStrip'
import { useDayStates } from '@/features/state/useDayStates'
import {
  SCAN_STALE_DAYS,
  agoLabel,
  finishedToday,
  goalCurrent,
  goalTitle,
  goalUnit,
  greeting,
  recentRecords,
  scanStatus,
  weekSummary,
} from './today'
import { useReadiness } from './useReadiness'
import { WeekWarnings } from './WeekWarnings'

export function TodayPage() {
  const me = useMe()
  const now = useNow()
  const { program } = useActiveProgram()
  const workouts = useWorkouts().data
  const meso = program ? mesoWeek(program, now, workouts) : null
  const name = me.displayName.trim()
  const latestWeight = useLatestWeight()
  const { own } = useOwnRoutines()
  // With the band connected, recovery, strain and sleep replace the plain readiness block.
  const states = useDayStates(28)

  return (
    <>
      {/* Only the name of the app and the level stay on scrolling: the greeting is read once. */}
      <div className="safe-top sticky top-0 z-30 -mx-4 flex items-center justify-between bg-canvas/80 px-4 pb-1.5 backdrop-blur-xl">
        <BrandRow />
        <LevelBadge now={now} />
      </div>
      <header className="pb-5 pt-4">
        <div className="spec mb-0.5">{formatLongDate(now)}</div>
        <h1 className="text-balance break-words font-display text-[38px] font-semibold uppercase leading-[1.02] tracking-[0.04em]">
          {name ? `${greeting(now)}, ${name}` : greeting(now)}
        </h1>
        {program && meso && !own && (
          <p className="mt-0.5 text-[13px] text-muted">
            {`${program.name} · ${meso.deload ? 'Semana de descarga' : meso.postponed ? 'Sin descarga: vienes de pocas sesiones' : `Semana ${meso.week} de ${program.mesoWeeks}`}`}
          </p>
        )}
      </header>
      {/* How the body is comes first: it decides how hard today's workout should be. */}
      {states && <StateStrip states={states} />}
      <TodayWorkout program={program} now={now} />
      <BandAlert />
      {!states && <ReadinessBlock />}
      <FoodBlock now={now} bodyweight={latestWeight?.value ?? null} />
      <ChallengesBlock now={now} />
      <WeekBlock now={now} weeklyTarget={me.weeklyTarget} program={program} own={own} />
      <MusclesBlock now={now} />
      <RecordsBlock now={now} />
      <BodyBlock now={now} />
      <GoalsBlock now={now} />
    </>
  )
}

/* ───────────── Shared bits ───────────── */

function Block({
  title,
  link,
  children,
}: {
  title: string
  link?: { to: string; label: string }
  children: ReactNode
}) {
  return (
    <section className="border-t border-line py-5">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <h2 className="spec text-ink-2">{title}</h2>
        {link && (
          <Link
            to={link.to}
            className="spec tap-link flex min-w-11 items-center justify-end gap-0.5 text-gold"
          >
            {link.label}
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

/** Last known bodyweight, from a finished session or a scan, whichever is more recent. */
function useLatestWeight() {
  const workouts = useWorkouts().data
  const scans = useScans().data
  return useMemo(
    () => dailyWeights(weightEntries(workouts ?? [], scans ?? [])).at(-1) ?? null,
    [workouts, scans],
  )
}

/** Exercise id → exercise for tonnage of bodyweight exercises. */
function useTonnageOptions() {
  const lookup = useExerciseLookup()
  const sets = useSets().data
  const bodyweight = useLatestWeight()?.value ?? null
  return useMemo(() => {
    const exercisesById: Record<string, Exercise> = {}
    for (const s of sets ?? [])
      if (!exercisesById[s.exerciseId]) exercisesById[s.exerciseId] = lookup(s.exerciseId)
    return { exercisesById, bodyweight }
  }, [lookup, sets, bodyweight])
}

/* ───────────── Entreno de hoy ───────────── */

function TodayWorkout({ program, now }: { program: Program | null; now: Date }) {
  const nav = useNavigate()
  const active = useActiveWorkout()
  const workoutsQ = useWorkouts()
  const sets = useSets().data
  const start = useStartWorkout()
  const minutesOf = useSessionMinutes()
  const lookup = useExerciseLookup()
  const { routines, own } = useOwnRoutines()
  const [picking, setPicking] = useState(false)
  // «Tengo 30 minutos»: the day cut down to that time (null = the whole day).
  // A low recovery opens the day in its short version: still training, with less to recover from.
  const readiness = useReadiness()
  const [minutes, setMinutes] = useState<number | null>(() =>
    readiness.level === 'easy' ? 30 : null,
  )
  const workouts = workoutsQ.data

  const next = useMemo(() => nextProgramDay(program, workouts ?? [], now), [program, workouts, now])
  const done = useMemo(() => (workouts ? finishedToday(workouts, now) : null), [workouts, now])
  const loads = useMemo(() => lastLoads(sets ?? []), [sets])

  if (workoutsQ.isPending) {
    return (
      <div className="mb-5 flex flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const startDay = (day: ProgramDay) => void start({ ...(program ? { program } : {}), day })
  const startRoutine = (r: Pick<Routine, 'name' | 'slots'>) =>
    void start({ name: r.name, plan: r.slots })
  const free = () => void start({ name: FREE_WORKOUT })
  const picker = (
    <DayPickerSheet
      open={picking}
      onClose={() => setPicking(false)}
      program={program}
      routines={routines}
      onPick={startDay}
      onPickRoutine={startRoutine}
    />
  )
  const choices = (
    <div className="mt-4 grid grid-cols-2 gap-2">
      <Button variant="secondary" onClick={() => setPicking(true)}>
        Otro día
      </Button>
      <Button variant="secondary" onClick={free}>
        Entreno libre
      </Button>
      <Button variant="ghost" className="col-span-2" onClick={() => nav('/dynamic')}>
        Uno dinámico, contra el reloj
      </Button>
    </div>
  )

  if (active) {
    return (
      <Hero label="En curso" tone="gold">
        <HeroTitle>{active.name}</HeroTitle>
        <p className="mt-1 text-[13px] text-muted">
          Empezaste a las{' '}
          {new Date(active.startedAt).toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
        <Button
          block
          size="lg"
          className="mt-4"
          leading={<Play className="size-5" />}
          onClick={() => nav('/session')}
        >
          Continuar
        </Button>
      </Hero>
    )
  }

  // Trains without a program, or without following it: their own rotation says what is next.
  const routine = own ? routines[0]! : null
  const day = routine ?? next.day

  if (!program && !day) {
    return (
      <Hero label="Entreno de hoy">
        <HeroTitle>Sin programa activo</HeroTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          Elige un programa y cada día sabrás qué toca, con qué peso y cuánto descansar.
        </p>
        <Button block size="lg" className="mt-4" onClick={() => nav('/programs')}>
          Elegir programa
        </Button>
        <Button variant="ghost" block className="mt-2" onClick={free}>
          Entreno libre
        </Button>
      </Hero>
    )
  }

  // What was planned is done, so the day is closed; a free session leaves the program's day up.
  if (done && (own || done.programId === program?.id || !day)) {
    return (
      <Hero label="Hecho hoy">
        <DoneToday workout={done} />
        {choices}
        {picker}
      </Hero>
    )
  }

  if (!day) {
    return (
      <Hero label="Entreno de hoy">
        <HeroTitle>Hoy toca descanso</HeroTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          El músculo crece mientras descansas. Camina, come bien y duerme.
        </p>
        {choices}
        {picker}
      </Hero>
    )
  }

  const deload = !routine && program ? mesoWeek(program, now, workouts).deload : false
  const express = expressOptions(day.slots, lookup)
  const slots = minutes ? fitToMinutes(day.slots, minutes, lookup) : day.slots
  const totalSets = slots.reduce((t, s) => t + s.sets, 0)
  return (
    <Hero
      label="Entreno de hoy"
      tone="gold"
      aside={deload ? <Badge tone="brand">Descarga</Badge> : undefined}
    >
      <HeroTitle>{day.name}</HeroTitle>
      {day.focus && <p className="mt-0.5 text-[13.5px] text-ink-2">{day.focus}</p>}
      {routine ? (
        <p className="mt-1 text-[12.5px] text-muted">
          Lo que más tiempo lleva esperando en tu rotación: lo hiciste el{' '}
          {formatShortDate(routine.last.startedAt, now)}.
        </p>
      ) : (
        next.mode === 'rotation' &&
        next.last && (
          <p className="mt-1 text-[12.5px] text-muted">
            Siguiente en el orden del programa: el último fue {next.last.day.name} (
            {formatShortDate(next.last.workout.startedAt, now)}).
          </p>
        )
      )}
      {slots.length ? (
        <ul className="mt-3 divide-y divide-line">
          {slots.map((s) => (
            <li key={s.id} className="flex min-h-10 items-center justify-between gap-3 py-1.5">
              <span className="min-w-0 break-words text-[14px]">{lookup(s.exerciseId).name}</span>
              <span className="flex shrink-0 items-baseline gap-2">
                {loads.has(s.exerciseId) && (
                  <span className="text-[12.5px] text-muted">
                    {formatNumber(loads.get(s.exerciseId)!)}&nbsp;kg
                  </span>
                )}
                <span className="readout min-w-[58px] text-right text-[16px] font-semibold text-ink-2">
                  {prescription(s)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[13.5px] text-muted">
          Este día no tiene ejercicios: añádelos en el programa.
        </p>
      )}
      <p className="mt-3 text-[12.5px] text-muted">
        ≈&nbsp;{minutes ? estimateMinutes(slots) : minutesOf(slots)}&nbsp;min · {totalSets} series
        {loads.size > 0 ? ' · kg de la última vez' : ''}
        {minutes ? ` · versión corta de ${day.slots.length} ejercicios` : ''}
        {deload ? ' · semana de descarga: menos series y más margen' : ''}
      </p>
      {readiness.level === 'easy' && minutes != null && (
        <p className="mt-2 border-l-2 border-warn pl-3 text-[13px] leading-snug">
          Recuperación baja: te propongo la versión corta. Si te encuentras bien, elige «Completa».
        </p>
      )}
      {express.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5" role="group" aria-label="Tiempo disponible">
          <Chip active={minutes === null} onClick={() => setMinutes(null)}>
            Completa
          </Chip>
          {express.map((m) => (
            <Chip key={m} active={minutes === m} onClick={() => setMinutes(m)}>
              {m} min
            </Chip>
          ))}
        </div>
      )}
      <Button
        block
        size="lg"
        className="mt-4"
        leading={<Play className="size-5" />}
        disabled={!slots.length}
        onClick={() =>
          routine ? startRoutine({ name: routine.name, slots }) : startDay({ ...day, slots })
        }
      >
        Empezar entreno
      </Button>
      <div className="mt-2 flex justify-center gap-x-8">
        {(program?.days.length ?? 0) + routines.length > 1 && (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="spec tap-link min-h-11 text-muted"
          >
            Hacer otro día
          </button>
        )}
        <Link to="/dynamic" className="spec tap-link flex min-h-11 items-center text-muted">
          Uno dinámico
        </Link>
      </div>
      {picker}
    </Hero>
  )
}

function DoneToday({ workout }: { workout: WorkoutFull }) {
  const sets = useSets().data
  const mine = useMemo(
    () => (sets ?? []).filter((s) => s.workoutId === workout.id && s.kind !== 'warmup'),
    [sets, workout.id],
  )
  const work = mine.length
  const result = isDynamicWorkout(workout) ? resultOf(workout, mine) : null
  const min = workoutMinutes(workout)
  const sessionName = useSessionName()
  return (
    <Link to={`/workout/${workout.id}`} className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <HeroTitle>{sessionName(workout)}</HeroTitle>
        <span className="mt-1 block text-[13px] text-muted">
          {min != null ? `${min} min · ` : ''}
          {result ? resultText(result) : `${work} series`} · buen trabajo, ahora a recuperar
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </Link>
  )
}

function Hero({
  label,
  tone,
  aside,
  children,
}: {
  label: string
  tone?: 'gold'
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={clsx('card fade-up mb-5 p-4', tone === 'gold' && 'border-gold-dark')}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={clsx('spec', tone === 'gold' && 'text-gold')}>{label}</span>
        {aside}
      </div>
      {children}
    </section>
  )
}

function HeroTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="break-words font-display text-[28px] font-semibold uppercase leading-[1.05] tracking-[0.04em]">
      {children}
    </h2>
  )
}

/* ───────────── Pulsera ───────────── */

/**
 * The band stopped syncing (Google's permission ran out or was withdrawn): say so where it is
 * seen every day, not only in Ajustes.
 */
function BandAlert() {
  const conn = useHealthConnection().data
  if (!conn || conn.status === 'connected') return null
  return (
    <Link
      to="/settings/health"
      className="mb-4 flex min-h-11 items-center justify-between gap-3 border-l-2 border-warn pl-3 text-[13.5px]"
    >
      <span>
        {conn.status === 'reauth_required'
          ? 'La pulsera dejó de sincronizar: Google pide volver a conectarla.'
          : 'La pulsera no pudo sincronizar.'}
      </span>
      <span className="spec flex shrink-0 items-center text-gold">
        Reconectar <ChevronRight className="size-3.5" aria-hidden />
      </span>
    </Link>
  )
}

/* ───────────── Preparación ───────────── */

const LEVEL_TEXT: Record<ReadinessLevel, string> = {
  push: 'Listo para apretar',
  normal: 'Día normal',
  easy: 'Día suave',
  unknown: 'Sin datos',
}

function ReadinessBlock() {
  const r = useReadiness()
  const [open, setOpen] = useState(false)
  // Nothing to show yet: one line and the button, not an empty dial.
  if (r.level === 'unknown') {
    return (
      <section className="flex items-center justify-between gap-3 border-t border-line py-4">
        <span className="min-w-0">
          <span className="spec block text-ink-2">¿Cómo llegas hoy?</span>
          <span className="block text-[13px] text-muted">
            Energía y sueño: el plan decide si sube o mantiene pesos.
          </span>
        </span>
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Check-in
        </Button>
        <CheckinSheet open={open} onClose={() => setOpen(false)} />
      </section>
    )
  }
  const color = r.level === 'easy' ? 'var(--warn)' : 'var(--gold)'
  return (
    <Block title="Preparación">
      <Kpi
        label={LEVEL_TEXT[r.level]}
        value={r.score ?? '—'}
        unit={r.score != null ? '/ 100' : undefined}
        tone={r.level === 'easy' ? 'warn' : r.level === 'push' ? 'signal' : 'default'}
        caption={
          r.level === 'easy'
            ? 'Hoy el plan no sube pesos y deja una repetición más en recámara.'
            : r.level === 'push'
              ? 'Buen día para intentar subir.'
              : 'Sigue el plan tal cual.'
        }
      >
        {r.score != null && (
          <Meter value={r.score} max={100} color={color} label={`Preparación ${r.score} de 100`} />
        )}
      </Kpi>
      {r.factors.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
          {r.factors.map((f) => (
            <li key={f}>· {f}</li>
          ))}
        </ul>
      )}
      <Button variant="secondary" size="sm" className="mt-4" onClick={() => setOpen(true)}>
        {r.hasCheckin ? 'Editar check-in' : 'Check-in de hoy'}
      </Button>
      <CheckinSheet open={open} onClose={() => setOpen(false)} />
    </Block>
  )
}

/* ───────────── Esta semana ───────────── */

const WEEK_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/** The challenges still open this week, in a line each; gone once the three are done. */
function ChallengesBlock({ now }: { now: Date }) {
  const challenges = useRewards(now)?.challenges
  const open = challenges?.filter((c) => !c.done)
  if (!challenges || !open?.length) return null
  return (
    <Block title="Retos de la semana" link={{ to: '/rewards', label: 'Logros' }}>
      <ul className="flex flex-col gap-3.5">
        {open.map((c) => (
          <li key={`${c.kind}${c.muscle ?? ''}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[14.5px]">{challengeText(c)}</span>
              <span className="shrink-0 text-[13px] text-muted">{challengeProgress(c)}</span>
            </div>
            <Meter value={c.value} max={c.target} height={4} className="mt-2" />
          </li>
        ))}
      </ul>
    </Block>
  )
}

function WeekBlock({
  now,
  weeklyTarget,
  program,
  own,
}: {
  now: Date
  weeklyTarget: number
  program: Program | null
  /** Trains their own split: the days of the program are not the measure. */
  own: boolean
}) {
  const workouts = useWorkouts().data
  const sets = useSets().data
  const opts = useTonnageOptions()
  const w = useMemo(
    () => weekSummary(workouts ?? [], sets ?? [], now, opts),
    [workouts, sets, now, opts],
  )
  // Three weeks of history say how often the person really trains, and whether the plan fits.
  const pace = useMemo(
    () => (program && workouts ? cadence(program, workouts, now) : null),
    [program, workouts, now],
  )
  const me = useMe()
  const better = useMemo(
    () =>
      pace && !fitsCadence(pace)
        ? (recommendTemplate(PROGRAM_TEMPLATES, {
            trainingGoal: me.trainingGoal,
            experience: me.experience,
            weeklyTarget: realDaysPerWeek(pace.perWeek),
          })?.template ?? null)
        : null,
    [pace, me.trainingGoal, me.experience],
  )
  const acts = useOtherActivities()
  // This week's sports from the band: they fill the day in the ticks and keep the streak.
  const weekActs = useMemo(() => {
    const from = startOfLocalWeek(now).getTime()
    return acts.filter((a) => Date.parse(a.startedAt) >= from)
  }, [acts, now])
  const actDays = new Set(weekActs.map((a) => (new Date(a.startedAt).getDay() + 6) % 7))
  const streak = useMemo(
    () =>
      weekStreak(
        [
          ...(workouts ?? []),
          ...acts.map((a) => ({ startedAt: a.startedAt, endedAt: a.startedAt })),
        ],
        now,
      ),
    [workouts, acts, now],
  )
  const updateProfile = useUpdateProfile()
  // A target far above the real pace reads «1 de 5» every week: offer the one that fits.
  const realTarget = pace ? realDaysPerWeek(pace.perWeek) : null
  const missing = weeklyTarget - w.sessions
  // Days left in the week, today included unless already trained.
  const daysLeft = 7 - w.todayIndex - (w.days[w.todayIndex] ? 1 : 0)
  const setsDiff = w.sets - w.prevSets
  const tonDiff = w.tonnage - w.prevTonnage
  return (
    <Block title="Esta semana" link={{ to: '/evolution', label: 'Evolución' }}>
      <Kpi
        label="Sesiones"
        value={w.sessions}
        unit={`de ${weeklyTarget}`}
        tone={w.sessions >= weeklyTarget ? 'signal' : 'default'}
        caption={
          missing <= 0
            ? 'Objetivo semanal cumplido.'
            : `Te ${missing === 1 ? 'falta 1 sesión' : `faltan ${missing} sesiones`} para tu objetivo${
                missing > daysLeft && daysLeft > 0
                  ? `; ${daysLeft === 1 ? 'queda 1 día' : `quedan ${daysLeft} días`}.`
                  : '.'
              }`
        }
      >
        <Ticks
          cells={w.days.map((d, i) => (d ? 'full' : actDays.has(i) ? 'partial' : 'none'))}
          todayIndex={w.todayIndex}
          label={`${w.sessions} sesiones esta semana`}
        />
        <div className="mt-1 flex gap-[3px]" aria-hidden>
          {WEEK_LETTERS.map((l, i) => (
            <span
              key={l}
              className={clsx(
                'flex-1 text-center text-[11px]',
                i === w.todayIndex ? 'text-ink' : 'text-muted',
              )}
            >
              {l}
            </span>
          ))}
        </div>
        {weekActs.length > 0 && (
          <p className="mt-2 text-[12.5px] text-ink-2">
            Además:{' '}
            {weekActs
              .map(
                (a) =>
                  `${activityName(a)}${a.durationS ? ` ${Math.round(a.durationS / 60)} min` : ''}`,
              )
              .join(' · ')}
          </p>
        )}
        {streak >= 2 && (
          <p className="mt-2 text-[12.5px] text-ink-2">
            <span className="readout text-[15px] font-semibold text-gold">{streak}</span> semanas
            seguidas entrenando.
          </p>
        )}
      </Kpi>
      {!own && program && pace && better && better.id !== program.templateId && (
        <div className="mt-4 border-l-2 border-warn pl-3 text-[13.5px] leading-snug">
          <p>
            Entrenas {formatNumber(pace.perWeek, 1)} veces por semana y tu programa es de{' '}
            {program.days.length} días: cada sesión vuelve cada {pace.cycleDays} días. Un músculo
            crece con estímulo unas 2 veces por semana.
          </p>
          <Link
            to={`/programs?template=${better.id}`}
            className="mt-1 flex min-h-11 items-center gap-1 font-medium text-gold"
          >
            Te encaja «{better.name}»
            <ChevronRight className="size-4 shrink-0" aria-hidden />
          </Link>
        </div>
      )}
      {realTarget != null && realTarget < weeklyTarget - 1 && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => queued(updateProfile.mutateAsync({ weeklyTarget: realTarget }))}
        >
          Poner mi objetivo en {realTarget} sesiones
        </Button>
      )}
      <div className="mt-5 grid grid-cols-2 gap-4">
        <Kpi
          size="sm"
          label="Series efectivas"
          value={w.sets}
          aside={
            w.sets || w.prevSets ? (
              <Delta
                text={signed(setsDiff, String)}
                direction={setsDiff > 0 ? 'up' : setsDiff < 0 ? 'down' : 'flat'}
                tone="neutral"
              />
            ) : undefined
          }
        />
        <Kpi
          size="sm"
          label="Tonelaje"
          value={formatInt(w.tonnage)}
          unit="kg"
          aside={
            w.tonnage || w.prevTonnage ? (
              <Delta
                text={signed(Math.round(tonDiff), formatInt)}
                direction={tonDiff > 0 ? 'up' : tonDiff < 0 ? 'down' : 'flat'}
                tone="neutral"
              />
            ) : undefined
          }
        />
      </div>
      <p className="mt-2 text-[12px] text-muted">
        Cambio frente a la semana pasada a estas alturas.
      </p>
      <WeekWarnings now={now} program={program} />
    </Block>
  )
}

/* ───────────── Músculos ───────────── */

/**
 * How long ago each muscle group was trained, and a session for the ones waiting longest made
 * of the exercises the person uses most.
 */
function MusclesBlock({ now }: { now: Date }) {
  const sets = useSets().data
  const active = useActiveWorkout()
  const lookup = useExerciseLookup()
  const start = useStartWorkout()
  // Football and other sports the band recorded tire muscles too: no legs the day after a match.
  const acts = useOtherActivities()
  const loads = useMemo(() => activityLoads(acts), [acts])
  const fresh = useMemo(
    () => muscleFreshness(sets ?? [], lookup, now, loads),
    [sets, lookup, now, loads],
  )
  const tailored = useMemo(
    () => tailoredSession(sets ?? [], lookup, now, 5, loads),
    [sets, lookup, now, loads],
  )
  if (!fresh.some((f) => f.days != null)) return null
  return (
    <Block title="Hace cuánto entrenas cada músculo">
      <ul className="grid grid-cols-2 gap-x-6">
        {fresh.map(({ group, days, via }) => (
          <li
            key={group.id}
            className="flex min-h-10 items-baseline justify-between gap-2 border-b border-line py-2"
          >
            <span className="min-w-0 text-[14px]">
              {group.label}
              {via && <span className="block text-[11.5px] leading-tight text-muted">{via}</span>}
            </span>
            <span
              className={clsx(
                'readout shrink-0 text-[17px] font-semibold',
                days == null ? 'text-muted' : days >= STALE_DAYS ? 'text-warn' : 'text-ink',
              )}
            >
              {days == null ? '—' : days === 0 ? 'hoy' : days}
              {days ? <span className="ml-1 font-sans text-[12px] text-muted">d</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-muted">
        Días desde la última serie efectiva como músculo principal, o desde un deporte que lo cansa
        (fútbol, natación…). En naranja, {STALE_DAYS} o más.
      </p>
      {!active && tailored.slots.length >= 3 && (
        <Button
          variant="secondary"
          block
          className="mt-4 h-auto min-h-12 py-2 normal-case tracking-normal"
          onClick={() => void start({ name: 'A medida', plan: tailored.slots })}
        >
          <span className="flex flex-col items-center whitespace-normal">
            <span className="font-display text-[15px] font-semibold uppercase tracking-[0.12em]">
              Sesión a medida
            </span>
            <span className="text-balance font-sans text-[12.5px] font-normal normal-case tracking-normal text-muted">
              {tailored.groups.map((g) => g.label).join(' · ')} con tus ejercicios habituales
            </span>
          </span>
        </Button>
      )}
    </Block>
  )
}

/* ───────────── Récords recientes ───────────── */

function RecordsBlock({ now }: { now: Date }) {
  const sets = useSets().data
  const lookup = useExerciseLookup()
  const prs = useMemo(() => recentRecords(sets ?? [], now, 14), [sets, now])
  return (
    <Block title="Récords · 14 días">
      {prs.length ? (
        <ul className="divide-y divide-line">
          {prs.slice(0, 6).map((pr) => (
            <li key={`${pr.exerciseId}-${pr.kind}`}>
              <Link
                to={`/exercise/${pr.exerciseId}`}
                className="flex min-h-[52px] items-center gap-3 py-2"
              >
                <Trophy className="size-4 shrink-0 text-gold" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[14.5px] font-medium">
                    {lookup(pr.exerciseId).name}
                  </span>
                  <span className="block text-[12.5px] text-muted">
                    {PR_LABEL[pr.kind]} · {formatShortDate(pr.date, now)}
                  </span>
                </span>
                <span className="readout shrink-0 text-[18px] font-semibold text-gold">
                  {prValue(pr, (n) => formatNumber(n))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13.5px] text-muted">
          Sin récords en las dos últimas semanas. Completa el rango de repeticiones y el plan te
          subirá el peso.
        </p>
      )}
    </Block>
  )
}

/* ───────────── Cuerpo ───────────── */

function BodyBlock({ now }: { now: Date }) {
  const scans = useScans()
  const st = useMemo(() => scanStatus(scans.data ?? [], now), [scans.data, now])
  const latest = useLatestWeight()
  // A weight typed after a session that is newer than the last scan replaces the scan's.
  const newer =
    latest && latest.source === 'workout' && (!st || latest.date > st.last.date) ? latest : null
  if (scans.isPending) return null
  return (
    <Block title="Cuerpo" link={{ to: '/body', label: 'Ver' }}>
      {st ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            {newer ? (
              <Kpi
                size="sm"
                label="Peso"
                value={formatNumber(newer.value, 1)}
                unit="kg"
                caption={weightSourceLabel(newer, now)}
              />
            ) : (
              <ScanKpi
                label="Peso"
                unit="kg"
                scan={st.last}
                prev={st.previous}
                pick={(s) => s.peso}
                good="none"
              />
            )}
            <ScanKpi
              label="Grasa"
              unit="%"
              scan={st.last}
              prev={st.previous}
              pick={(s) => s.grasa}
              good="down"
            />
            <ScanKpi
              label="Músculo"
              unit="kg"
              scan={st.last}
              prev={st.previous}
              pick={(s) => s.musculo}
              good="up"
            />
          </div>
          <p className="mt-2 text-[12px] text-muted">
            Boditrax {agoLabel(st.daysAgo)}
            {st.previous ? ` · cambio frente al ${formatShortDate(st.previous.date, now)}` : ''}
          </p>
          {st.daysAgo > SCAN_STALE_DAYS && (
            <p className="mt-3 border-l-2 border-warn pl-3 text-[13.5px] text-warn">
              Toca escáner: el último fue hace {st.daysAgo} días.
            </p>
          )}
        </>
      ) : newer ? (
        <>
          <Kpi
            size="sm"
            label="Peso"
            value={formatNumber(newer.value, 1)}
            unit="kg"
            caption={weightSourceLabel(newer, now)}
          />
          <p className="mt-3 text-[13.5px] text-muted">
            Sin escáneres todavía. Añade tu último Boditrax en Cuerpo para seguir grasa y músculo.
          </p>
        </>
      ) : (
        <p className="text-[13.5px] text-muted">
          Sin escáneres todavía. Añade tu último Boditrax en Cuerpo para seguir peso, grasa y
          músculo.
        </p>
      )}
    </Block>
  )
}

function ScanKpi({
  label,
  unit,
  scan,
  prev,
  pick,
  good,
}: {
  label: string
  unit: string
  scan: Scan
  prev: Scan | null
  pick: (s: Scan) => number | null
  good: 'up' | 'down' | 'none'
}) {
  const v = pick(scan)
  const p = prev ? pick(prev) : null
  const diff = v != null && p != null ? Math.round((v - p) * 10) / 10 : null
  const direction = diff == null || diff === 0 ? 'flat' : diff > 0 ? 'up' : 'down'
  const tone =
    good === 'none' || diff == null || diff === 0
      ? 'neutral'
      : (good === 'up') === diff > 0
        ? 'good'
        : 'bad'
  return (
    <Kpi
      size="sm"
      label={label}
      value={v == null ? '—' : formatNumber(v, 1)}
      unit={v == null ? undefined : unit}
      caption={
        diff != null ? (
          <Delta text={signed(diff, (n) => formatNumber(n, 1))} direction={direction} tone={tone} />
        ) : undefined
      }
    />
  )
}

/* ───────────── Objetivos ───────────── */

function GoalsBlock({ now }: { now: Date }) {
  const goals = useGoals()
  const sets = useSets().data
  const scans = useScans().data
  const workouts = useWorkouts().data
  const lookup = useExerciseLookup()
  const sessionsThisWeek = useMemo(
    () => weekSummary(workouts ?? [], [], now).sessions,
    [workouts, now],
  )
  const active = useMemo(
    () => (goals.data ?? []).filter((g) => !g.achievedAt).slice(0, 2),
    [goals.data],
  )
  const rows = useMemo(
    () =>
      active.map((g) => {
        const current = goalCurrent(g, { sets: sets ?? [], scans: scans ?? [], sessionsThisWeek })
        return { goal: g, current, progress: goalProgress(g, current) }
      }),
    [active, sets, scans, sessionsThisWeek],
  )
  // Without active goals the suggestions live in «Esta semana» (WeekWarnings).
  if (goals.isPending || !rows.length) return null
  return (
    <Block title="Objetivos" link={{ to: '/goals', label: 'Todos' }}>
      <ul className="flex flex-col gap-4">
        {rows.map(({ goal, current, progress }) => (
          <li key={goal.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words text-[14.5px] font-medium">
                {goalTitle(goal, goal.exerciseId ? lookup(goal.exerciseId).name : null, (n) =>
                  formatNumber(n),
                )}
              </span>
              <span className="readout shrink-0 text-[16px] font-semibold text-ink-2">
                {progress != null ? `${Math.round(progress * 100)} %` : '—'}
              </span>
            </div>
            {progress != null && <Meter value={progress} className="mt-2" />}
            <p className="mt-1 text-[12px] text-muted">
              {current != null
                ? `Ahora: ${formatNumber(current, 1)} ${goalUnit(goal)}`
                : 'Sin datos para medirlo todavía.'}
              {goal.deadline ? ` · fecha límite ${formatShortDate(goal.deadline, now)}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </Block>
  )
}
