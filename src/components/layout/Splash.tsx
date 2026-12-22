import { BrandHero } from '@/components/brand/Brand'
import { Button } from '../ui/Button'

export function Splash({ error }: { error?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="flex flex-col items-center gap-4 text-center">
        {/* The slats glow in turn while it loads: no spinner needed. */}
        <div {...(error ? null : { role: 'status', 'aria-label': 'Cargando' })}>
          <BrandHero motion={error ? undefined : 'loading'} />
        </div>
        {error && (
          <>
            <p className="max-w-xs text-[13px] text-danger">{error}</p>
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Reintentar
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
