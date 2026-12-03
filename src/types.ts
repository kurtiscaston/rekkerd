import type { Family } from './genre'

export interface Track {
  id: string
  name: string
  durationMs: number
  uri?: string
}

export interface Album {
  id: string
  title: string
  artist: string
  artistIds: string[]
  year: string
  /** Remote URL (Spotify) or data URL (demo). */
  coverUrl: string
  /** Fallback colour while the cover loads, and for spines. */
  tint: string
  genres: string[]
  uri?: string
  tracks: Track[]
  /** Demo albums carry a seed for the generative synth. */
  seed?: number
  /** Demo albums have a fixed family; Spotify albums derive one from genres. */
  family?: Family
}

export type Source = 'demo' | 'spotify'

export interface NowPlaying {
  trackIndex: number
  trackName: string
  positionMs: number
  durationMs: number
  paused: boolean
  /** performance.now() when positionMs was sampled, for interpolation. */
  sampledAt: number
}
