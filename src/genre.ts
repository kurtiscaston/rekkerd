/**
 * Genre families and the lighting "profile" each one gets.
 *
 * Spotify tags artists with very specific genres ("dark trap", "jazz fusion",
 * "bedroom pop"...). We collapse them into a handful of families, each of
 * which has a palette, a typical tempo and a lighting behaviour.
 */

export type Family =
  | 'electronic'
  | 'hiphop'
  | 'rock'
  | 'metal'
  | 'punk'
  | 'pop'
  | 'jazz'
  | 'soul'
  | 'classical'
  | 'ambient'
  | 'folk'
  | 'reggae'
  | 'latin'
  | 'default'

/** How the room lights move. */
export type LightStyle =
  | 'pulse' // lights breathe with every beat
  | 'strobe' // hard flashes on beats
  | 'sweep' // moving beams, club-like
  | 'drift' // slow colour drift, barely beat-driven
  | 'flicker' // warm candle-ish flicker
  | 'bounce' // punchy, alternating left/right

/** Pattern projected on the back wall (index into the wall shader). */
export enum Projection {
  Rings = 0,
  Bars = 1,
  Waves = 2,
  Aurora = 3,
  Lasers = 4,
  Bokeh = 5,
}

export interface Profile {
  family: Family
  label: string
  palette: [string, string, string]
  bpm: number
  /** 0..1, how hard the lights react. */
  energy: number
  style: LightStyle
  projection: Projection
  /** 0..1, how dark the room gets while playing (1 = lamp fully off). */
  dim: number
}

export const PROFILES: Record<Family, Profile> = {
  electronic: { family: 'electronic', label: 'Electronic', palette: ['#00e5ff', '#ff2bd6', '#6a5cff'], bpm: 124, energy: 0.95, style: 'sweep', projection: Projection.Lasers, dim: 0.95 },
  hiphop: { family: 'hiphop', label: 'Hip-hop', palette: ['#ffb000', '#ff3d3d', '#8b2cff'], bpm: 90, energy: 0.85, style: 'bounce', projection: Projection.Bars, dim: 0.85 },
  rock: { family: 'rock', label: 'Rock', palette: ['#ff4a1c', '#ffb347', '#ffe3c4'], bpm: 120, energy: 0.8, style: 'pulse', projection: Projection.Rings, dim: 0.75 },
  metal: { family: 'metal', label: 'Metal', palette: ['#ff1a1a', '#ffffff', '#5a0000'], bpm: 150, energy: 1, style: 'strobe', projection: Projection.Rings, dim: 0.95 },
  punk: { family: 'punk', label: 'Punk', palette: ['#ff2d55', '#d4ff00', '#ffffff'], bpm: 170, energy: 0.95, style: 'strobe', projection: Projection.Bars, dim: 0.85 },
  pop: { family: 'pop', label: 'Pop', palette: ['#ff6ec7', '#7afcff', '#ffe66d'], bpm: 116, energy: 0.75, style: 'bounce', projection: Projection.Bokeh, dim: 0.7 },
  jazz: { family: 'jazz', label: 'Jazz', palette: ['#ffb347', '#3d5afe', '#ff7043'], bpm: 100, energy: 0.4, style: 'flicker', projection: Projection.Bokeh, dim: 0.65 },
  soul: { family: 'soul', label: 'Soul / R&B', palette: ['#ff5e3a', '#b620e0', '#ffc371'], bpm: 96, energy: 0.6, style: 'pulse', projection: Projection.Waves, dim: 0.75 },
  classical: { family: 'classical', label: 'Classical', palette: ['#ffd9a0', '#9fb8ff', '#ffffff'], bpm: 72, energy: 0.25, style: 'drift', projection: Projection.Aurora, dim: 0.6 },
  ambient: { family: 'ambient', label: 'Ambient', palette: ['#3ef2c8', '#3a7bd5', '#b388ff'], bpm: 70, energy: 0.2, style: 'drift', projection: Projection.Aurora, dim: 0.9 },
  folk: { family: 'folk', label: 'Folk / Country', palette: ['#ffb46b', '#ff8a3d', '#ffe0b2'], bpm: 98, energy: 0.35, style: 'flicker', projection: Projection.Waves, dim: 0.55 },
  reggae: { family: 'reggae', label: 'Reggae / Dub', palette: ['#2ecc40', '#ffdc00', '#ff4136'], bpm: 76, energy: 0.6, style: 'bounce', projection: Projection.Waves, dim: 0.75 },
  latin: { family: 'latin', label: 'Latin', palette: ['#ff3c7e', '#ffb300', '#00d6a4'], bpm: 100, energy: 0.8, style: 'bounce', projection: Projection.Bokeh, dim: 0.75 },
  default: { family: 'default', label: 'Mixed', palette: ['#ff9a3c', '#7a5cff', '#36d1dc'], bpm: 110, energy: 0.6, style: 'pulse', projection: Projection.Rings, dim: 0.75 },
}

/** Ordered: earlier rules win ties, so "metal" beats "rock" for "metalcore". */
const RULES: [Family, RegExp][] = [
  ['metal', /metal|djent|grindcore|thrash|doom|sludge|deathcore|black ?gaze/],
  ['punk', /punk|hardcore|emo|screamo|grunge|riot grrrl/],
  ['hiphop', /hip ?hop|rap|trap|drill|grime|boom bap|phonk|crunk/],
  ['electronic', /house|techno|edm|electro|dubstep|trance|drum and bass|dnb|jungle|garage|breakbeat|bass music|idm|synthwave|hyperpop|footwork|rave|big room|hardstyle|future bass|chillwave|electronica|downtempo|trip hop/],
  ['ambient', /ambient|drone|new age|lo-?fi|sleep|meditation|space music|minimal/],
  ['jazz', /jazz|bebop|swing|big band|bossa|cool jazz|hard bop|fusion/],
  ['soul', /soul|r&b|rnb|funk|motown|disco|gospel|quiet storm|neo soul|blues/],
  ['classical', /classical|orchestra|baroque|opera|romantic era|chamber|symphon|choral|soundtrack|score|compositional|piano/],
  ['reggae', /reggae|dub|ska|dancehall|rocksteady|lovers rock/],
  ['latin', /latin|reggaeton|salsa|cumbia|bachata|merengue|samba|tango|corrido|banda|flamenco|mpb|urbano/],
  ['folk', /folk|country|bluegrass|americana|singer-songwriter|acoustic|celtic|appalachian|outlaw/],
  ['rock', /rock|indie|alternative|shoegaze|psych|britpop|post-punk|new wave|garage rock|surf|math/],
  ['pop', /pop|k-pop|j-pop|boy band|girl group|dance/],
]

export function familyFromGenres(genres: string[]): Family {
  if (!genres.length) return 'default'
  const score = new Map<Family, number>()
  for (const raw of genres) {
    const g = raw.toLowerCase()
    for (let i = 0; i < RULES.length; i++) {
      const [fam, re] = RULES[i]
      if (re.test(g)) {
        // Earlier rules get a tiny bonus to break ties deterministically.
        score.set(fam, (score.get(fam) ?? 0) + 1 + (RULES.length - i) * 0.001)
        break
      }
    }
  }
  let best: Family = 'default'
  let bestScore = 0
  for (const [fam, s] of score) {
    if (s > bestScore) {
      best = fam
      bestScore = s
    }
  }
  return best
}

export const FAMILIES = Object.keys(PROFILES) as Family[]
