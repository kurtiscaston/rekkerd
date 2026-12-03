/**
 * A small generative band that lives in WebAudio. It plays something roughly
 * in the style of each genre family so the demo crate makes real sound, which
 * the visualiser can then analyse like any other audio.
 */
import type { Family } from '../genre'
import { PROFILES } from '../genre'
import { rng } from '../lib/rng'

type R = () => number

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]

interface Song {
  family: Family
  bpm: number
  root: number // midi note of the key's root (around C3)
  scale: number[]
  prog: number[] // scale degrees, one chord per bar
  swing: number
  /** random per-song choices so tracks on one album differ */
  arp: number[]
  r: R
}

export class Synth {
  readonly ctx: AudioContext
  readonly analyser: AnalyserNode
  private master: GainNode
  private bus: GainNode
  private verb: ConvolverNode
  private verbSend: GainNode
  private noiseBuf: AudioBuffer
  private crackle: AudioBufferSourceNode | null = null
  private dist: WaveShaperNode
  private timer: number | null = null
  private song: Song | null = null
  private nextStepTime = 0
  private step = 0
  private trackStart = 0
  private volume = 0.8

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'playback' })
    const ctx = this.ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.volume
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.6
    this.bus = ctx.createGain()
    this.bus.gain.value = 0.5
    this.verb = ctx.createConvolver()
    this.verb.buffer = this.impulse(2.4)
    this.verbSend = ctx.createGain()
    this.verbSend.gain.value = 0.25
    this.bus.connect(comp)
    this.bus.connect(this.verbSend)
    this.verbSend.connect(this.verb)
    this.verb.connect(comp)
    comp.connect(this.master)
    this.master.connect(this.analyser)
    this.analyser.connect(ctx.destination)

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = this.noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1

    this.dist = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      curve[i] = Math.tanh(x * 6) * 0.8
    }
    this.dist.curve = curve
    const distLp = ctx.createBiquadFilter()
    distLp.type = 'lowpass'
    distLp.frequency.value = 3200
    this.dist.connect(distLp)
    distLp.connect(this.bus)
  }

  private impulse(seconds: number) {
    const ctx = this.ctx
    const len = Math.floor(ctx.sampleRate * seconds)
    const buf = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
    }
    return buf
  }

  setVolume(v: number) {
    this.volume = v
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05)
  }

  /** Seconds into the current track. */
  get position() {
    return this.song ? Math.max(0, this.ctx.currentTime - this.trackStart) : 0
  }

  async start(family: Family, seed: number, track: number) {
    await this.ctx.resume()
    this.stopScheduler()
    const r = rng(seed * 31 + track * 7919)
    const base = PROFILES[family].bpm
    const minorish = ['metal', 'hiphop', 'electronic', 'ambient', 'punk', 'soul'].includes(family)
    const scale = r() < (minorish ? 0.8 : 0.3) ? MINOR : MAJOR
    const progs = scale === MINOR ? [[0, 5, 2, 6], [0, 3, 4, 0], [0, 6, 5, 4], [0, 0, 3, 4]] : [[0, 4, 5, 3], [0, 3, 4, 4], [0, 5, 3, 4], [1, 4, 0, 0]]
    this.song = {
      family,
      bpm: Math.round(base * (0.92 + r() * 0.16)),
      root: 45 + Math.floor(r() * 10),
      scale,
      prog: progs[Math.floor(r() * progs.length)],
      swing: family === 'jazz' ? 0.33 : family === 'hiphop' || family === 'soul' ? 0.18 : 0,
      arp: [0, 2, 4, 7, 4, 2, 0, 4].map((x) => (r() < 0.2 ? x + 1 : x)),
      r,
    }
    this.step = 0
    this.trackStart = this.ctx.currentTime + 0.05
    this.nextStepTime = this.trackStart
    this.startCrackle()
    this.timer = window.setInterval(() => this.schedule(), 25)
  }

  pause() {
    return this.ctx.suspend()
  }

  resume() {
    return this.ctx.resume()
  }

  stop() {
    this.stopScheduler()
    this.song = null
    this.crackle?.stop()
    this.crackle = null
  }

  private stopScheduler() {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private startCrackle() {
    if (this.crackle) return
    const ctx = this.ctx
    const len = ctx.sampleRate * 4
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.004
      if (Math.random() < 0.0004) d[i] = (Math.random() * 2 - 1) * 0.35
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 900
    const g = ctx.createGain()
    g.gain.value = 0.25
    src.connect(hp).connect(g).connect(this.master)
    src.start()
    this.crackle = src
  }

  private schedule() {
    const s = this.song
    if (!s) return
    const spb = 60 / s.bpm / 4 // 16th notes
    while (this.nextStepTime < this.ctx.currentTime + 0.15) {
      const swing = this.step % 2 === 1 ? s.swing * spb : 0
      this.playStep(s, this.step, this.nextStepTime + swing, spb)
      this.nextStepTime += spb
      this.step++
    }
  }

  /* ---------------------------- instruments ---------------------------- */

  private env(t: number, peak: number, a: number, d: number) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + a)
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
    return g
  }

  private kick(t: number, v = 1) {
    const o = this.ctx.createOscillator()
    o.frequency.setValueAtTime(150, t)
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12)
    const g = this.env(t, 0.9 * v, 0.002, 0.35)
    o.connect(g).connect(this.bus)
    o.start(t)
    o.stop(t + 0.4)
  }

  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, peak: number, q = 0.8) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const f = this.ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = this.env(t, peak, 0.002, dur)
    src.connect(f).connect(g).connect(this.bus)
    src.start(t, Math.random())
    src.stop(t + dur + 0.05)
  }

  private snare(t: number, v = 1) {
    this.noise(t, 0.18, 'bandpass', 1900, 0.5 * v)
    const o = this.ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.setValueAtTime(200, t)
    o.frequency.exponentialRampToValueAtTime(140, t + 0.08)
    const g = this.env(t, 0.3 * v, 0.002, 0.1)
    o.connect(g).connect(this.bus)
    o.start(t)
    o.stop(t + 0.15)
  }

  private hat(t: number, open = false, v = 1) {
    this.noise(t, open ? 0.22 : 0.04, 'highpass', 7500, 0.18 * v)
  }

  private tone(t: number, freq: number, dur: number, type: OscillatorType, peak: number, cutoff: number, attack = 0.005, dest?: AudioNode, detune = 0) {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    o.detune.value = detune
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(cutoff, t)
    f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.3), t + dur)
    const g = this.env(t, peak, attack, dur)
    o.connect(f).connect(g).connect(dest ?? this.bus)
    o.start(t)
    o.stop(t + attack + dur + 0.05)
  }

  private chordNotes(s: Song, degree: number, octave = 0, sevenths = false) {
    const out: number[] = []
    const steps = sevenths ? [0, 2, 4, 6] : [0, 2, 4]
    for (const k of steps) {
      const idx = degree + k
      const oct = Math.floor(idx / 7)
      out.push(s.root + 12 + octave * 12 + s.scale[idx % 7] + oct * 12)
    }
    return out
  }

  private bassNote(s: Song, degree: number, fifth = false) {
    const idx = degree + (fifth ? 4 : 0)
    return s.root - 12 + s.scale[idx % 7] + Math.floor(idx / 7) * 12
  }

  /* ------------------------------ patterns ----------------------------- */

  private playStep(s: Song, step: number, t: number, spb: number) {
    const i = step % 16
    const bar = Math.floor(step / 16)
    const deg = s.prog[bar % s.prog.length]
    const chord = this.chordNotes(s, deg)
    const r = s.r
    const has = (arr: number[]) => arr.includes(i)
    const bar4 = bar % 4

    switch (s.family) {
      case 'electronic': {
        if (i % 4 === 0) this.kick(t)
        if (has([4, 12])) this.noise(t, 0.15, 'bandpass', 1200, 0.35)
        if (i % 4 === 2) this.hat(t, true, 0.8)
        else if (i % 2 === 1) this.hat(t, false, 0.5)
        if (i % 4 !== 0) this.tone(t, midi(this.bassNote(s, deg)), spb * 0.9, 'sawtooth', 0.22, 500 + 400 * Math.sin(bar))
        if (i === 0) chord.forEach((n) => this.tone(t, midi(n), spb * 15, 'sawtooth', 0.05, 1400, 0.3, undefined, r() * 14 - 7))
        if (i % 2 === 0) this.tone(t, midi(s.root + 24 + s.scale[(deg + s.arp[(i / 2) % 8]) % 7]), spb * 1.2, 'square', 0.05, 2600)
        break
      }
      case 'hiphop': {
        if (has([0, 7, 10]) || (bar4 === 3 && i === 14)) this.kick(t)
        if (has([4, 12])) this.snare(t)
        if (i % 2 === 0) this.hat(t, false, i % 4 === 0 ? 0.7 : 0.4)
        if (has([0, 7, 10])) this.tone(t, midi(this.bassNote(s, deg)), spb * 3, 'sine', 0.5, 300)
        if (has([0, 6])) this.chordNotes(s, deg, 0, true).forEach((n) => this.tone(t, midi(n), spb * 5, 'triangle', 0.05, 1500, 0.01))
        break
      }
      case 'rock':
      case 'punk':
      case 'metal': {
        const fast = s.family !== 'rock'
        if (s.family === 'metal' ? i % 2 === 0 : has(fast ? [0, 6, 8, 10] : [0, 8, 10])) this.kick(t, 0.9)
        if (has([4, 12])) this.snare(t, 1.1)
        if (i % 2 === 0) this.hat(t, i === 0 && bar4 === 0, 0.55)
        const strum = s.family === 'metal' ? i % 2 === 0 : i % 2 === 0
        if (strum) {
          const root = this.bassNote(s, deg) + 12
          for (const n of [root, root + 7, root + 12]) this.tone(t, midi(n), spb * (s.family === 'metal' ? 1.2 : 1.8), 'sawtooth', 0.12, 2400, 0.004, this.dist)
        }
        if (i % 2 === 0) this.tone(t, midi(this.bassNote(s, deg)), spb * 1.8, 'sawtooth', 0.22, 600)
        break
      }
      case 'pop':
      case 'default':
      case 'latin': {
        const latin = s.family === 'latin'
        if (latin ? has([0, 6, 8, 14]) : has([0, 8, 11])) this.kick(t)
        if (has([4, 12])) latin ? this.noise(t, 0.1, 'bandpass', 3000, 0.3, 2) : this.noise(t, 0.16, 'bandpass', 1400, 0.4)
        if (latin) this.noise(t, 0.05, 'highpass', 5000, i % 2 ? 0.07 : 0.14)
        else if (i % 2 === 0) this.hat(t, false, 0.5)
        if (has(latin ? [0, 6, 8, 14] : [0, 3, 6, 8, 11, 14])) this.tone(t, midi(this.bassNote(s, deg, latin && i >= 8)), spb * 2, 'square', 0.18, 700)
        if (latin ? has([2, 6, 10, 14]) : i === 0) chord.forEach((n) => this.tone(t, midi(n + 12), latin ? spb : spb * 15, latin ? 'triangle' : 'sawtooth', latin ? 0.06 : 0.04, 2000, latin ? 0.004 : 0.2))
        if (!latin && has([0, 3, 6, 10, 12])) this.tone(t, midi(s.root + 24 + s.scale[(deg + s.arp[i % 8]) % 7]), spb * 1.5, 'triangle', 0.12, 4000)
        break
      }
      case 'jazz': {
        // ride: ding, ding-a, ding, ding-a (8th triplet swing handled by s.swing)
        if (i % 4 === 0 || (i % 4 === 3 && i % 8 === 7)) this.noise(t, 0.35, 'highpass', 6000, 0.08)
        if (has([4, 12])) this.noise(t, 0.04, 'highpass', 8000, 0.08)
        if (i === 0 && bar4 === 0) this.kick(t, 0.35)
        if (i % 4 === 0) {
          // walking bass
          const walk = [0, 2, 4, 5, 4, 2, 1, 6][(i / 4 + bar * 4) % 8]
          this.tone(t, midi(this.bassNote(s, deg + walk)), spb * 3.5, 'sine', 0.45, 900, 0.01)
        }
        if ((i === 2 || i === 11) && r() < 0.7) this.chordNotes(s, deg, 0, true).forEach((n) => this.tone(t, midi(n), spb * 3, 'sine', 0.06, 2500, 0.01))
        break
      }
      case 'soul': {
        if (has([0, 10])) this.kick(t)
        if (has([4, 12])) this.snare(t, 0.8)
        this.hat(t, false, i % 2 ? 0.25 : 0.4)
        if (has([0, 3, 10, 13])) this.tone(t, midi(this.bassNote(s, deg, i === 13)), spb * 2, 'sine', 0.45, 600)
        if (has([2, 6, 10, 14])) this.chordNotes(s, deg, 0, true).forEach((n) => this.tone(t, midi(n), spb * 1.5, 'triangle', 0.045, 2200, 0.006))
        break
      }
      case 'classical': {
        if (i === 0) this.chordNotes(s, deg, -1).forEach((n) => this.tone(t, midi(n), spb * 16, 'sawtooth', 0.04, 900, 0.6, undefined, r() * 10 - 5))
        if (i % 2 === 0) {
          const k = [0, 2, 4, 7, 9, 7, 4, 2][(i / 2) % 8]
          this.tone(t, midi(s.root + 12 + s.scale[(deg + k) % 7] + Math.floor((deg + k) / 7) * 12), spb * 3, 'triangle', 0.1, 3000, 0.004)
        }
        if (i === 0) this.tone(t, midi(this.bassNote(s, deg)), spb * 15, 'triangle', 0.25, 500, 0.1)
        break
      }
      case 'ambient': {
        if (i === 0 && bar % 2 === 0) {
          this.chordNotes(s, deg, -1, true).forEach((n) => this.tone(t, midi(n), spb * 30, 'sine', 0.06, 1800, 2.5, undefined, r() * 16 - 8))
          this.tone(t, midi(this.bassNote(s, deg)), spb * 30, 'sine', 0.2, 300, 3)
        }
        if (r() < 0.06) this.tone(t, midi(s.root + 36 + s.scale[Math.floor(r() * 7)]), spb * 10, 'sine', 0.05, 6000, 0.005)
        if (i === 0 && bar % 4 === 2) this.kick(t, 0.25)
        break
      }
      case 'folk': {
        if (has([0, 8])) this.kick(t, 0.45)
        if (has([4, 12])) this.noise(t, 0.12, 'bandpass', 2500, 0.1)
        if (i % 2 === 0) {
          const pat = [0, 2, 1, 2, 0, 2, 1, 2][(i / 2) % 8]
          this.tone(t, midi(chord[pat] + (i % 4 === 0 ? 0 : 12)), spb * 4, 'triangle', 0.12, 3500, 0.002)
        }
        if (has([0, 8])) this.tone(t, midi(this.bassNote(s, deg, i === 8)), spb * 6, 'triangle', 0.3, 500)
        break
      }
      case 'reggae': {
        if (i === 8) {
          this.kick(t)
          this.noise(t, 0.06, 'bandpass', 2200, 0.45, 3)
        }
        if (i % 2 === 0) this.hat(t, false, 0.3)
        if (has([4, 12])) chord.forEach((n) => this.tone(t, midi(n + 12), spb * 0.6, 'square', 0.035, 2200, 0.002))
        if (has([0, 3, 6, 10])) this.tone(t, midi(this.bassNote(s, deg + (i === 6 ? 2 : 0))), spb * 2.5, 'sine', 0.55, 400)
        break
      }
    }
  }
}
