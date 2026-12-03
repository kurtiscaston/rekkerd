/**
 * A made-up record collection so the room works without a Spotify login.
 * Every artist, title and cover here is generated.
 */
import type { Album, Track } from '../types'
import { PROFILES, type Family } from '../genre'
import { pick, rng } from '../lib/rng'

const ADJ = ['Velvet', 'Paper', 'Neon', 'Quiet', 'Golden', 'Static', 'Lunar', 'Hollow', 'Electric', 'Amber', 'Glass', 'Midnight', 'Copper', 'Silver', 'Crimson', 'Wild', 'Slow', 'Distant', 'Sunday', 'Northern', 'Faded', 'Burning', 'Tidal', 'Analog']
const NOUN = ['Harbor', 'Satellites', 'Orchard', 'Machines', 'Lanterns', 'Tigers', 'Rivers', 'Saints', 'Motel', 'Parade', 'Garden', 'Signals', 'Cathedral', 'Comets', 'Hours', 'Wolves', 'Coast', 'Ghosts', 'Engines', 'Mirrors', 'Valley', 'Echoes', 'Rooms', 'Weather']
const FIRST = ['Mara', 'Otis', 'June', 'Felix', 'Noor', 'Iggy', 'Celeste', 'Rafael', 'Ines', 'Theo', 'Lou', 'Wren', 'Dusty', 'Bea', 'Kofi', 'Yuki']
const LAST = ['Calloway', 'Moreau', 'Okafor', 'Lindqvist', 'Vance', 'Delgado', 'Hart', 'Sato', 'Bishop', 'Fontaine', 'Reyes', 'Quill', 'Marsh', 'Abara']
const TITLE_A = ['Songs for', 'Notes from', 'Lights Over', 'Live at', 'Return to', 'Letters to', 'Dancing in', 'Lost in', 'Night at', 'Postcards from']
const TITLE_B = ['the Deep End', 'Room 9', 'Paper Moon', 'the Overpass', 'Blue Hour', 'Saltwater', 'Pale Fire', 'the Long Hall', 'Low Tide', 'Kingdom Come', 'Lake Effect', 'the Atrium', 'Neon Rain', 'Slow Fade']
const ONE_WORD = ['Afterglow', 'Kinetic', 'Monolith', 'Driftwood', 'Prism', 'Solstice', 'Undertow', 'Halcyon', 'Overgrown', 'Vesper', 'Feral', 'Lumen', 'Gravity', 'Reverie', 'Ricochet', 'Hinterland']
const TRACK_WORDS = ['Intro', 'Heatwave', 'Telephone', 'Open Road', 'Glasshouse', 'Second Wind', 'Paper Planes', 'Static Bloom', 'Undercurrent', 'Late Bus', 'Coda', 'Golden Hour', 'Northbound', 'Fever Dream', 'Low Light', 'Run', 'Mirrorball', 'Half Asleep', 'Satellite', 'Outro']

const GENRE_TAGS: Record<Family, string[]> = {
  electronic: ['deep house', 'techno', 'synthwave'],
  hiphop: ['hip hop', 'boom bap', 'trap'],
  rock: ['indie rock', 'alternative rock', 'psychedelic rock'],
  metal: ['heavy metal', 'doom metal'],
  punk: ['punk', 'post-hardcore'],
  pop: ['dance pop', 'indie pop', 'synthpop'],
  jazz: ['jazz', 'hard bop', 'cool jazz'],
  soul: ['neo soul', 'funk', 'r&b'],
  classical: ['classical', 'chamber music'],
  ambient: ['ambient', 'drone'],
  folk: ['indie folk', 'americana'],
  reggae: ['reggae', 'dub'],
  latin: ['cumbia', 'latin'],
  default: ['eclectic'],
}

const COUNTS: Partial<Record<Family, number>> = {
  electronic: 8, hiphop: 7, rock: 8, metal: 3, punk: 3, pop: 6, jazz: 6, soul: 6,
  classical: 3, ambient: 4, folk: 5, reggae: 3, latin: 3,
}

function artistName(r: () => number) {
  const k = r()
  if (k < 0.35) return `${pick(r, FIRST)} ${pick(r, LAST)}`
  if (k < 0.75) return `The ${pick(r, ADJ)} ${pick(r, NOUN)}`
  return `${pick(r, ADJ)} ${pick(r, NOUN)}`
}

function albumTitle(r: () => number) {
  const k = r()
  if (k < 0.45) return pick(r, ONE_WORD)
  if (k < 0.8) return `${pick(r, TITLE_A)} ${pick(r, TITLE_B)}`
  return `${pick(r, ADJ)} ${pick(r, NOUN)}`
}

/* ----------------------------- cover art ----------------------------- */

function hsl(h: number, s: number, l: number) {
  return `hsl(${((h % 360) + 360) % 360} ${s}% ${l}%)`
}

function drawCover(seed: number, fam: Family, title: string, artist: string): { url: string; tint: string } {
  const r = rng(seed)
  const S = 384
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const pal = PROFILES[fam].palette
  const baseH = Math.floor(r() * 360)
  const bg = hsl(baseH, 20 + r() * 50, 10 + r() * 70)
  const fg = r() < 0.5 ? pal[Math.floor(r() * 3)] : hsl(baseH + 150 + r() * 60, 60 + r() * 30, 45 + r() * 25)
  const fg2 = hsl(baseH + 40 + r() * 40, 50 + r() * 40, 30 + r() * 50)
  g.fillStyle = bg
  g.fillRect(0, 0, S, S)

  const style = Math.floor(r() * 7)
  switch (style) {
    case 0: {
      // Concentric circles
      const cx = S * (0.3 + r() * 0.4)
      const cy = S * (0.3 + r() * 0.4)
      const n = 4 + Math.floor(r() * 8)
      for (let i = n; i > 0; i--) {
        g.beginPath()
        g.arc(cx, cy, (S * 0.7 * i) / n, 0, Math.PI * 2)
        g.fillStyle = i % 2 ? fg : fg2
        g.fill()
      }
      break
    }
    case 1: {
      // Stripes
      const n = 5 + Math.floor(r() * 14)
      g.save()
      g.translate(S / 2, S / 2)
      g.rotate((Math.floor(r() * 4) * Math.PI) / 4)
      for (let i = -n; i < n; i++) {
        g.fillStyle = i % 2 ? fg : fg2
        g.fillRect((i * S) / n, -S, S / n / (1 + r()), S * 2)
      }
      g.restore()
      break
    }
    case 2: {
      // Sunset
      const grd = g.createLinearGradient(0, 0, 0, S)
      grd.addColorStop(0, fg2)
      grd.addColorStop(1, bg)
      g.fillStyle = grd
      g.fillRect(0, 0, S, S)
      g.beginPath()
      g.arc(S / 2, S * 0.62, S * 0.26, 0, Math.PI * 2)
      g.fillStyle = fg
      g.fill()
      g.fillStyle = bg
      for (let i = 0; i < 6; i++) g.fillRect(0, S * 0.62 + i * 14, S, 3 + i * 1.5)
      g.fillRect(0, S * 0.78, S, S)
      break
    }
    case 3: {
      // Grid of dots
      const n = 4 + Math.floor(r() * 6)
      for (let x = 0; x < n; x++)
        for (let y = 0; y < n; y++) {
          g.beginPath()
          g.arc(((x + 0.5) * S) / n, ((y + 0.5) * S) / n, (S / n) * (0.15 + r() * 0.3), 0, Math.PI * 2)
          g.fillStyle = r() < 0.15 ? fg2 : fg
          g.fill()
        }
      break
    }
    case 4: {
      // Blobs
      for (let i = 0; i < 7; i++) {
        const grd = g.createRadialGradient(r() * S, r() * S, 0, r() * S, r() * S, S * (0.3 + r() * 0.5))
        grd.addColorStop(0, i % 2 ? fg : fg2)
        grd.addColorStop(1, 'transparent')
        g.fillStyle = grd
        g.fillRect(0, 0, S, S)
      }
      break
    }
    case 5: {
      // Blocks
      for (let i = 0; i < 9; i++) {
        g.fillStyle = [fg, fg2, bg][i % 3]
        g.globalAlpha = 0.6 + r() * 0.4
        g.fillRect(r() * S, r() * S, S * (0.1 + r() * 0.5), S * (0.1 + r() * 0.5))
      }
      g.globalAlpha = 1
      break
    }
    default: {
      // Waves
      g.lineWidth = 3 + r() * 6
      const n = 10 + Math.floor(r() * 16)
      const amp = 8 + r() * 30
      const freq = 0.01 + r() * 0.03
      for (let i = 0; i < n; i++) {
        g.strokeStyle = i % 2 ? fg : fg2
        g.beginPath()
        for (let x = 0; x <= S; x += 6) {
          const y = ((i + 0.5) * S) / n + Math.sin(x * freq + i * 0.6) * amp
          if (x === 0) g.moveTo(x, y)
          else g.lineTo(x, y)
        }
        g.stroke()
      }
    }
  }

  // Grain
  const img = g.getImageData(0, 0, S, S)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 22
    img.data[i] += n
    img.data[i + 1] += n
    img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)

  // Type
  const light = r() < 0.5
  g.fillStyle = light ? 'rgba(255,255,255,0.92)' : 'rgba(10,10,10,0.88)'
  g.textBaseline = 'top'
  const font = pick(r, ['Georgia, serif', 'Helvetica, Arial, sans-serif', '"Courier New", monospace', 'Futura, "Trebuchet MS", sans-serif'])
  const bold = r() < 0.6 ? '700 ' : '400 '
  g.font = `${bold}${Math.round(S * 0.075)}px ${font}`
  const top = r() < 0.5
  const y0 = top ? S * 0.06 : S * 0.8
  g.fillText(artist.toUpperCase(), S * 0.06, y0, S * 0.88)
  g.font = `400 ${Math.round(S * 0.055)}px ${font}`
  g.fillText(title, S * 0.06, y0 + S * 0.09, S * 0.88)

  return { url: c.toDataURL('image/jpeg', 0.86), tint: fg }
}

/* ------------------------------ library ------------------------------ */

let cache: Album[] | null = null

export function demoLibrary(): Album[] {
  if (cache) return cache
  const r = rng(1977)
  const out: Album[] = []
  let n = 0
  for (const [fam, count] of Object.entries(COUNTS) as [Family, number][]) {
    for (let i = 0; i < count; i++) {
      const seed = Math.floor(r() * 1e9)
      const ar = rng(seed)
      const artist = artistName(ar)
      const title = albumTitle(ar)
      const year = String(1962 + Math.floor(ar() * 63))
      const { url, tint } = drawCover(seed, fam, title, artist)
      const nTracks = 5 + Math.floor(ar() * 5)
      const tracks: Track[] = []
      const used = new Set<string>()
      for (let t = 0; t < nTracks; t++) {
        let name = pick(ar, TRACK_WORDS)
        while (used.has(name)) name = pick(ar, TRACK_WORDS)
        used.add(name)
        tracks.push({ id: `${seed}-${t}`, name, durationMs: (100 + Math.floor(ar() * 80)) * 1000 })
      }
      out.push({
        id: `demo-${n++}`,
        title,
        artist,
        artistIds: [],
        year,
        coverUrl: url,
        tint,
        genres: GENRE_TAGS[fam],
        tracks,
        seed,
        family: fam,
      })
    }
  }
  cache = out
  return out
}
