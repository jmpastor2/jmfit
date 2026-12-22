import { TriangleAlert } from 'lucide-react'
import { useRouteError } from 'react-router-dom'
import { Button } from '../ui/Button'

/** A screen that broke while drawing, in its place: what is safe, and the two ways out. */
export function ScreenError() {
  const error = useRouteError()
  return (
    <div role="alert" className="grid min-h-[70dvh] place-items-center text-center">
      <div className="flex max-w-xs flex-col items-center gap-3">
        <TriangleAlert className="size-8 text-warn" aria-hidden />
        <h1 className="font-display text-[26px] font-semibold uppercase leading-tight tracking-[0.05em]">
          Esta pantalla ha fallado
        </h1>
        <p className="text-[14px] leading-snug text-ink-2">
          Lo que tienes guardado está a salvo. Vuelve a cargarla; si se repite, prueba desde Hoy.
        </p>
        <Button onClick={() => window.location.reload()}>Volver a cargar</Button>
        {/* A plain address change: the router itself may be what is stuck. */}
        <a
          href="#/"
          onClick={() => setTimeout(() => window.location.reload())}
          className="tap-link text-[13.5px] font-semibold text-signal"
        >
          Ir a Hoy
        </a>
        <p className="break-words text-[11.5px] text-muted">
          {error instanceof Error ? error.message : String(error)}
        </p>
      </div>
    </div>
  )
}
