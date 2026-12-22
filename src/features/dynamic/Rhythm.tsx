import { clsx } from 'clsx'
import type { DynamicFormat } from '@/domain/types'

/**
 * How each format feels, drawn as bars: long work and a breath, bursts, minutes that start
 * full and end resting, one long block, steps that go down.
 */
const SHAPE: Record<
  DynamicFormat,
  readonly (readonly [width: number, height: number, on: boolean])[]
> = {
  circuit: [
    [7, 1, true],
    [3, 0.25, false],
    [7, 1, true],
    [3, 0.25, false],
    [7, 1, true],
    [3, 0.25, false],
  ],
  tabata: Array.from({ length: 8 }, (_, i) => [2.6, i % 2 ? 0.75 : 1, true] as const),
  emom: [
    [5, 1, true],
    [4, 0.25, false],
    [5, 1, true],
    [4, 0.25, false],
    [5, 1, true],
    [4, 0.25, false],
  ],
  amrap: [[32, 1, true]],
  ladder: [1, 0.86, 0.72, 0.58, 0.44, 0.3, 0.16].map((h) => [3.4, h, true] as const),
}

export function Rhythm({ format, on = true }: { format: DynamicFormat; on?: boolean }) {
  return (
    <span aria-hidden className="flex h-6 w-11 shrink-0 items-end gap-[2px]">
      {SHAPE[format].map(([w, h, work], i) => (
        <span
          key={i}
          className={clsx(
            'rounded-[1px] transition-colors duration-200',
            work ? (on ? 'bg-gold' : 'bg-muted') : 'bg-line-strong',
          )}
          style={{ flex: w, height: `${h * 100}%` }}
        />
      ))}
    </span>
  )
}
