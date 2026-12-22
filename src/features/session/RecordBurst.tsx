import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Sparks } from '@/components/fx/Sparks'
import { playSound } from '@/lib/sound'

export interface Burst {
  id: string
  /** «Récord de peso», «Récord: 1RM estimado». */
  title: string
  value: string
  exercise: string
}

const SHOWN_MS = 2600
/** The two blows of the `record` sound. */
const BLOWS = [0, 0.26] as const

/**
 * A record, the moment it falls: two hammer blows, sparks and the mark in big gold figures over
 * the screen. It takes no taps, so the next set can be logged through it.
 */
export function RecordBurst({ burst, onEnd }: { burst: Burst | null; onEnd: () => void }) {
  const id = burst?.id
  useEffect(() => {
    if (!id) return
    playSound('record')
    const t = window.setTimeout(onEnd, SHOWN_MS)
    return () => window.clearTimeout(t)
  }, [id, onEnd])
  if (!burst) return null
  return createPortal(
    <div
      key={burst.id}
      role="status"
      className="record-veil pointer-events-none fixed inset-0 z-[85] flex flex-col items-center justify-center px-6 text-center"
    >
      <Sparks burst={burst.id} y={0.5} blows={BLOWS} />
      <span className="record-stamp relative">
        <span className="spec block text-gold-light">{burst.title}</span>
        <span className="readout block text-[clamp(64px,22vw,120px)] font-bold leading-[0.95] text-gold">
          {burst.value}
        </span>
        <span className="mt-3 block text-[15px] font-medium text-ink">{burst.exercise}</span>
      </span>
    </div>,
    document.body,
  )
}
