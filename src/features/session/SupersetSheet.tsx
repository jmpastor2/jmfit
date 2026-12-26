import { clsx } from 'clsx'
import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Sheet } from '@/components/ui/Sheet'
import { supersetName, type ExerciseBlock } from './model'

/** Which exercises are done back to back with one: one more is a superset; two, a triset. */
export function SupersetSheet({
  open,
  onClose,
  name,
  ...choice
}: {
  open: boolean
  onClose: () => void
  /** The exercise the others are joined to. */
  name: string
} & ChoiceProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Superserie o triserie"
      description={`Una serie de cada, seguidas de ${name}. El descanso llega al cerrar la vuelta.`}
    >
      <Choice {...choice} />
    </Sheet>
  )
}

interface ChoiceProps {
  options: readonly ExerciseBlock[]
  /** Already back to back with it. */
  partners: readonly ExerciseBlock[]
  onSave: (others: number[]) => void
  /** Join one that is not in the session yet. */
  onNew: () => void
}

/** Mounted with the sheet: every opening starts from how things are. */
function Choice({ options, partners, onSave, onNew }: ChoiceProps) {
  const [picked, setPicked] = useState(() => partners.map((p) => p.index))
  const toggle = (i: number) =>
    setPicked((prev) => (prev.includes(i) ? prev.filter((p) => p !== i) : [...prev, i]))
  const label = picked.length
    ? `Hacer ${supersetName(picked.length + 1).toLowerCase()}`
    : partners.length
      ? 'Hacerlo por separado'
      : 'Elige al menos uno'
  return (
    <div className="pb-2">
      {options.length > 0 && (
        <ul className="mb-3 divide-y divide-line border-y border-line">
          {options.map((o) => {
            const on = picked.includes(o.index)
            return (
              <li key={o.index}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(o.index)}
                  className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left active:bg-panel-2"
                >
                  <span
                    aria-hidden
                    className={clsx(
                      'grid size-6 shrink-0 place-items-center rounded-[6px] border',
                      on ? 'border-gold bg-gold text-black' : 'border-line-strong',
                    )}
                  >
                    {on && <Check className="pop size-4" strokeWidth={3} />}
                  </span>
                  <span
                    className={clsx('min-w-0 flex-1 text-[15px] font-medium', on && 'text-gold')}
                  >
                    {o.exercise.name}
                  </span>
                  <span className="shrink-0 text-[12.5px] text-muted">
                    {o.doneWork}/{o.plannedWork} series
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-col gap-2">
        <Button variant="secondary" block leading={<Plus className="size-4" />} onClick={onNew}>
          Añadir uno nuevo y unirlo
        </Button>
        {options.length > 0 && (
          <Button
            block
            size="lg"
            disabled={!picked.length && !partners.length}
            onClick={() => onSave(picked)}
          >
            {label}
          </Button>
        )}
      </div>
    </div>
  )
}
