import { Trash2 } from 'lucide-react'
import type { LoggedSet, Slot } from '@/domain/types'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { clockText, formatInfo, resultOf, resultText } from './engine'
import { Rhythm } from './Rhythm'

/** The dynamic part of a session, already done: what it was and what came out. */
export function DynamicBlock({
  plan,
  sets,
  onRemove,
}: {
  plan: readonly Slot[]
  sets: readonly LoggedSet[]
  onRemove?: () => void
}) {
  const lookup = useExerciseLookup()
  const result = resultOf({ plan }, sets)
  if (!result) return null
  const { format, minutes } = result.spec
  return (
    <section className="card px-4 py-3">
      <div className="flex items-center gap-3">
        <Rhythm format={format} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[19px] font-semibold uppercase leading-tight tracking-[0.04em]">
            {formatInfo(format).name}
            {minutes ? ` ${minutes} min` : ''}
          </h3>
          <p className="text-[13px] text-gold">
            {resultText(result)}
            {format !== 'ladder' && result.tookSec ? ` · ${clockText(result.tookSec)}` : ''}
          </p>
        </div>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Quitar el dinámico"
            className="-mr-2 grid size-11 shrink-0 place-items-center text-muted"
          >
            <Trash2 className="size-[18px]" />
          </button>
        )}
      </div>
      <p className="mt-2 text-[13px] leading-snug text-muted">
        {result.items
          .map((i) => `${lookup(i.exerciseId).name}${i.reps ? ` ${i.reps}` : ''}`)
          .join(' · ')}
      </p>
    </section>
  )
}
