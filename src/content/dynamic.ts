/**
 * What the dynamic workouts are made of: moves that can be done fast and safely when tired, so
 * no heavy bars and nothing with a long set-up. Reps are what a trained person does in about
 * half a minute at a pace they can repeat.
 */

export type DynamicZone = 'upper' | 'lower' | 'core' | 'cardio' | 'full'
/** What it takes: nothing, a pair of dumbbells or a kettlebell, or the gym floor. */
export type DynamicGear = 'none' | 'free' | 'gym'

export interface DynamicMove {
  exerciseId: string
  zone: DynamicZone
  gear: DynamicGear
  /** 1 anyone, 2 trained, 3 hard on the lungs or the joints. */
  demand: 1 | 2 | 3
  /** Reps per go; absent in the ones held or done by time. */
  reps?: number
}

export const DYNAMIC_MOVES: readonly DynamicMove[] = [
  /* No equipment */
  { exerciseId: 'push-up', zone: 'upper', gear: 'none', demand: 1, reps: 12 },
  { exerciseId: 'diamond-push-up', zone: 'upper', gear: 'none', demand: 2, reps: 8 },
  { exerciseId: 'pike-push-up', zone: 'upper', gear: 'none', demand: 2, reps: 8 },
  { exerciseId: 'plank-shoulder-tap', zone: 'core', gear: 'none', demand: 1, reps: 20 },
  { exerciseId: 'inchworm', zone: 'full', gear: 'none', demand: 1, reps: 6 },
  { exerciseId: 'bear-crawl', zone: 'full', gear: 'none', demand: 2 },
  { exerciseId: 'burpee', zone: 'full', gear: 'none', demand: 3, reps: 8 },
  { exerciseId: 'air-squat', zone: 'lower', gear: 'none', demand: 1, reps: 18 },
  { exerciseId: 'reverse-lunge', zone: 'lower', gear: 'none', demand: 1, reps: 14 },
  { exerciseId: 'glute-bridge', zone: 'lower', gear: 'none', demand: 1, reps: 16 },
  { exerciseId: 'wall-sit', zone: 'lower', gear: 'none', demand: 1 },
  { exerciseId: 'jump-squat', zone: 'lower', gear: 'none', demand: 3, reps: 12 },
  { exerciseId: 'jumping-lunge', zone: 'lower', gear: 'none', demand: 3, reps: 12 },
  { exerciseId: 'skater-jump', zone: 'lower', gear: 'none', demand: 2, reps: 16 },
  { exerciseId: 'plank', zone: 'core', gear: 'none', demand: 1 },
  { exerciseId: 'hollow-hold', zone: 'core', gear: 'none', demand: 2 },
  { exerciseId: 'russian-twist', zone: 'core', gear: 'none', demand: 1, reps: 24 },
  { exerciseId: 'bicycle-crunch', zone: 'core', gear: 'none', demand: 1, reps: 24 },
  { exerciseId: 'v-up', zone: 'core', gear: 'none', demand: 2, reps: 12 },
  { exerciseId: 'mountain-climber', zone: 'cardio', gear: 'none', demand: 2 },
  { exerciseId: 'jumping-jack', zone: 'cardio', gear: 'none', demand: 1 },
  { exerciseId: 'high-knees', zone: 'cardio', gear: 'none', demand: 2 },

  /* Dumbbells or a kettlebell */
  { exerciseId: 'dumbbell-thruster', zone: 'full', gear: 'free', demand: 3, reps: 10 },
  { exerciseId: 'dumbbell-snatch', zone: 'full', gear: 'free', demand: 2, reps: 10 },
  { exerciseId: 'devil-press', zone: 'full', gear: 'free', demand: 3, reps: 6 },
  { exerciseId: 'renegade-row', zone: 'upper', gear: 'free', demand: 2, reps: 12 },
  { exerciseId: 'dumbbell-push-press', zone: 'upper', gear: 'free', demand: 2, reps: 10 },
  { exerciseId: 'goblet-squat', zone: 'lower', gear: 'free', demand: 1, reps: 12 },
  { exerciseId: 'kettlebell-swing', zone: 'lower', gear: 'free', demand: 2, reps: 16 },
  { exerciseId: 'kettlebell-high-pull', zone: 'full', gear: 'free', demand: 2, reps: 12 },
  { exerciseId: 'kettlebell-clean-press', zone: 'full', gear: 'free', demand: 3, reps: 8 },
  { exerciseId: 'suitcase-carry', zone: 'core', gear: 'free', demand: 1 },

  /* Gym floor */
  { exerciseId: 'inverted-row', zone: 'upper', gear: 'gym', demand: 1, reps: 10 },
  { exerciseId: 'wall-ball', zone: 'full', gear: 'gym', demand: 2, reps: 14 },
  { exerciseId: 'ball-slam', zone: 'full', gear: 'gym', demand: 2, reps: 12 },
  { exerciseId: 'box-jump', zone: 'lower', gear: 'gym', demand: 3, reps: 10 },
  { exerciseId: 'battle-ropes', zone: 'cardio', gear: 'gym', demand: 2 },
  { exerciseId: 'sled-push', zone: 'lower', gear: 'gym', demand: 3 },
  { exerciseId: 'jump-rope', zone: 'cardio', gear: 'gym', demand: 2 },
  { exerciseId: 'rowing-machine', zone: 'cardio', gear: 'gym', demand: 2 },
  { exerciseId: 'assault-bike', zone: 'cardio', gear: 'gym', demand: 3 },
  { exerciseId: 'ski-erg', zone: 'cardio', gear: 'gym', demand: 2 },
  { exerciseId: 'toes-to-bar', zone: 'core', gear: 'gym', demand: 3, reps: 8 },
]
