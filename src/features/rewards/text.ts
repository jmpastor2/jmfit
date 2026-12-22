import { MUSCLE_LABEL } from '@/content/exercises'
import { formatNumber } from '@/domain/training'
import { formatInt } from '@/features/train/history'
import type { ChallengeState, XpEntry } from './rewards'

/** What a challenge asks for: «6 series de espalda». */
export function challengeText(c: ChallengeState): string {
  switch (c.kind) {
    case 'sessions':
      return `${c.target} sesiones`
    case 'tonnage':
      return `Levantar ${c.target} toneladas`
    case 'muscle':
      return `${c.target} series de ${MUSCLE_LABEL[c.muscle!].toLowerCase()}`
    case 'records':
      return `Batir ${c.target} marcas`
    case 'new':
      return 'Probar un ejercicio nuevo'
    case 'dynamic':
      return 'Hacer un dinámico'
    case 'minis':
      return `${c.target} series extra (drop, rest-pause o myo)`
  }
}

/** «4 de 6», «12,4 de 20 t». */
export const challengeProgress = (c: ChallengeState) =>
  `${formatNumber(Math.min(c.value, c.target), 1)} de ${c.target}${c.kind === 'tonnage' ? ' t' : ''}`

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function entryText(e: XpEntry): string {
  switch (e.kind) {
    case 'session':
      return 'Sesión terminada'
    case 'sets':
      return plural(e.count, 'serie', 'series')
    case 'records':
      return plural(e.count, 'ejercicio con récord', 'ejercicios con récord')
    case 'week':
      return `${e.count}.ª sesión de la semana`
    case 'challenge':
      return 'Reto de la semana'
  }
}

export const bigNumber = (n: number) => (Number.isInteger(n) ? formatInt(n) : formatNumber(n, 1))
