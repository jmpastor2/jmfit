/**
 * Every sound of the app, made on the spot with Web Audio (no files to load, works offline).
 *
 * They have to be heard over a gym: the notes sit between 1 and 3 kHz, where the ear is most
 * sensitive and a phone speaker is loudest, with harmonics on top, through a compressor that
 * lets them play near full scale without distorting.
 *
 * What the person chose is kept on the device, not in the account: how loud, the voice and
 * whether to play in silent mode depend on the phone and the headphones at hand.
 */

export interface SoundPrefs {
  /** 0–1. */
  volume: number
  /** 3, 2, 1 before a rest or an interval ends. */
  countdown: boolean
  /** Reads out the next set and the reps. */
  voice: boolean
  /**
   * Plays with the iPhone's silent switch on. The browser can only do it by taking the audio
   * for itself, which may pause the music: off unless asked for.
   */
  overSilent: boolean
  /** Covers the screen with the next set when a rest ends. */
  fullScreen: boolean
}

export const DEFAULT_SOUND: SoundPrefs = {
  volume: 1,
  countdown: true,
  voice: false,
  overSilent: false,
  fullScreen: true,
}

const KEY = 'forja.sound'
const listeners = new Set<() => void>()

function load(): SoundPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULT_SOUND, ...(JSON.parse(raw) as Partial<SoundPrefs>) } : DEFAULT_SOUND
  } catch {
    return DEFAULT_SOUND
  }
}

let prefs = load()

export const soundPrefs = () => prefs

export function setSoundPrefs(patch: Partial<SoundPrefs>) {
  prefs = { ...prefs, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* private mode: it lasts until the page closes */
  }
  if (master) master.gain.value = prefs.volume
  applyAudioSession()
  listeners.forEach((l) => l())
}

export function onSoundPrefs(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

let ctx: AudioContext | null = null
/** Where every note goes in: the compressor. */
let input: AudioNode | null = null
let master: GainNode | null = null

/** Safari's audio session: «playback» ignores the silent switch, «auto» obeys it. */
function applyAudioSession() {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (!session) return
  try {
    session.type = prefs.overSilent ? 'playback' : 'auto'
  } catch {
    /* a type this version does not know: it stays as it was */
  }
}

/** iOS only lets a page play sound after a tap: call it from one («Serie hecha», «Empezar»). */
export function unlockAudio() {
  try {
    if (!ctx) {
      applyAudioSession()
      ctx = new AudioContext()
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -10
      comp.knee.value = 6
      comp.ratio.value = 12
      comp.attack.value = 0.002
      comp.release.value = 0.12
      master = ctx.createGain()
      master.gain.value = prefs.volume
      comp.connect(master).connect(ctx.destination)
      input = comp
    }
    // «interrupted» is Safari's word for a call or another app having taken the audio.
    if (ctx.state !== 'running') void ctx.resume()
  } catch {
    ctx = null
    master = null
  }
}

interface Note {
  /** Seconds after the start. */
  at: number
  freq: number
  /** Seconds until it has died away. */
  len: number
  gain?: number
  type?: OscillatorType
  /** Slides to this frequency. */
  to?: number
}

function play(notes: readonly Note[], startIn = 0): () => void {
  if (!ctx || !input || prefs.volume <= 0) return () => {}
  const t0 = ctx.currentTime + Math.max(0, startIn)
  const nodes: OscillatorNode[] = []
  for (const n of notes) {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = n.type ?? 'triangle'
    osc.frequency.setValueAtTime(n.freq, t0 + n.at)
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.len)
    const peak = n.gain ?? 0.9
    env.gain.setValueAtTime(0.0001, t0 + n.at)
    env.gain.exponentialRampToValueAtTime(peak, t0 + n.at + 0.006)
    env.gain.exponentialRampToValueAtTime(peak * 0.6, t0 + n.at + n.len * 0.35)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len)
    osc.connect(env).connect(input)
    osc.start(t0 + n.at)
    osc.stop(t0 + n.at + n.len + 0.02)
    nodes.push(osc)
  }
  return () => {
    for (const o of nodes) {
      try {
        o.stop()
      } catch {
        /* already over */
      }
    }
  }
}

/** Two waves a hair apart at each step: brighter and louder than one, without being harsh. */
const chord = (at: number, freq: number, len: number, gain = 0.85): Note[] => [
  { at, freq, len, gain, type: 'square' },
  { at, freq: freq * 2.01, len: len * 0.8, gain: gain * 0.5, type: 'triangle' },
]

/** Struck metal: partials that are not multiples of each other, like an anvil. */
const anvil = (at: number, base: number, gain = 0.9): Note[] =>
  [1, 1.51, 2.32, 2.93, 4.07].map((m, i) => ({
    at,
    freq: base * m,
    len: 1.1 - i * 0.17,
    gain: gain / (1 + i * 0.55),
    type: i % 2 ? ('sine' as const) : ('triangle' as const),
  }))

const PALETTE = {
  /** One second of a countdown. */
  tick: chord(0, 1050, 0.13, 0.7),
  /** Rest over, work starts. */
  go: [...chord(0, 1400, 0.16), ...chord(0.17, 1400, 0.16), ...chord(0.34, 2100, 0.5, 1)],
  /** Work interval over. */
  stop: [...chord(0, 1500, 0.2), ...chord(0.2, 1000, 0.42)],
  /** Halfway. */
  half: chord(0, 1250, 0.3, 0.7),
  /** One rep of the guided count: down and up. */
  down: [{ at: 0, freq: 880, len: 0.09, gain: 0.55 }],
  up: [{ at: 0, freq: 1320, len: 0.09, gain: 0.65 }],
  /** A round done: one hammer blow. */
  strike: anvil(0, 880, 0.8),
  /** A record: two hammer blows and the ring. */
  record: [...anvil(0, 720, 0.8), ...anvil(0.26, 960, 1)],
  /** A medal, a level, the end of a dynamic workout. */
  reward: [
    ...chord(0, 1047, 0.2, 0.6),
    ...chord(0.13, 1319, 0.2, 0.6),
    ...chord(0.26, 1568, 0.2, 0.6),
    ...anvil(0.4, 1047, 0.9),
  ],
} satisfies Record<string, Note[]>

export type SoundName = keyof typeof PALETTE

/** Plays a sound now, or in `startIn` seconds. Returns how to cancel it. */
export const playSound = (name: SoundName, startIn = 0) => play(PALETTE[name], startIn)

/**
 * 3, 2, 1 and the final sound, scheduled on the audio clock so they fall on the exact second
 * even when the page is busy. Returns how to cancel what has not sounded yet.
 */
export function scheduleCountdown(endsAt: number, end: SoundName | null): () => void {
  if (!ctx) return () => {}
  const left = (endsAt - Date.now()) / 1000
  if (left <= 0) return () => {}
  const cancels: (() => void)[] = []
  if (prefs.countdown)
    for (const s of [3, 2, 1]) if (left > s) cancels.push(playSound('tick', left - s))
  if (end) cancels.push(playSound(end, left))
  return () => cancels.forEach((c) => c())
}

/** Vibration where the phone has it (Android); iPhones have none for web apps. */
export const buzz = (pattern: number | number[]) => navigator.vibrate?.(pattern)

let voice: SpeechSynthesisVoice | null | undefined

/** Reads a short phrase in Spanish, when the voice is on. */
export function speak(text: string, force = false) {
  if ((!prefs.voice && !force) || typeof speechSynthesis === 'undefined') return
  if (voice === undefined) {
    const all = speechSynthesis.getVoices()
    if (all.length)
      voice =
        all.find((v) => v.lang === 'es-ES' && v.localService) ??
        all.find((v) => v.lang.startsWith('es')) ??
        null
  }
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'es-ES'
  if (voice) u.voice = voice
  u.volume = Math.max(0.2, prefs.volume)
  u.rate = 1.08
  // The latest thing said is the one that matters: a queue would talk about the past.
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}
