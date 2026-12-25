import { BookOpen, ChevronRight, Dumbbell, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Badge, SectionTitle, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/Toast'
import { useActiveProgram, useProgramActions, useScans, useSets, useWorkouts } from '@/data/hooks'
import type { Program, WorkoutFull } from '@/data/rows'
import {
  formatNumber,
  isDynamicWorkout,
  localDateKey,
  ownTechnique,
  tonnage,
} from '@/domain/training'
import type { Exercise, LoggedSet, Slot, ZoneMinutes } from '@/domain/types'
import { resultOf, resultText } from '@/features/dynamic/engine'
import { Rhythm } from '@/features/dynamic/Rhythm'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { historyFor, newId } from '@/features/session/model'
import { mesoWeek, useStartWorkout } from '@/features/session/useStartWorkout'
import { useNow } from '@/lib/useNow'
import { activityName } from './activities'
import { dayKeyOf, lastSameDay } from './dayMatch'
import { useOtherActivities } from './useActivities'
import { nextProgramDay } from './rotation'
import { FREE_WORKOUT, programFromRoutines, type Routine } from './routines'
import { useOwnRoutines } from './useOwnRoutines'
import { useSessionMinutes } from './useSessionMinutes'
import { useSessionName } from './useSessionName'
import {
  formatInt,
  formatShortDate,
  groupByMonth,
  recordsBySet,
  setsByWorkout,
  workoutMinutes,
} from './history'
import { byText } from '@/lib/compare'

/** How many finished sessions the history shows before "Ver más". */
const PAGE = 30

export function TrainPage() {
  const nav = useNavigate()
  const { program, isPending } = useActiveProgram()
  const start = useStartWorkout()
  const { routines, own } = useOwnRoutines()

  return (
    <>
      <PageHeader large title="Entrenar" />
      {own && <OwnRoutines routines={routines} />}
      {isPending ? (
        <Skeleton className="mb-5 h-48 w-full" />
      ) : program ? (
        <ProgramDays program={program} marksNext={!own} />
      ) : (
        <section className="card mb-5 p-4">
          <span className="spec">Programa</span>
          <h2 className="mt-1 font-display text-[24px] font-semibold uppercase tracking-[0.04em]">
            Sin programa activo
          </h2>
          <p className="mt-1 text-[14px] text-ink-2">
            Elige uno de las plantillas o crea el tuyo: el plan decide series, reps y pesos cada
            día.
          </p>
          <Button block size="lg" className="mt-4" onClick={() => nav('/programs')}>
            Elegir programa
          </Button>
        </section>
      )}

      <Link
        to="/dynamic"
        className="mb-4 flex min-h-[68px] items-center gap-4 border-y border-line py-3 active:bg-panel-2"
      >
        <Rhythm format="circuit" />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[19px] font-semibold uppercase leading-tight tracking-[0.05em]">
            Dinámicos
          </span>
          <span className="block text-[13px] leading-snug text-muted">
            Circuito, tabata, EMOM, AMRAP o escalera: el reloj manda.
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-gold" aria-hidden />
      </Link>

      <div className="mb-6 grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          leading={<Dumbbell className="size-4" />}
          onClick={() => void start({ name: FREE_WORKOUT })}
        >
          Entreno libre
        </Button>
        <Button
          variant="secondary"
          leading={<BookOpen className="size-4" />}
          onClick={() => nav('/library')}
        >
          Ejercicios
        </Button>
      </div>

      <BandActivities />
      <History />
    </>
  )
}

/* ───────────── Band activities ───────────── */

/** Sport the band recorded outside Forja (football, swims…): last four weeks. */
function BandActivities() {
  const acts = useOtherActivities()
  const [now] = useState(() => Date.now())
  const month = acts.filter((a) => now - Date.parse(a.startedAt) < 28 * 86_400_000)
  const recent = month.slice(0, 6)
  if (!recent.length) return null
  return (
    <section className="mb-6">
      <SectionTitle>Otras actividades · pulsera</SectionTitle>
      <ul className="divide-y divide-line border-y border-line">
        {recent.map((a) => (
          <li
            key={a.id}
            className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1.5 py-2"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">{activityName(a)}</span>
              <span className="block text-[12.5px] text-muted">
                {formatShortDate(a.startedAt)}
                {a.avgHr ? ` · ${a.avgHr} ppm de media` : ''}
                {a.distanceM ? ` · ${formatNumber(a.distanceM / 1000, 1)} km` : ''}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end">
              <span className="readout text-[18px] font-semibold">
                {a.durationS ? Math.round(a.durationS / 60) : '—'}
                <span className="ml-0.5 font-sans text-[11px] text-muted">min</span>
              </span>
              {a.kcal ? <span className="text-[12px] text-muted">{a.kcal} kcal</span> : null}
            </span>
            {a.zones && <ZoneStrip zones={a.zones} />}
          </li>
        ))}
      </ul>
      {month.length > recent.length && (
        <p className="mt-2 px-1 text-[12px] text-muted">
          {month.length} en las últimas cuatro semanas; aquí las {recent.length} más recientes.
        </p>
      )}
    </section>
  )
}

/* ───────────── Own routines ───────────── */

/** The split the person follows on their own, the next one first, ready to repeat. */
function OwnRoutines({ routines }: { routines: readonly Routine[] }) {
  const nav = useNavigate()
  const { toast } = useToast()
  const start = useStartWorkout()
  const { activate } = useProgramActions()
  const minutesOf = useSessionMinutes()
  const [busy, setBusy] = useState(false)
  const sets = useSets().data
  const workouts = useWorkouts().data
  const lookup = useExerciseLookup()

  const keep = async () => {
    // A program says how each exercise is done: the pyramids done on their own are written in.
    const asDone = (s: Slot): Slot => {
      const history = historyFor(s.exerciseId, sets ?? [], workouts ?? [], null)
      const technique = s.technique ?? ownTechnique(history, lookup(s.exerciseId))
      return technique ? { ...s, technique } : s
    }
    const p = programFromRoutines(
      routines.map((r) => ({ ...r, slots: r.slots.map(asDone) })),
      localDateKey(new Date()),
      newId,
    )
    setBusy(true)
    try {
      await activate(p, { quiet: true })
      toast(`«${p.name}» es tu programa activo`, 'success')
      nav(`/programs/${p.id}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mb-6">
      <span className="spec text-gold">Tus entrenos</span>
      <p className="mt-0.5 text-[13px] leading-snug text-muted">
        Lo que repites por tu cuenta, con tus ejercicios. Primero lo que más tiempo lleva esperando.
      </p>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {routines.map((r, i) => (
          <li key={r.id} className="flex min-h-[64px] items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="break-words font-display text-[18px] font-semibold uppercase leading-tight tracking-[0.04em]">
                  {r.name}
                </span>
                {i === 0 && <Badge tone="brand">Toca</Badge>}
              </div>
              <div className="text-[12.5px] text-muted">
                {r.slots.length} ejercicios · ≈&nbsp;{minutesOf(r.slots)}&nbsp;min
              </div>
              <div className="text-[12px] text-muted">
                Último: {formatShortDate(r.last.startedAt)} · {r.times} veces en dos meses
              </div>
            </div>
            <Button
              variant={i === 0 ? 'primary' : 'soft'}
              size="sm"
              aria-label={`Empezar ${r.name}`}
              onClick={() => void start({ name: r.name, plan: r.slots })}
            >
              Empezar
            </Button>
          </li>
        ))}
      </ul>
      {routines.length > 1 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void keep()}
          className="spec my-0 flex min-h-11 items-center text-gold disabled:opacity-50"
        >
          Guardarlos como mi programa
        </button>
      )}
    </section>
  )
}

/* ───────────── Program ───────────── */

function ProgramDays({ program, marksNext }: { program: Program; marksNext: boolean }) {
  const minutesOf = useSessionMinutes()
  const workouts = useWorkouts().data
  const start = useStartWorkout()
  const now = useNow()
  const meso = mesoWeek(program, now, workouts)
  // The day Hoy proposes, marked here too so both screens agree.
  const nextId = useMemo(
    () => (marksNext && workouts ? nextProgramDay(program, workouts, now).day?.id : null),
    [marksNext, workouts, program, now],
  )
  // By day id, or by exercises when the day was re-created or the program changed.
  const lastByDay = useMemo(() => {
    const out = new Map<string, WorkoutFull>()
    if (!workouts?.length) return out
    const ids = program.days.map((d) => d.id)
    for (const d of program.days) {
      const otherDayIds = new Set(ids.filter((id) => id !== d.id))
      const last = lastSameDay(dayKeyOf(d), workouts, { otherDayIds })
      if (last) out.set(d.id, last)
    }
    return out
  }, [workouts, program.days])

  return (
    <section className="mb-5">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="spec text-gold">
            Programa activo ·{' '}
            {meso.deload
              ? 'Semana de descarga'
              : meso.postponed
                ? 'Sin descarga'
                : `Semana ${meso.week} de ${program.mesoWeeks}`}
          </span>
          <h2 className="mt-0.5 break-words font-display text-[24px] font-semibold uppercase leading-tight tracking-[0.04em]">
            {program.name}
          </h2>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap gap-x-5">
        <Link
          to={`/programs/${program.id}`}
          className="spec tap-link flex min-h-11 items-center text-gold"
        >
          Editar programa
        </Link>
        <Link to="/programs" className="spec tap-link flex min-h-11 items-center text-muted">
          Cambiar programa
        </Link>
      </div>
      {program.days.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {program.days.map((d) => {
            const last = lastByDay.get(d.id)
            return (
              <li key={d.id} className="flex min-h-[64px] items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="break-words font-display text-[18px] font-semibold uppercase leading-tight tracking-[0.04em]">
                      {d.name}
                    </span>
                    {d.id === nextId && <Badge tone="brand">Toca</Badge>}
                  </div>
                  <div className="text-[12.5px] text-muted">
                    {d.focus ? `${d.focus} · ` : ''}
                    {d.slots.length} ejercicios · ≈&nbsp;{minutesOf(d.slots)}&nbsp;min
                  </div>
                  <div className="text-[12px] text-muted">
                    {last ? `Último: ${formatShortDate(last.startedAt)}` : 'Sin hacer todavía'}
                  </div>
                </div>
                <Button
                  variant={d.id === nextId ? 'primary' : 'soft'}
                  size="sm"
                  disabled={!d.slots.length}
                  aria-label={`Empezar ${d.name}`}
                  onClick={() => void start({ program, day: d })}
                >
                  Empezar
                </Button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-[13.5px] text-muted">
          Este programa no tiene días. Añádelos en el editor.
        </p>
      )}
    </section>
  )
}

/* ───────────── History ───────────── */

function History() {
  const workoutsQ = useWorkouts()
  const sets = useSets().data
  const fallbackBw = useScans().data?.at(-1)?.peso ?? null
  const lookup = useExerciseLookup()
  const [limit, setLimit] = useState(PAGE)
  const sessionName = useSessionName()

  const finished = useMemo(
    () =>
      (workoutsQ.data ?? [])
        .filter((w) => w.endedAt)
        .toSorted((a, b) => byText(b.startedAt, a.startedAt)),
    [workoutsQ.data],
  )
  const stats = useMemo(() => {
    const all = sets ?? []
    const byWorkout = setsByWorkout(all)
    const prs = recordsBySet(all)
    const exercisesById: Record<string, Exercise> = {}
    for (const s of all)
      if (!exercisesById[s.exerciseId]) exercisesById[s.exerciseId] = lookup(s.exerciseId)
    const out = new Map<
      string,
      { sets: number; tonnage: number; prs: number; clock: string | null }
    >()
    for (const w of finished) {
      const list = byWorkout.get(w.id) ?? []
      out.set(w.id, {
        sets: list.filter((s) => s.kind !== 'warmup').length,
        tonnage: tonnage(list, { exercisesById, bodyweight: w.bodyweight ?? fallbackBw }),
        prs: list.reduce((t, s) => t + (prs.get(s.id)?.length ? 1 : 0), 0),
        clock: isDynamicWorkout(w) ? (dynamicText(w, list) ?? null) : null,
      })
    }
    return out
  }, [sets, finished, lookup, fallbackBw])
  const groups = useMemo(() => groupByMonth(finished.slice(0, limit)), [finished, limit])

  return (
    <section>
      <SectionTitle>Historial</SectionTitle>
      {workoutsQ.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : !finished.length ? (
        <p className="px-1 text-[13.5px] text-muted">
          Aún no hay sesiones terminadas. La primera que acabes aparecerá aquí con su tonelaje y sus
          récords.
        </p>
      ) : (
        <>
          {groups.map((g) => (
            <div key={g.key} className="mb-4">
              <h3 className="spec px-1 pb-1 text-muted">{g.label}</h3>
              <ul className="divide-y divide-line">
                {g.items.map((w) => {
                  const st = stats.get(w.id)
                  const min = workoutMinutes(w)
                  return (
                    <li key={w.id}>
                      <Link
                        to={`/workout/${w.id}`}
                        className="flex min-h-[56px] items-center gap-3 py-2"
                      >
                        <span className="w-[54px] shrink-0 text-[12.5px] leading-tight text-muted">
                          {formatShortDate(w.startedAt)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[14.5px] font-medium">
                            {sessionName(w)}
                          </span>
                          <span className="block text-[12.5px] text-muted">
                            {[
                              min != null ? `${min} min` : null,
                              st ? (st.clock ?? `${st.sets} series`) : null,
                              st && !st.clock && st.tonnage ? `${formatInt(st.tonnage)} kg` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        {st && st.prs > 0 && (
                          <Badge tone="brand" aria-label={`${st.prs} récords`}>
                            <Trophy className="size-3" aria-hidden /> {st.prs}
                          </Badge>
                        )}
                        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          {finished.length > limit && (
            <Button variant="ghost" block onClick={() => setLimit((l) => l + PAGE)}>
              Ver más sesiones
            </Button>
          )}
        </>
      )}
    </section>
  )
}

const dynamicText = (w: WorkoutFull, sets: readonly LoggedSet[]) => {
  const result = resultOf(w, sets)
  return result && resultText(result)
}

/** A thin bar of the session's minutes per heart rate zone, light to peak. */
function ZoneStrip({ zones }: { zones: ZoneMinutes }) {
  const parts = [
    [zones.light ?? 0, 'var(--muted)'],
    [zones.moderate ?? 0, 'var(--gold-dark)'],
    [zones.vigorous ?? 0, 'var(--gold)'],
    [zones.peak ?? 0, 'var(--gold-light)'],
  ] as const
  const total = parts.reduce((a, [m]) => a + m, 0)
  if (!total) return null
  return (
    <span
      className="flex h-1.5 w-full overflow-hidden rounded-full"
      role="img"
      aria-label={`Zonas: ligera ${zones.light ?? 0}, moderada ${zones.moderate ?? 0}, intensa ${zones.vigorous ?? 0}, máxima ${zones.peak ?? 0} minutos`}
    >
      {parts.map(([m, c], i) =>
        m ? <span key={i} style={{ width: `${(m / total) * 100}%`, background: c }} /> : null,
      )}
    </span>
  )
}
