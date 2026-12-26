import { clsx } from 'clsx'
import { Check, ChevronDown, MoreHorizontal, Pencil, PlayCircle } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { SwitchTrack } from '@/components/ui/primitives'
import { Sheet } from '@/components/ui/Sheet'
import { MUSCLE_LABEL } from '@/content/exercises'
import { estimate1RM, formatNumber, techniqueInfo, techniquesFor } from '@/domain/training'
import type { LoggedSet, SetTechnique } from '@/domain/types'
import { TechniqueSheet } from '@/features/exercise/TechniqueSheet'
import { ActiveSet, type SetValues } from './ActiveSet'
import { EditSetSheet } from './EditSetSheet'
import { blockDone, supersetName, type ExerciseBlock, type QuickFill, type RowState } from './model'
import { RoundStrip } from './RoundStrip'
import { kg, targetText } from './setText'
import { SupersetSheet } from './SupersetSheet'
import { TechniquePicker } from './TechniquePicker'

export function ExerciseCard({
  block,
  workoutId,
  fresh,
  total,
  open,
  onToggle,
  onLog,
  onSwap,
  onAddSet,
  onRemove,
  onTechnique,
  onWarmup,
  group,
  joinable,
  onGroup,
  onGroupNew,
  onGo,
  onEndMinis,
  onEditSet,
  onDeleteSet,
  quick,
  onQuick,
  barKg,
  plates,
  allSets,
}: {
  block: ExerciseBlock
  workoutId: string
  fresh: { id: string; pr: boolean } | null
  total: number
  open: boolean
  onToggle: () => void
  onLog: (row: RowState, v: SetValues) => Promise<void>
  onSwap: () => void
  onAddSet: () => void
  onRemove: () => void
  onTechnique: (t: SetTechnique | undefined) => void
  onWarmup: (on: boolean) => void
  /** The exercises done back to back, this one included; none when it is on its own. */
  group: ExerciseBlock[]
  /** Exercises of the session it could be done back to back with. */
  joinable: ExerciseBlock[]
  /** Back to back with those others, or on its own again with none. */
  onGroup: (others: number[]) => void
  /** The same with one that is not in the session yet. */
  onGroupNew: () => void
  onGo: (index: number) => void
  onEndMinis: () => void
  onEditSet: (set: LoggedSet) => Promise<void>
  onDeleteSet: (set: LoggedSet) => Promise<void>
  quick: QuickFill | null
  onQuick: () => Promise<void>
  barKg: number
  plates: number[]
  allSets: LoggedSet[]
}) {
  const { exercise, recommendation, rows, doneWork, plannedWork } = block
  const [technique, setTechnique] = useState(false)
  const [menu, setMenu] = useState(false)
  const [joining, setJoining] = useState(false)
  const joined = group.length > 1
  const isJoined = (index: number) => group.some((b) => b.index === index)
  const [editing, setEditing] = useState<{ set: LoggedSet; label: string } | null>(null)
  const complete = plannedWork > 0 && blockDone(block)
  const setTechniqueInfo = techniqueInfo(block.slot.technique)
  const activeRow = rows.findIndex((r) => !r.done)
  const best = useMemo(() => {
    let top: { e: number; w: number; r: number } | null = null
    for (const s of allSets) {
      if (s.exerciseId !== exercise.id || s.kind === 'warmup' || s.weight == null || !s.reps)
        continue
      const e = estimate1RM(s.weight, s.reps, s.rir ?? 0)
      if (e != null && (!top || e > top.e)) top = { e, w: s.weight, r: s.reps }
    }
    return top
  }, [allSets, exercise.id])

  return (
    <li
      data-card={block.index}
      className={clsx(
        'card overflow-hidden',
        open && 'border-line-strong',
        complete && 'card-done',
        // One panel for the exercises done back to back.
        isJoined(block.index - 1) && '-mt-[13px] rounded-t-none',
        isJoined(block.index + 1) && 'rounded-b-none',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        <span
          className={clsx(
            'readout w-7 shrink-0 text-[20px] font-semibold',
            complete ? 'text-gold' : 'text-muted',
          )}
        >
          {complete ? (
            <Check className="pop size-5" strokeWidth={2.5} />
          ) : (
            String(block.index + 1).padStart(2, '0')
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[19px] font-semibold uppercase leading-tight tracking-[0.04em]">
            {exercise.name}
          </span>
          <span className="block text-[12.5px] text-muted">
            {doneWork}/{plannedWork} series ·{' '}
            {block.slot.repMin === block.slot.repMax
              ? block.slot.repMin
              : `${block.slot.repMin}–${block.slot.repMax}`}{' '}
            {exercise.timed ? 's' : 'reps'}
            {exercise.primary[0] ? ` · ${MUSCLE_LABEL[exercise.primary[0]]}` : ''}
          </span>
          {setTechniqueInfo && (
            <span className="mt-0.5 block text-[12.5px] font-medium text-gold">
              {setTechniqueInfo.label}
              {block.own ? ', como la última vez' : ''}
            </span>
          )}
          {joined && (
            <span className="mt-0.5 block text-[12.5px] font-medium text-gold">
              {supersetName(group.length)} · {group.findIndex((b) => b.index === block.index) + 1}{' '}
              de {group.length}
            </span>
          )}
        </span>
        <ChevronDown
          className={clsx('size-5 shrink-0 text-muted transition', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="page-in border-t border-line px-4 pb-4 pt-3">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="spec">
              {block.index + 1} de {total}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTechnique(true)}
                className="flex h-11 items-center gap-1.5 px-2 text-[13px] font-semibold text-gold"
              >
                <PlayCircle className="size-[18px]" /> Técnica
              </button>
              <button
                type="button"
                onClick={() => setMenu(true)}
                aria-label="Opciones del ejercicio"
                className="grid size-11 place-items-center text-ink-2"
              >
                <MoreHorizontal className="size-5" />
              </button>
            </div>
          </div>

          <p className="border-l-2 border-gold pl-3 text-[14px] leading-snug text-ink">
            {exercise.timed
              ? `Aguanta ${block.slot.repMin === block.slot.repMax ? block.slot.repMin : `${block.slot.repMin}–${block.slot.repMax}`} s con buena técnica. Cuando llegues con margen en todas las series, súbelo 5–10 s.`
              : recommendation.message}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
            {recommendation.last && (
              <span>
                Última vez:{' '}
                <span className="text-ink-2">
                  {recommendation.last.sets
                    .map((s) => `${kg(s.weight)}×${s.reps ?? '—'}`)
                    .join(' · ')}
                </span>
              </span>
            )}
            {best && (
              <span>
                Mejor:{' '}
                <span className="text-ink-2">
                  {kg(best.w)} kg × {best.r}
                </span>{' '}
                · 1RM ≈{' '}
                <span className="text-gold">{formatNumber(Math.round(best.e * 2) / 2)} kg</span>
              </span>
            )}
          </div>

          {block.warmup && (
            <button
              type="button"
              role="switch"
              aria-checked={block.warmup.on}
              onClick={() => onWarmup(!block.warmup!.on)}
              className="mt-3 flex min-h-12 w-full items-center justify-between gap-3 text-left"
            >
              <span className="min-w-0">
                <span className="spec block">Calentamiento</span>
                <span className="block text-[12.5px] text-muted">
                  Antes de empezar: {listed(block.warmup.sets.map((t) => kg(t.weight)))}&nbsp;kg
                </span>
              </span>
              <SwitchTrack checked={block.warmup.on} />
            </button>
          )}

          {joined && activeRow === -1 && (
            <RoundStrip group={group} index={block.index} onGo={onGo} />
          )}

          <ul className="mt-4 flex flex-col">
            {rows.map((row, i) =>
              i === activeRow ? (
                <Fragment key={`now-${i}`}>
                  {joined && (
                    <li>
                      <RoundStrip group={group} index={block.index} onGo={onGo} />
                    </li>
                  )}
                  <ActiveSet
                    // A new target (the engine adjusted it after the last set) remounts the fields.
                    key={`a-${i}-${row.target.weight}-${row.target.repMin}-${row.target.rir}`}
                    row={row}
                    label={rowLabel(rows, i)}
                    exercise={exercise}
                    workoutId={workoutId}
                    draftAt={`${block.index}:${exercise.id}:${i}`}
                    technique={block.slot.technique}
                    onEndMinis={onEndMinis}
                    onLog={(v) => onLog(row, v)}
                    barKg={barKg}
                    plates={plates}
                  />
                </Fragment>
              ) : (
                <SetLine
                  key={`s-${i}`}
                  row={row}
                  label={rowLabel(rows, i)}
                  timed={Boolean(exercise.timed)}
                  flash={row.done?.id === fresh?.id ? (fresh?.pr ? 'pr' : 'set') : null}
                  onEdit={(set) => setEditing({ set, label: rowLabel(rows, i) })}
                />
              ),
            )}
          </ul>
          {setTechniqueInfo && activeRow !== -1 && (
            <p className="mt-2 text-[12.5px] leading-snug text-muted">
              <span className="text-ink-2">{setTechniqueInfo.label}.</span> {setTechniqueInfo.what}
            </p>
          )}
          {activeRow === -1 ? (
            <button type="button" onClick={onAddSet} className="spec tap-link mt-3 block text-gold">
              + Añadir serie
            </button>
          ) : (
            quick && (
              <button
                type="button"
                onClick={() => void onQuick()}
                className="mt-2 flex min-h-11 w-full items-center justify-between gap-3 text-left"
              >
                <span className="text-[13px] text-ink-2">
                  {quick.source === 'last'
                    ? 'Registrar las que quedan igual que la última'
                    : 'Registrar todas según el objetivo'}
                </span>
                <span className="readout shrink-0 text-[16px] font-semibold text-gold">
                  {quick.summary}
                </span>
              </button>
            )
          )}
        </div>
      )}

      <TechniqueSheet exercise={exercise} open={technique} onClose={() => setTechnique(false)} />
      <EditSetSheet
        set={editing?.set ?? null}
        label={editing?.label ?? ''}
        exercise={exercise}
        onClose={() => setEditing(null)}
        onSave={onEditSet}
        onDelete={onDeleteSet}
      />
      <Sheet open={menu} onClose={() => setMenu(false)} title={exercise.name}>
        <div className="flex flex-col gap-2 pb-2">
          {techniquesFor(exercise).length > 0 && (
            <TechniquePicker
              exercise={exercise}
              value={block.slot.technique}
              onChange={(t) => {
                setMenu(false)
                onTechnique(t)
              }}
            />
          )}
          <Button
            variant="secondary"
            block
            onClick={() => {
              setMenu(false)
              onSwap()
            }}
          >
            Cambiar ejercicio
          </Button>
          <Button
            variant="secondary"
            block
            onClick={() => {
              setMenu(false)
              onAddSet()
            }}
          >
            Añadir una serie
          </Button>
          <Button
            variant="secondary"
            block
            onClick={() => {
              setMenu(false)
              setJoining(true)
            }}
          >
            {joined
              ? `Cambiar la ${supersetName(group.length).toLowerCase()}`
              : 'Superserie o triserie'}
          </Button>
          <Button
            variant="danger"
            block
            onClick={() => {
              setMenu(false)
              onRemove()
            }}
          >
            Quitar de la sesión
          </Button>
        </div>
      </Sheet>
      <SupersetSheet
        open={joining}
        onClose={() => setJoining(false)}
        name={exercise.name}
        options={joinable}
        partners={group.filter((b) => b.index !== block.index)}
        onSave={(others) => {
          setJoining(false)
          onGroup(others)
        }}
        onNew={() => {
          setJoining(false)
          onGroupNew()
        }}
      />
    </li>
  )
}

/** «20», «20 y 30», «20, 30 y 40». */
const listed = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`

function rowLabel(rows: RowState[], i: number): string {
  const row = rows[i]!
  if (row.target.kind === 'warmup') {
    const n = rows.slice(0, i + 1).filter((r) => r.target.kind === 'warmup').length
    return `C${n}`
  }
  // Short sets hang from the one before: +1, +2.
  if (row.target.kind === 'drop')
    return `+${rows.slice(0, i + 1).filter((r) => r.target.kind === 'drop').length}`
  return String(
    rows.slice(0, i + 1).filter((r) => r.target.kind !== 'warmup' && r.target.kind !== 'drop')
      .length,
  )
}

/** A set already done, or one still waiting behind the active one. */
function SetLine({
  row,
  label,
  timed,
  flash,
  onEdit,
}: {
  row: RowState
  label: string
  timed: boolean
  /** Just logged: the row flashes once (longer, with a gold edge, for a record). */
  flash: 'set' | 'pr' | null
  onEdit: (set: LoggedSet) => void
}) {
  const done = row.done
  const warm = row.target.kind === 'warmup'
  const number = (
    <span
      className={clsx(
        'readout w-7 shrink-0 text-[16px]',
        warm ? 'text-muted' : done ? 'text-gold' : 'text-ink-2',
      )}
    >
      {label}
    </span>
  )
  if (!done) {
    return (
      <li className="flex min-h-12 items-center gap-3 border-b border-line last:border-0">
        {number}
        <span className="flex-1 text-[13.5px] text-muted">
          {row.target.kind === 'drop'
            ? `${row.target.weight ? `${kg(row.target.weight)} kg × ` : ''}las que salgan`
            : targetText(row.target, timed)}
        </span>
      </li>
    )
  }
  // A logged set is a button: tap it to fix the weight, the reps or the RIR, or remove it.
  return (
    <li
      className={clsx(
        'border-b border-line last:border-0',
        flash === 'pr' ? 'set-flash-pr' : flash && 'set-flash',
      )}
    >
      <button
        type="button"
        onClick={() => onEdit(done)}
        aria-label={`Editar serie ${label}`}
        className="flex min-h-12 w-full items-center gap-3 text-left active:bg-panel-2"
      >
        {number}
        {timed ? (
          <span className="readout flex-1 text-[19px] font-semibold">
            {done.reps ?? '—'}
            <span className="ml-1 font-sans text-[12px] font-medium text-muted">s</span>
          </span>
        ) : (
          <span className="readout flex-1 text-[19px] font-semibold">
            {kg(done.weight)}
            <span className="ml-1 font-sans text-[12px] font-medium text-muted">kg</span>
            <span className="mx-2 text-muted">×</span>
            {done.reps ?? '—'}
          </span>
        )}
        {done.rir != null && (
          <span className="text-[12.5px] text-muted">RIR {formatNumber(done.rir)}</span>
        )}
        <Pencil className="size-3.5 text-muted" aria-hidden />
        <Check className={clsx('size-4 text-gold', flash && 'pop')} strokeWidth={2.5} />
      </button>
    </li>
  )
}
