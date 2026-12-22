import { Volume2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Segmented, ToggleRow } from '@/components/ui/primitives'
import { testAlert } from '@/features/session/restSound'
import { setSoundPrefs, speak, unlockAudio } from '@/lib/sound'
import { useSoundPrefs } from '@/lib/useSoundPrefs'
import { canKeepAwake, keepAwakeOn, setKeepAwake } from '@/lib/wakeLock'

const VOLUMES = { low: 0.35, mid: 0.65, high: 1 } as const
type VolumeId = keyof typeof VOLUMES
const volumeId = (v: number): VolumeId => (v < 0.5 ? 'low' : v < 0.85 ? 'mid' : 'high')

/** Only Safari lets a page say how its sound stands next to the silent switch and the music. */
const hasAudioSession = 'audioSession' in navigator

/** How the app sounds and shows its alerts. Kept on this device, and in force at once. */
export function SoundSettings({ on, onToggle }: { on: boolean; onToggle: (v: boolean) => void }) {
  const prefs = useSoundPrefs()
  const [awake, setAwake] = useState(keepAwakeOn)
  return (
    <>
      <ToggleRow
        checked={on}
        onChange={onToggle}
        label="Sonido al acabar el descanso"
        hint="Un golpe de campana hecho para oírse por encima de la música de la sala."
      />
      {on && (
        <>
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-ink-2">Volumen</div>
            <Segmented
              value={volumeId(prefs.volume)}
              onChange={(v) => {
                setSoundPrefs({ volume: VOLUMES[v] })
                testAlert()
              }}
              options={[
                { value: 'low', label: 'Bajo' },
                { value: 'mid', label: 'Medio' },
                { value: 'high', label: 'Alto' },
              ]}
            />
          </div>
          <ToggleRow
            checked={prefs.countdown}
            onChange={(countdown) => setSoundPrefs({ countdown })}
            label="Cuenta atrás: 3, 2, 1"
            hint="Tres toques antes de que acabe."
          />
          {hasAudioSession && (
            <ToggleRow
              checked={prefs.overSilent}
              onChange={(overSilent) => setSoundPrefs({ overSilent })}
              label="Sonar en modo silencio"
              hint="Suena aunque el iPhone esté en silencio. Puede parar la música que tengas puesta."
            />
          )}
        </>
      )}
      {'speechSynthesis' in window && (
        <ToggleRow
          checked={prefs.voice}
          onChange={(voice) => {
            setSoundPrefs({ voice })
            if (voice) {
              unlockAudio()
              speak('Siguiente: 60 kilos, de 8 a 10', true)
            }
          }}
          label="Voz"
          hint="Dice la serie que toca, el siguiente ejercicio y las repeticiones."
        />
      )}
      <ToggleRow
        checked={prefs.fullScreen}
        onChange={(fullScreen) => setSoundPrefs({ fullScreen })}
        label="Aviso a pantalla completa"
        hint="Al acabar el descanso, la serie que toca llena la pantalla en dorado."
      />
      {canKeepAwake() && (
        <ToggleRow
          checked={awake}
          onChange={(v) => {
            setKeepAwake(v)
            setAwake(v)
          }}
          label="Pantalla encendida al entrenar"
          hint="El móvil no se bloquea solo durante la sesión. Gasta algo más de batería."
        />
      )}
      {on && (
        <Button
          variant="secondary"
          block
          leading={<Volume2 className="size-4" />}
          onClick={testAlert}
        >
          Probar el aviso
        </Button>
      )}
    </>
  )
}
