/**
 * Sparks off an anvil: gold streaks that fly out from a point, fall and die. For what is worth
 * it (a record, a level, the end of a dynamic workout), never as decoration. One canvas over
 * the screen that takes no taps and stops drawing when the last spark is out.
 */
import { useEffect, useRef } from 'react'
import { reducedMotion } from './motion'

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  /** Seconds lived, and to live. */
  t: number
  life: number
  width: number
  color: string
}

/** Hot to cold, as metal cools. */
const HEAT = ['#fff6dc', '#f3dca6', '#e4c98f', '#c9a55c']
const GRAVITY = 1500

export interface SparksProps {
  /** A new value fires a new burst; null draws nothing. */
  burst: number | string | null
  /** Where from, as fractions of the screen. */
  x?: number
  y?: number
  /** Sparks per blow. */
  count?: number
  /** Seconds of each hammer blow after the burst starts. */
  blows?: readonly number[]
}

const ONE = [0] as const

export function Sparks({ burst, x = 0.5, y = 0.5, count = 46, blows = ONE }: SparksProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d')
    if (burst == null || !canvas || !g || reducedMotion()) return
    // Two pixels per point is plenty for a streak, whatever the screen has.
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    g.scale(dpr, dpr)
    g.lineCap = 'round'

    const sparks: Spark[] = []
    const pending = [...blows]
    const strike = () => {
      for (let i = 0; i < count; i++) {
        // A fan upwards, denser near the horizontal, like steel under a hammer.
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25
        const v = 260 + Math.random() ** 1.6 * 900
        sparks.push({
          x: x * w,
          y: y * h,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          t: 0,
          life: 0.45 + Math.random() * 0.75,
          width: 0.8 + Math.random() * 1.6,
          color: HEAT[Math.floor(Math.random() * HEAT.length)]!,
        })
      }
    }

    let frame = 0
    let last = performance.now()
    const t0 = last
    const draw = (now: number) => {
      // A dropped frame must not send them across the screen in one step.
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      while (pending.length && now - t0 >= pending[0]! * 1000) {
        pending.shift()
        strike()
      }
      g.clearRect(0, 0, w, h)
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!
        s.t += dt
        if (s.t >= s.life) {
          sparks.splice(i, 1)
          continue
        }
        s.vy += GRAVITY * dt
        s.vx *= 1 - 1.6 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        g.globalAlpha = 1 - (s.t / s.life) ** 2
        g.strokeStyle = s.color
        g.lineWidth = s.width
        g.beginPath()
        g.moveTo(s.x, s.y)
        g.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022)
        g.stroke()
      }
      if (sparks.length || pending.length) frame = requestAnimationFrame(draw)
      else g.clearRect(0, 0, w, h)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [burst, x, y, count, blows])
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
}
