import * as THREE from 'three'
import { rng } from '../lib/rng'

/* ------------------------------ covers ------------------------------ */

const loader = new THREE.TextureLoader()
loader.setCrossOrigin('anonymous')
const covers = new Map<string, THREE.Texture>()
const listeners = new Map<string, Set<() => void>>()
let maxAniso = 4

export function setMaxAnisotropy(n: number) {
  maxAniso = Math.min(8, n)
}

/** Returns a texture immediately; it fills in once the image arrives. */
export function coverTexture(url: string): THREE.Texture | null {
  if (!url) return null
  let tex = covers.get(url)
  if (!tex) {
    tex = loader.load(url, () => {
      listeners.get(url)?.forEach((fn) => fn())
    })
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = maxAniso
    covers.set(url, tex)
  }
  return tex
}

export function isCoverReady(url: string) {
  const t = covers.get(url)
  return !!t?.image && (t.image as HTMLImageElement).complete !== false
}

export function onCoverReady(url: string, fn: () => void) {
  if (!listeners.has(url)) listeners.set(url, new Set())
  listeners.get(url)!.add(fn)
  return () => listeners.get(url)?.delete(fn)
}

/* ---------------------------- procedural ---------------------------- */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function toTexture(c: HTMLCanvasElement, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = maxAniso
  return t
}

const memo = new Map<string, THREE.Texture>()
const once = (key: string, make: () => THREE.Texture) => {
  if (!memo.has(key)) memo.set(key, make())
  return memo.get(key)!
}

/** Walnut-ish wood grain. */
export function woodTexture(base = '#5b3a22', seed = 3) {
  return once(`wood-${base}-${seed}`, () => {
    const [c, g] = canvas(512, 512)
    const r = rng(seed)
    g.fillStyle = base
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 140; i++) {
      const y = r() * 512
      const amp = 2 + r() * 8
      const f = 0.004 + r() * 0.01
      const ph = r() * 10
      g.strokeStyle = r() < 0.5 ? `rgba(20,10,4,${0.06 + r() * 0.16})` : `rgba(255,220,170,${0.03 + r() * 0.06})`
      g.lineWidth = 0.5 + r() * 2.5
      g.beginPath()
      for (let x = 0; x <= 512; x += 8) {
        const yy = y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1 + ph) * amp * 0.3
        if (x === 0) g.moveTo(x, yy)
        else g.lineTo(x, yy)
      }
      g.stroke()
    }
    return toTexture(c)
  })
}

/** Floor planks. */
export function floorTexture() {
  return once('floor', () => {
    const [c, g] = canvas(1024, 1024)
    const r = rng(11)
    const plankH = 1024 / 8
    for (let row = 0; row < 8; row++) {
      let x = -r() * 400
      while (x < 1024) {
        const w = 300 + r() * 400
        const l = 26 + r() * 10
        g.fillStyle = `hsl(${24 + r() * 8} ${38 + r() * 12}% ${l}%)`
        g.fillRect(x, row * plankH, w, plankH)
        for (let i = 0; i < 18; i++) {
          g.strokeStyle = `rgba(20,10,0,${0.05 + r() * 0.12})`
          g.lineWidth = 1 + r() * 2
          const yy = row * plankH + r() * plankH
          g.beginPath()
          g.moveTo(x, yy)
          g.bezierCurveTo(x + w * 0.3, yy + (r() - 0.5) * 10, x + w * 0.6, yy + (r() - 0.5) * 10, x + w, yy + (r() - 0.5) * 6)
          g.stroke()
        }
        g.fillStyle = 'rgba(0,0,0,0.55)'
        g.fillRect(x, row * plankH, 2, plankH)
        x += w
      }
      g.fillStyle = 'rgba(0,0,0,0.6)'
      g.fillRect(0, row * plankH, 1024, 2)
    }
    return toTexture(c, 3)
  })
}

/** Plaster wall with soft mottling. */
export function wallTexture() {
  return once('wall', () => {
    const [c, g] = canvas(512, 512)
    const r = rng(5)
    g.fillStyle = '#c9bba6'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 260; i++) {
      const x = r() * 512
      const y = r() * 512
      const rad = 10 + r() * 60
      const grd = g.createRadialGradient(x, y, 0, x, y, rad)
      const l = r() < 0.5
      grd.addColorStop(0, l ? 'rgba(255,250,240,0.06)' : 'rgba(90,70,50,0.05)')
      grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
    return toTexture(c, 3)
  })
}

/** Vinyl grooves: concentric rings, plus a bump-ish map for sheen. */
export function grooveTexture() {
  return once('grooves', () => {
    const S = 1024
    const [c, g] = canvas(S, S)
    g.fillStyle = '#0b0b0c'
    g.fillRect(0, 0, S, S)
    const r = rng(9)
    const cx = S / 2
    for (let rad = S * 0.17; rad < S * 0.495; rad += 1.6) {
      // Track gaps are smoother/darker bands.
      const gap = [0.25, 0.31, 0.37, 0.42, 0.46].some((k) => Math.abs(rad / S - k) < 0.004)
      g.strokeStyle = gap ? 'rgba(0,0,0,1)' : `rgba(255,255,255,${0.025 + r() * 0.04})`
      g.lineWidth = gap ? 3 : 0.8
      g.beginPath()
      g.arc(cx, cx, rad, 0, Math.PI * 2)
      g.stroke()
    }
    return toTexture(c, 1)
  })
}

/** Soft round sprite for dust/bokeh particles. */
export function dotTexture() {
  return once('dot', () => {
    const [c, g] = canvas(64, 64)
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.4, 'rgba(255,255,255,0.35)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 64, 64)
    return toTexture(c, 1, false)
  })
}

/** Speaker grille cloth. */
export function grilleTexture() {
  return once('grille', () => {
    const [c, g] = canvas(128, 128)
    g.fillStyle = '#1a1a1c'
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = 'rgba(255,255,255,0.05)'
    for (let y = 0; y < 128; y += 3) g.fillRect(0, y, 128, 1)
    for (let x = 0; x < 128; x += 3) g.fillRect(x, 0, 1, 128)
    return toTexture(c, 4)
  })
}
