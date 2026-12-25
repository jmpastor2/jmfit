import { clsx } from 'clsx'
import { techniquesFor } from '@/domain/training'
import type { Exercise, SetTechnique } from '@/domain/types'

/** How the sets are done: straight, or one of the techniques the exercise allows. */
export function TechniquePicker({
  exercise,
  value,
  onChange,
}: {
  exercise: Exercise
  value: SetTechnique | undefined
  onChange: (t: SetTechnique | undefined) => void
}) {
  const options = [
    {
      id: undefined,
      label: 'Series normales',
      what: 'El mismo peso en todas, con su descanso.',
    },
    ...techniquesFor(exercise),
  ]
  return (
    <fieldset className="mb-2">
      <legend className="spec mb-1.5">Cómo hacer las series</legend>
      <div role="radiogroup" className="divide-y divide-line border-y border-line">
        {options.map((o) => {
          const on = (value === 'straight' ? undefined : value) === o.id
          return (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.id)}
              className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left active:bg-panel-2"
            >
              <span
                aria-hidden
                className={clsx(
                  'grid size-5 shrink-0 place-items-center rounded-full border',
                  on ? 'border-gold' : 'border-line-strong',
                )}
              >
                {on && <span className="pop size-2.5 rounded-full bg-gold" />}
              </span>
              <span className="min-w-0">
                <span className={clsx('block text-[15px] font-medium', on && 'text-gold')}>
                  {o.label}
                </span>
                <span className="block text-[12.5px] leading-snug text-muted">{o.what}</span>
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
