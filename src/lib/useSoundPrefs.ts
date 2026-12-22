import { useSyncExternalStore } from 'react'
import { onSoundPrefs, soundPrefs } from './sound'

export const useSoundPrefs = () => useSyncExternalStore(onSoundPrefs, soundPrefs)
