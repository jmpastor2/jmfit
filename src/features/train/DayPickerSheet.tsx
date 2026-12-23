import { ChevronRight } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { SectionTitle } from '@/components/ui/primitives'
import type { Program } from '@/data/rows'
import type { ProgramDay } from '@/domain/types'
import { formatShortDate } from './history'
import type { Routine } from './routines'
import { useSessionMinutes } from './useSessionMinutes'

/** Choose what to train now: one of the person's own routines or a day of the program. */
export function DayPickerSheet({
  open,
  onClose,
  program,
  routines = [],
  onPick,
  onPickRoutine,
}: {
  open: boolean
  onClose: () => void
  program: Program | null
  routines?: readonly Routine[]
  onPick: (day: ProgramDay) => void
  onPickRoutine: (routine: Routine) => void
}) {
  const minutesOf = useSessionMinutes()
  const row = (day: ProgramDay, note: string, pick: () => void) => (
    <li key={day.id}>
      <button
        type="button"
        onClick={() => {
          onClose()
          pick()
        }}
        className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left active:bg-panel-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[18px] font-semibold uppercase tracking-[0.04em]">
            {day.name}
          </span>
          <span className="block text-[12.5px] text-muted">
            {note}
            {day.slots.length} ejercicios · ≈&nbsp;{minutesOf(day.slots)}&nbsp;min
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </button>
    </li>
  )
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="¿Qué día entrenas?"
      description={routines.length ? undefined : program?.name}
    >
      {routines.length > 0 && (
        <section className="mb-4">
          <SectionTitle>Tus entrenos</SectionTitle>
          <ul className="divide-y divide-line">
            {routines.map((r) =>
              row(r, `${formatShortDate(r.last.startedAt)} · `, () => onPickRoutine(r)),
            )}
          </ul>
        </section>
      )}
      {program && (
        <section className="pb-2">
          {routines.length > 0 && <SectionTitle>{program.name}</SectionTitle>}
          <ul className="divide-y divide-line">
            {program.days.map((d) => row(d, d.focus ? `${d.focus} · ` : '', () => onPick(d)))}
          </ul>
        </section>
      )}
    </Sheet>
  )
}
