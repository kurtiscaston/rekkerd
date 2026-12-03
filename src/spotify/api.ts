import type { Album, Track } from '../types'
import { accessToken } from './auth'
import { tintFor } from '../lib/rng'

const API = 'https://api.spotify.com/v1'

export class SpotifyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}, attempt = 0): Promise<T> {
  const token = await accessToken()
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  })
  if (res.status === 429 && attempt < 4) {
    const wait = Number(res.headers.get('Retry-After') ?? '2')
    await new Promise((r) => setTimeout(r, Math.min(30, wait) * 1000))
    return api<T>(path, init, attempt + 1)
  }
  if (!res.ok) {
    let msg = res.statusText
    try {
      const j = await res.json()
      msg = j?.error?.message ?? msg
    } catch {
      /* not json */
    }
    throw new SpotifyError(res.status, `Spotify ${res.status}: ${msg}`)
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/* ------------------------------- library ------------------------------- */

interface SpImage {
  url: string
  width: number | null
}
interface SpArtist {
  id: string
  name: string
  genres?: string[]
}
interface SpAlbum {
  id: string
  name: string
  uri: string
  release_date: string
  images: SpImage[]
  artists: SpArtist[]
  genres?: string[]
  tracks?: { items: { id: string; name: string; duration_ms: number; uri: string }[]; total: number }
}

function pickImage(images: SpImage[]) {
  if (!images?.length) return ''
  // ~300px is plenty for a 31cm sleeve on screen and keeps GPU memory sane.
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))
  return (sorted.find((i) => (i.width ?? 0) >= 280) ?? sorted[sorted.length - 1]).url
}

function toAlbum(a: SpAlbum): Album {
  const tracks: Track[] = (a.tracks?.items ?? []).map((t) => ({ id: t.id, name: t.name, durationMs: t.duration_ms, uri: t.uri }))
  return {
    id: a.id,
    title: a.name,
    artist: a.artists.map((x) => x.name).join(', '),
    artistIds: a.artists.map((x) => x.id),
    year: (a.release_date ?? '').slice(0, 4),
    coverUrl: pickImage(a.images),
    tint: tintFor(a.id),
    genres: a.genres ?? [],
    uri: a.uri,
    tracks,
  }
}

export async function fetchLibrary(onProgress?: (loaded: number, total: number) => void): Promise<Album[]> {
  const out: Album[] = []
  let url: string | null = '/me/albums?limit=50'
  while (url) {
    const page: { items: { album: SpAlbum }[]; next: string | null; total: number } = await api(url)
    for (const it of page.items) if (it.album) out.push(toAlbum(it.album))
    onProgress?.(out.length, page.total)
    url = page.next
  }
  return out
}

/* -------------------------------- genres ------------------------------- */

const GENRE_CACHE = 'rekkerd.artistGenres'

function readGenreCache(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(GENRE_CACHE) ?? '{}')
  } catch {
    return {}
  }
}

/**
 * Fill in `genres` from the albums' artists. Spotify has been trimming the
 * Web API for development-mode apps, so this tries the batch endpoint, falls
 * back to one-at-a-time, and gives up quietly if neither is allowed. Albums
 * without genres get the neutral "Mixed" lighting and can be re-tagged by hand.
 */
export async function enrichGenres(albums: Album[], onUpdate: () => void) {
  const cache = readGenreCache()
  const missing = [...new Set(albums.flatMap((a) => a.artistIds))].filter((id) => !(id in cache))
  const apply = () => {
    for (const a of albums) {
      if (a.genres.length) continue
      const g = new Set<string>()
      for (const id of a.artistIds) for (const x of cache[id] ?? []) g.add(x)
      if (g.size) a.genres = [...g]
    }
    onUpdate()
  }
  apply()
  if (!missing.length) return

  const save = () => localStorage.setItem(GENRE_CACHE, JSON.stringify(cache))
  let batchOk = true
  for (let i = 0; i < missing.length && batchOk; i += 50) {
    const ids = missing.slice(i, i + 50)
    try {
      const res = await api<{ artists: (SpArtist | null)[] }>(`/artists?ids=${ids.join(',')}`)
      for (const ar of res.artists) if (ar) cache[ar.id] = ar.genres ?? []
      save()
      apply()
    } catch (e) {
      if (e instanceof SpotifyError && [400, 403, 404, 410].includes(e.status)) batchOk = false
      else throw e
    }
  }
  if (batchOk) return

  // Fallback: one artist at a time, a few in parallel.
  const queue = missing.filter((id) => !(id in cache))
  let failures = 0
  const worker = async () => {
    while (queue.length && failures < 5) {
      const id = queue.shift()!
      try {
        const ar = await api<SpArtist>(`/artists/${id}`)
        cache[id] = ar.genres ?? []
        failures = 0
      } catch {
        failures++
      }
      if (queue.length % 20 === 0) {
        save()
        apply()
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  save()
  apply()
}

export async function fetchAlbumTracks(albumId: string): Promise<Track[]> {
  const out: Track[] = []
  let url: string | null = `/albums/${albumId}/tracks?limit=50`
  while (url) {
    const page: { items: { id: string; name: string; duration_ms: number; uri: string }[]; next: string | null } = await api(url)
    for (const t of page.items) out.push({ id: t.id, name: t.name, durationMs: t.duration_ms, uri: t.uri })
    url = page.next
  }
  return out
}
