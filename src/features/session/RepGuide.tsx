import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/primitives'
import type { Exercise } from '@/domain/types'
import { buzz, playSound, setSoundPrefs, speak, unlockAudio } from '@/lib/sound'
import { useSoundPrefs } from '@/lib/useSoundPrefs'
import { halvesOf, repAt, savedTempo, saveTempo, TEMPOS, type TempoId } from './tempo'

const READY_SEC = 3

/**
 * Counts the reps at a steady tempo, so the head is on the muscle and not on the number: a
 * circle that shrinks and grows with the movement, a tick on each change and the count in big
 * figures. The set ends when the person says so; the reps done go to the set.
 */
export function RepGuide({
  exercise,
  target,
  onClose,
  onDone,
}: {
  exercise: Exercise
  target: { min: number; max: number }
  onClose: () => void
  onDone: (reps: number) => void
}) {
  const [tempoId, setTempoId] = useState<TempoId>(savedTempo)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const { voice } = useSoundPrefs()
  const halves = halvesOf(
    exercise.pattern,
    TEMPOS.find((t) => t.id === tempoId)!,
  )
  const at = startedAt === null ? null : repAt(elapsed - READY_SEC, halves)
  const ready = startedAt !== null && elapsed < READY_SEC

  useEffect(() => {
    if (startedAt === null) return
    // Time-based: a slow frame never makes the count fall behind.
    const t = window.setInterval(() => setElapsed((performance.now() - startedAt) / 1000), 50)
    return () => window.clearInterval(t)
  }, [startedAt])

  // One sound per change: the seconds of getting ready, down, up.
  const step =
    startedAt === null ? null : ready ? `r${Math.floor(elapsed)}` : `${at!.rep}:${at!.half}`
  const sounded = useRef<string | null>(null)
  useEffect(() => {
    if (step === null || sounded.current === step) return
    sounded.current = step
    if (step.startsWith('r')) {
      playSound('tick')
      return
    }
    const [rep, half] = step.split(':').map(Number) as [number, number]
    playSound(half === 0 ? 'down' : 'up')
    if (half === 0 && rep > 0) {
      buzz(rep === target.min ? [30, 40, 60] : 12)
      speak(String(rep))
    }
  }, [step, target.min])

  const reps = at?.rep ?? 0
  const start = () => {
    unlockAudio()
    // Said from the tap once: iOS only speaks after the page has spoken from one.
    if (voice) speak('Prepárate')
    sounded.current = null
    setElapsed(0)
    setStartedAt(performance.now())
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Contador de repeticiones"
      className="alert-in fixed inset-0 z-[80] flex flex-col bg-black px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-[max(env(safe-area-inset-top),12px)] landscape:px-10"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="spec">
            Objetivo {target.min === target.max ? target.min : `${target.min}–${target.max}`}
          </div>
          <div className="truncate font-display text-[20px] font-semibold uppercase tracking-[0.04em]">
            {exercise.name}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar sin guardar"
          className="-mr-2 grid size-12 shrink-0 place-items-center text-ink-2"
        >
          <X className="size-6" />
        </button>
      </div>

      <div className="grid min-h-0 flex-1 place-items-center">
        <div className="relative grid aspect-square w-[min(78vw,48vh)] place-items-center landscape:w-[min(56vh,40vw)]">
          <span
            key={at && !ready ? `${at.rep}:${at.half}` : 'idle'}
            aria-hidden
            className={clsx(
              'absolute inset-0 rounded-full border-2 border-gold bg-signal-soft',
              at && !ready && (halves[at.half].lowers ? 'rep-shrink' : 'rep-grow'),
            )}
            style={at ? { animationDuration: `${halves[at.half].sec}s` } : {}}
          />
          <span className="relative text-center" aria-live="off">
            <span
              className={clsx(
                'readout block text-[clamp(96px,34vw,180px)] font-semibold leading-[0.8] landscape:text-[clamp(80px,36vh,150px)]',
                reps >= target.min ? 'text-gold' : 'text-ink',
              )}
            >
              {ready ? READY_SEC - Math.floor(elapsed) : reps}
            </span>
            <span className="mt-4 block font-display text-[22px] font-semibold uppercase tracking-[0.14em] text-ink-2">
              {ready ? 'Prepárate' : at ? halves[at.half].word : 'Repeticiones'}
            </span>
          </span>
        </div>
      </div>

      <div className="mx-auto w-full max-w-md">
        {startedAt === null ? (
          <>
            <Segmented
              value={tempoId}
              onChange={(v) => {
                setTempoId(v)
                saveTempo(v)
              }}
              options={TEMPOS.map((t) => ({ value: t.id, label: t.label }))}
            />
            <p className="mb-1 mt-2 text-center text-[13px] text-muted">
              {halves[0].word} en {fmtSec(halves[0].sec)} · {halves[1].word.toLowerCase()} en{' '}
              {fmtSec(halves[1].sec)}
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={voice}
              onClick={() => setSoundPrefs({ voice: !voice })}
              className="mx-auto mb-3 flex min-h-11 items-center gap-2 text-[14px] font-medium text-ink-2"
            >
              <span
                className={clsx(
                  'grid size-5 place-items-center rounded-[4px] border text-[13px] font-bold',
                  voice ? 'border-gold bg-gold text-signal-ink' : 'border-line-strong',
                )}
                aria-hidden
              >
                {voice ? '✓' : ''}
              </span>
              Decir las repeticiones en voz alta
            </button>
            <Button block size="lg" onClick={start}>
              Empezar
            </Button>
          </>
        ) : (
          <Button block size="lg" disabled={ready} onClick={() => onDone(reps)}>
            {ready ? 'Colócate' : reps ? `Parar en ${reps}` : 'Parar'}
          </Button>
        )}
      </div>
    </div>,
    document.body,
  )
}

const fmtSec = (s: number) => `${String(s).replace('.', ',')} s`
