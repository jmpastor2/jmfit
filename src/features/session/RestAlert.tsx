import { useEffect, useRef, useState } from 'react'
import { buzz, scheduleCountdown, soundPrefs, speak, unlockAudio } from '@/lib/sound'
import { useSoundPrefs } from '@/lib/useSoundPrefs'
import { spoken } from './restSound'
import { useRest, type RestState } from './restTimer'

/** How long the alert stays when nobody touches the phone. */
const SHOWN_MS = 8000
/** A rest that ended longer ago than this (the app was closed) is not announced. */
const FRESH_MS = 5000
/** The alert comes up under a thumb that was about to tap something: that tap is not for it. */
const DEAF_MS = 350

/**
 * The end of a rest, wherever in the app: 3-2-1 and a sound that cuts through the gym,
 * vibration, the next set read out (if the voice is on) and the whole screen saying what to do.
 */
export function RestAlert({ sound }: { sound: boolean }) {
  const { rest } = useRest()
  const { countdown } = useSoundPrefs()
  const [shown, setShown] = useState<RestState | null>(null)
  const endsAt = rest?.endsAt

  // On the audio clock from the start of the rest: exact, and the page need not be awake.
  useEffect(() => {
    if (!endsAt || !sound) return
    let cancel = scheduleCountdown(endsAt, 'go')
    // iOS stops the audio clock with the app in the background: set it right on coming back.
    const back = () => {
      if (document.visibilityState !== 'visible') return
      cancel()
      unlockAudio()
      cancel = scheduleCountdown(endsAt, 'go')
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      // What is sounding at the very end is let finish.
      if (Date.now() < endsAt) cancel()
    }
  }, [endsAt, sound, countdown])

  useEffect(() => {
    if (!rest) return
    const wait = rest.endsAt - Date.now()
    if (wait < -FRESH_MS) return
    const announce = () => {
      if (Date.now() - rest.endsAt > FRESH_MS) return
      buzz([260, 90, 260, 90, 420])
      if (rest.next) speak(`${rest.next.title}. ${spoken(rest.next.target)}`)
      // Typing a weight, or with a sheet open, the screen is in use: the panel and the sound do.
      const busy =
        document.querySelector('dialog[open]') ||
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      // The few seconds inside a set (rest-pause, myo) go by with the phone in the hand.
      const short = rest.totalSec <= 20
      if (soundPrefs().fullScreen && !busy && !short && document.visibilityState === 'visible')
        setShown(rest)
    }
    const t = window.setTimeout(announce, Math.max(0, wait))
    return () => window.clearTimeout(t)
  }, [rest])

  // The next set was logged, or the rest dismissed: nothing left to announce.
  const active = shown && rest?.endsAt === shown.endsAt ? shown : null
  if (!active) return null
  return <Announcement key={active.endsAt} rest={active} onClose={() => setShown(null)} />
}

function Announcement({ rest, onClose }: { rest: RestState; onClose: () => void }) {
  const [born] = useState(() => performance.now())
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const t = window.setTimeout(onClose, SHOWN_MS)
    return () => window.clearTimeout(t)
  }, [onClose])
  useEffect(() => close.current?.focus({ preventScroll: true }), [])
  return (
    <button
      ref={close}
      type="button"
      onClick={() => {
        if (performance.now() - born > DEAF_MS) onClose()
      }}
      className="alert-in fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-gold px-6 text-center text-signal-ink outline-none"
    >
      <span role="alert" className="contents">
        <span className="font-display text-[20px] font-semibold uppercase tracking-[0.14em]">
          {rest.next?.title ?? 'Descanso terminado'}
        </span>
        {/* Upright, one word under the other as big as they fit; on its side, in a row. */}
        <span className="alert-word flex flex-col font-display text-[clamp(96px,40vw,210px)] font-bold uppercase leading-[0.84] tracking-[0.01em] landscape:flex-row landscape:gap-[0.22em] landscape:text-[clamp(64px,26vh,140px)]">
          <span>Dale</span> <span>Kone</span>
        </span>
        {rest.next && (
          <span className="readout text-[clamp(28px,9vw,44px)] font-semibold leading-tight">
            {rest.next.target}
          </span>
        )}
        <span className="max-w-xs text-[15px] font-medium">{rest.label}</span>
      </span>
      <span className="mt-6 text-[13px] font-medium opacity-70">Toca para seguir</span>
    </button>
  )
}
