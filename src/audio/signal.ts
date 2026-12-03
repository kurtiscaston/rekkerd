/**
 * The "signal" is what the room lights listen to. Each frame it holds a few
 * smoothed bands plus a beat envelope.
 *
 * It can be fed from a real AnalyserNode (the demo synth, or the microphone),
 * or synthesised from tempo + playback position when real audio isn't
 * available (Spotify streams are DRM-protected, so the browser can't analyse
 * them).
 */
import type { Profile } from '../genre'

export interface Frame {
  /** 0..1 smoothed band energies. */
  bass: number
  mid: number
  high: number
  level: number
  /** 0..1 envelope that jumps to 1 on each beat and decays. */
  beat: number
  /** Increments on every detected/synthesised beat. */
  beatCount: number
  /** Seconds of "music time" — advances only while playing. */
  t: number
  /** 0..1, how far into "party mode" the room is (eases in/out on play/pause). */
  dim: number
}

export const frame: Frame = { bass: 0, mid: 0, high: 0, level: 0, beat: 0, beatCount: 0, t: 0, dim: 0 }

type Mode = { kind: 'analyser'; node: AnalyserNode } | { kind: 'procedural' }

let mode: Mode = { kind: 'procedural' }
let buf: Uint8Array<ArrayBuffer> | null = null
let bassAvg = 0
let lastBeatAt = -1
let procPhase = 0

export function setAnalyser(node: AnalyserNode | null) {
  mode = node ? { kind: 'analyser', node } : { kind: 'procedural' }
  buf = node ? new Uint8Array(node.frequencyBinCount) : null
}

export function isAnalysing() {
  return mode.kind === 'analyser'
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Cheap smooth pseudo-random noise, deterministic in t. */
function noise(t: number, seed: number) {
  return (
    Math.sin(t * 1.3 + seed) * 0.5 +
    Math.sin(t * 2.7 + seed * 1.7) * 0.3 +
    Math.sin(t * 5.1 + seed * 3.1) * 0.2
  ) * 0.5 + 0.5
}

/**
 * Advance the signal. `playing` gates everything; `positionSec` lets the
 * procedural generator stay phase-locked with the real playback position.
 */
export function updateSignal(dt: number, playing: boolean, profile: Profile, positionSec: number | null) {
  const f = frame
  f.dim = lerp(f.dim, playing ? 1 : 0, 1 - Math.exp(-dt * (playing ? 1.2 : 2.2)))
  if (playing) f.t += dt

  let bass = 0
  let mid = 0
  let high = 0
  let beatNow = false

  if (!playing) {
    // fall through: everything decays to zero
  } else if (mode.kind === 'analyser' && buf) {
    const node = mode.node
    node.getByteFrequencyData(buf)
    const n = buf.length
    // Bin width = sampleRate / fftSize. Pick bands by frequency.
    const hz = node.context.sampleRate / (n * 2)
    const band = (lo: number, hi: number) => {
      const a = Math.max(1, Math.floor(lo / hz))
      const b = Math.min(n - 1, Math.ceil(hi / hz))
      let s = 0
      for (let i = a; i <= b; i++) s += buf![i]
      return s / ((b - a + 1) * 255)
    }
    bass = band(30, 150)
    mid = band(250, 2000)
    high = band(4000, 12000)
    // Simple onset detector on the bass band.
    bassAvg = lerp(bassAvg, bass, 1 - Math.exp(-dt * 3))
    const minGap = 60 / 200
    if (bass > bassAvg * 1.25 + 0.04 && f.t - lastBeatAt > minGap) {
      beatNow = true
      lastBeatAt = f.t
    }
    // Gentle gain so quiet sources still move the lights.
    bass = Math.min(1, bass * 1.4)
    mid = Math.min(1, mid * 1.8)
    high = Math.min(1, high * 2.5)
  } else {
    // Procedural: lock beats to playback position when we have it.
    const spb = 60 / profile.bpm
    const pos = positionSec ?? f.t
    const phase = pos / spb
    if (Math.floor(phase) !== Math.floor(procPhase) && phase > procPhase) beatNow = true
    procPhase = phase
    const frac = phase - Math.floor(phase)
    const e = profile.energy
    const kick = Math.exp(-frac * 7)
    const swell = noise(pos * 0.25, 1.3)
    bass = (0.25 + 0.75 * kick) * (0.35 + 0.65 * e) * (0.7 + 0.3 * swell)
    mid = (0.3 + 0.5 * noise(pos * 0.9, 4.2)) * (0.4 + 0.6 * swell)
    // Off-beat hats.
    const off = Math.exp(-Math.abs(frac - 0.5) * 12)
    high = (0.15 + 0.6 * off * e) * noise(pos * 2.3, 7.7)
  }

  const k = 1 - Math.exp(-dt * 14)
  f.bass = lerp(f.bass, bass, k)
  f.mid = lerp(f.mid, mid, 1 - Math.exp(-dt * 8))
  f.high = lerp(f.high, high, 1 - Math.exp(-dt * 18))
  f.level = (f.bass + f.mid + f.high) / 3
  if (beatNow) {
    f.beat = 1
    f.beatCount++
  } else {
    f.beat *= Math.exp(-dt * 6)
  }
}
