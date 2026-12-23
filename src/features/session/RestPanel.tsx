import { clsx } from 'clsx'
import { ChevronDown, Maximize2, X } from 'lucide-react'
import { useState } from 'react'
import { Ring } from '@/components/fx/Ring'
import { fmtClock, restTimer, useRest, type RestState } from './restTimer'
import { RestPushToggle } from './RestPushToggle'

/** «You usually rest this long»: one tap and the session rests like that. */
export interface RestOffer {
  sec: number
  onUse: () => void
  onDismiss: () => void
}

/**
 * Rest between sets: a big countdown docked at the bottom, a gold bar that empties, ±15 s and
 * skip; tapped, it fills the screen, to be read with the phone on the floor. At zero it counts
 * up, so a rest that got longer is seen. The countdown lives here so only this panel re-renders
 * every second, not the session around it. The alarm is apart (see RestAlert).
 */
export function RestPanel({ offer }: { offer?: RestOffer | null }) {
  const { rest, left, over } = useRest()
  const [full, setFull] = useState(false)
  if (!rest) return null
  const done = left === 0
  const frac = rest.totalSec ? left / rest.totalSec : 0
  const clock = done ? `+${fmtClock(over)}` : fmtClock(left)
  if (full && !done)
    return <FullRest rest={rest} clock={clock} frac={frac} onClose={() => setFull(false)} />
  return (
    <div
      data-rest-panel
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-black/95 pb-[max(env(safe-area-inset-bottom),10px)] backdrop-blur-xl"
    >
      <div className="h-[2px] w-full bg-panel-3">
        <div
          className="h-full origin-left bg-gold transition-transform duration-300 ease-linear"
          style={{ transform: `scaleX(${frac})` }}
        />
      </div>
      {/* On its side the height is what is missing: the clock and the buttons share a row. */}
      <div className="mx-auto max-w-2xl px-4 landscape:flex landscape:items-center landscape:gap-5">
        <button
          type="button"
          onClick={() => setFull(true)}
          disabled={done}
          aria-label={done ? undefined : 'Ver el descanso en grande'}
          className="flex w-full items-center gap-3 pt-3 text-left landscape:min-w-0 landscape:flex-1"
        >
          <span className="min-w-0 flex-1">
            <span className={clsx('spec flex items-center gap-1.5', done && 'text-gold')}>
              {done ? 'A por la siguiente' : 'Descanso'}
              {!done && <Maximize2 className="size-3" aria-hidden />}
            </span>
            <span className="block truncate text-[13px] text-muted">{rest.label}</span>
          </span>
          <span
            className={clsx(
              'readout text-[44px] font-semibold leading-none',
              done ? 'rest-over text-gold' : left <= 3 ? 'text-gold' : 'text-ink',
            )}
            role="timer"
            aria-live="off"
          >
            {clock}
          </span>
        </button>
        <div className="grid grid-cols-3 gap-2 pt-3 landscape:w-[320px] landscape:shrink-0">
          {done ? (
            <RestButton gold wide onClick={() => restTimer.stop()}>
              Cerrar
            </RestButton>
          ) : (
            <>
              <RestButton onClick={() => restTimer.add(-15)}>−15 s</RestButton>
              <RestButton onClick={() => restTimer.add(15)}>+15 s</RestButton>
              <RestButton gold onClick={() => restTimer.stop()}>
                Saltar
              </RestButton>
            </>
          )}
        </div>
      </div>
      {/* On its side both lines share a row: the height is for the set. */}
      <div className="mx-auto max-w-2xl landscape:flex landscape:items-center landscape:gap-4">
        {offer && !done && (
          <div className="flex items-center gap-1 pl-4 pr-1 text-[13px] landscape:flex-1">
            <span className="min-w-0 flex-1 text-ink-2">
              Sueles descansar <span className="text-ink">{fmtClock(offer.sec)}</span>
            </span>
            <button
              type="button"
              onClick={offer.onUse}
              className="min-h-11 px-3 font-semibold text-gold"
            >
              Usarlo
            </button>
            <button
              type="button"
              onClick={offer.onDismiss}
              aria-label="No volver a proponerlo"
              className="grid size-11 place-items-center text-muted"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
        <RestPushToggle compact />
      </div>
    </div>
  )
}

/** The same rest filling the screen: the ring, the time and what comes next. */
function FullRest({
  rest,
  clock,
  frac,
  onClose,
}: {
  rest: RestState
  clock: string
  frac: number
  onClose: () => void
}) {
  return (
    <div className="alert-in fixed inset-0 z-50 flex flex-col items-center justify-between gap-4 bg-black px-6 pb-[max(env(safe-area-inset-bottom),16px)] pt-[max(env(safe-area-inset-top),12px)] landscape:flex-row landscape:justify-center landscape:gap-10">
      <button
        type="button"
        onClick={onClose}
        aria-label="Reducir el descanso"
        className="grid size-12 shrink-0 place-items-center self-end text-ink-2 landscape:absolute landscape:right-4 landscape:top-3"
      >
        <ChevronDown className="size-6" />
      </button>
      <Ring frac={frac} className="w-[min(82vw,46vh)] landscape:w-[min(74vh,44vw)]">
        <div className="text-center">
          <div className="spec">Descanso</div>
          <div
            role="timer"
            aria-live="off"
            className="readout text-[clamp(72px,24vw,132px)] font-semibold leading-none landscape:text-[clamp(64px,28vh,120px)]"
          >
            {clock}
          </div>
        </div>
      </Ring>
      <div className="w-full max-w-sm">
        <div className="mb-4 min-h-[76px] text-center">
          {rest.next && (
            <>
              <div className="spec text-gold">{rest.next.title}</div>
              <div className="readout text-[32px] font-semibold leading-tight">
                {rest.next.target}
              </div>
            </>
          )}
          <div className="truncate text-[14px] text-muted">{rest.label}</div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <RestButton onClick={() => restTimer.add(-15)}>−15 s</RestButton>
          <RestButton onClick={() => restTimer.add(15)}>+15 s</RestButton>
          <RestButton gold onClick={() => restTimer.stop()}>
            Saltar
          </RestButton>
        </div>
      </div>
    </div>
  )
}

function RestButton({
  children,
  onClick,
  gold,
  wide,
}: {
  children: React.ReactNode
  onClick: () => void
  gold?: boolean
  wide?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'press h-12 rounded-[8px] border font-display text-[16px] font-semibold uppercase tracking-[0.1em]',
        gold ? 'border-gold text-gold' : 'border-line text-ink-2',
        wide && 'col-span-3',
      )}
    >
      {children}
    </button>
  )
}
