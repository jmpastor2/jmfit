/**
 * Keeps the screen on while something needs to be seen (a session, a dynamic workout): the
 * phone going dark in the middle of a set means unlocking it with sweaty hands, and iOS stops
 * the page's sound with it. The system drops the lock when the app is left; it is taken again
 * on coming back.
 */
import { useEffect } from 'react'

const KEY = 'forja.awake'

export const keepAwakeOn = () => {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export const setKeepAwake = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* private mode */
  }
}

export const canKeepAwake = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator

export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !canKeepAwake() || !keepAwakeOn()) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (gone) await next.release()
        else lock = next
      } catch {
        /* low battery: the system says no, and it is right */
      }
    }
    void take()
    document.addEventListener('visibilitychange', take)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', take)
      void lock?.release().catch(() => {})
    }
  }, [active])
}
