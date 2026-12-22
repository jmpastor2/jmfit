import { buzz, playSound, unlockAudio } from '@/lib/sound'

/** «60 kg × 8–10 · RIR 2» as it is said: «60 kilos, de 8 a 10». */
export const spoken = (target: string) =>
  target
    .replace(/ · RIR.*$/, '')
    .replace(/\s*kg × /, ' kilos, ')
    .replace(/(\d+)–(\d+)/, 'de $1 a $2')
    .replace(/ s$/, ' segundos')

/** Plays the end of a rest as it will sound, from a button in Ajustes. */
export function testAlert() {
  unlockAudio()
  playSound('tick', 0.05)
  playSound('tick', 1.05)
  playSound('tick', 2.05)
  playSound('go', 3.05)
  buzz([260, 90, 260, 90, 420])
}
