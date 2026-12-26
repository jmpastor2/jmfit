import { clsx } from 'clsx'
import { blockDone, supersetName, type ExerciseBlock } from './model'

/** The round of a superset: its exercises in order, the one to do now lit, a tap away. */
export function RoundStrip({
  group,
  index,
  onGo,
}: {
  group: readonly ExerciseBlock[]
  index: number
  onGo: (index: number) => void
}) {
  const now = group.find((b) => b.index === index)
  if (!now) return null
  const rounds = Math.max(...group.map((b) => b.plannedWork))
  return (
    <div className="mt-3">
      <span className="spec text-gold">
        {supersetName(group.length)}
        {blockDone(now) ? '' : ` · vuelta ${now.doneWork + 1} de ${rounds}`}
      </span>
      <ol className="mt-1.5 flex gap-1.5">
        {group.map((b) => {
          const here = b.index === index
          return (
            <li key={b.index} className="flex min-w-0 flex-1">
              <button
                type="button"
                aria-current={here || undefined}
                onClick={() => !here && onGo(b.index)}
                className={clsx(
                  'flex min-h-12 w-full flex-col justify-between gap-0.5 rounded-[8px] border px-2 py-1.5 text-left transition-colors',
                  here ? 'border-gold/60 bg-signal-soft' : 'border-line bg-panel-2',
                )}
              >
                <span
                  className={clsx(
                    'line-clamp-2 w-full text-[12px] font-medium leading-[1.2]',
                    here ? 'text-gold' : 'text-ink-2',
                  )}
                >
                  {b.exercise.name}
                </span>
                <span className="readout text-[12.5px] leading-tight text-muted">
                  {b.doneWork}/{b.plannedWork}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
