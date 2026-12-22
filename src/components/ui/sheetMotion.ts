/**
 * The two moves a sheet makes besides coming in: following the finger down, and leaving.
 * Both write straight to the DOM: nothing re-renders while the sheet moves.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const LEAVE_MS = 260
const EASE_OUT = 'cubic-bezier(0.32, 0.72, 0, 1)'
/** Let go past this much of the way down, or this fast (px/ms), and the sheet closes. */
const CLOSE_AT = 0.28
const FLICK = 0.55
/** A finger that moves less than this is a tap on the header, not a drag. */
const SLOP = 6

/** A sheet closes when let go far enough down, or when flicked down. */
export const closesOnRelease = (dy: number, height: number, velocity: number) =>
  velocity > FLICK || (dy > height * CLOSE_AT && velocity > -0.1)

const stillWanted = () =>
  typeof Element !== 'undefined' &&
  typeof Element.prototype.animate === 'function' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true

/**
 * Lets the sheet slide away. Whoever closes it (its cross, a save, the parent dropping it) just
 * stops rendering it, all at once; the nodes React has let go of are borrowed for a moment, put
 * where they were and slid out from there, so every way of closing leaves the same way. What
 * is on screen by then is a picture: it takes no focus and no taps.
 */
function slideAway(frame: HTMLElement, panel: HTMLElement, scrolled: number) {
  const ghost = document.createElement('div')
  ghost.className = 'sheet-ghost'
  ghost.inert = true
  // Over any sheet left open underneath, which is in the top layer.
  if ('popover' in ghost) ghost.popover = 'manual'
  ghost.append(frame)
  document.body.append(ghost)
  ghost.showPopover?.()
  const scroller = ghost.querySelector('[data-sheet-body]')
  if (scroller) scroller.scrollTop = scrolled
  const from = panel.style.transform || 'none'
  panel.style.transition = 'none'
  const timing = { duration: LEAVE_MS, easing: EASE_OUT, fill: 'forwards' } as const
  ghost.animate(
    [{ backgroundColor: 'rgb(0 0 0 / 0.65)' }, { backgroundColor: 'transparent' }],
    timing,
  )
  panel
    .animate([{ transform: from }, { transform: 'translateY(100%)' }], timing)
    .finished.catch(() => undefined)
    .then(() => ghost.remove())
}

/** Slides the panel away whenever `open` turns false or the sheet is dropped while open. */
export function useSlideAway(open: boolean, frameRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!open || !frame) return
    const panel = frame.querySelector<HTMLElement>('[role="document"]')
    const body = frame.querySelector<HTMLElement>('[data-sheet-body]')
    // Read while it is still in the page: a node taken out forgets how far it was scrolled.
    let scrolled = 0
    const onScroll = () => (scrolled = body?.scrollTop ?? 0)
    body?.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      body?.removeEventListener('scroll', onScroll)
      if (!panel || !panel.dataset.entered || !stillWanted()) return
      // Once React is done with this commit the nodes are out of the page. Strict Mode runs
      // this cleanup without removing them: then there is nothing to slide away.
      queueMicrotask(() => {
        if (!frame.isConnected) slideAway(frame, panel, scrolled)
      })
    }
  }, [open, frameRef])
}

/**
 * The sheet follows a finger dragging its header down, and closes when let go far enough or
 * flicked. Dragging up only gives a little: it has nowhere to go. Returns the handler for the
 * header's `onPointerDown`.
 */
export function useDragToClose(panelRef: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  return useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const panel = panelRef.current
      if (!panel || e.button !== 0 || (e.target as Element).closest('button, a, input')) return
      const handle = e.currentTarget
      const id = e.pointerId
      const y0 = e.clientY
      const height = panel.offsetHeight
      let dy = 0
      let dragging = false
      let last = { y: y0, t: e.timeStamp }
      let velocity = 0

      const move = (m: PointerEvent) => {
        if (m.pointerId !== id) return
        dy = m.clientY - y0
        if (!dragging) {
          if (Math.abs(dy) < SLOP) return
          dragging = true
          handle.setPointerCapture?.(id)
          panel.style.transition = 'none'
        }
        const dt = m.timeStamp - last.t
        if (dt > 0) velocity = 0.7 * ((m.clientY - last.y) / dt) + 0.3 * velocity
        last = { y: m.clientY, t: m.timeStamp }
        panel.style.transform = `translateY(${dy > 0 ? dy : -Math.sqrt(-dy)}px)`
        panel.closest('dialog')?.style.setProperty('--dim', String(1 - Math.max(0, dy) / height))
      }
      const settle = () => {
        // Back to its place on the sheet's own transition.
        panel.style.transition = ''
        panel.style.transform = ''
        panel.closest('dialog')?.style.removeProperty('--dim')
      }
      const end = (m: PointerEvent) => {
        if (m.pointerId !== id) return
        stop.current?.()
        if (!dragging) return
        // Held still before letting go: that is not a flick.
        if (m.timeStamp - last.t > 80) velocity = 0
        if (m.type === 'pointerup' && closesOnRelease(dy, height, velocity)) close.current()
        // Asked to close and still here (a confirmation, a form that will not go): settle.
        requestAnimationFrame(() => panel.closest('dialog') && settle())
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
      stop.current = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
        stop.current = null
      }
    },
    [panelRef],
  )
}
