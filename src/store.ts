import { create } from 'zustand'
import type { Album, NowPlaying, Source } from './types'
import { familyFromGenres, PROFILES, type Family, type Profile } from './genre'
import { demoLibrary } from './demo/library'
import { DemoDeck, SpotifyDeck, type Deck, type DeckEvents } from './decks'
import { setAnalyser } from './audio/signal'
import { initialLook, type Look } from './scene/looks'
import * as auth from './spotify/auth'
import { enrichGenres, fetchLibrary } from './spotify/api'

export const CRATE_SIZE = 30

export type DeckPhase = 'empty' | 'dropping' | 'loaded'

export interface Crate {
  index: number
  albums: Album[]
  label: string
}

interface State {
  source: Source
  status: 'idle' | 'loading' | 'ready' | 'error'
  statusText: string
  albums: Album[]
  crates: Crate[]
  crate: number
  /** Focused record index within each crate. */
  focus: Record<number, number>
  heldId: string | null
  dragging: boolean
  overDeck: boolean
  loadedId: string | null
  phase: DeckPhase
  nowPlaying: NowPlaying | null
  starting: boolean
  vibes: Record<string, Family>
  mic: boolean
  volume: number
  toast: { text: string; kind: 'info' | 'error'; id: number } | null
  /** Bumped when genres arrive so memoised profiles refresh. */
  genreRev: number
  /** Recently played album ids, newest first (shown on the wall ledge). */
  recent: string[]
  look: Look
}

interface Actions {
  boot(): Promise<void>
  loadDemo(): void
  connectSpotify(): Promise<void>
  logout(): void
  setCrate(i: number): void
  flip(delta: number): void
  setFocus(crate: number, index: number): void
  pullOut(id?: string): void
  putBack(): void
  setDragging(d: boolean, over?: boolean): void
  dropOnDeck(): void
  togglePlay(): void
  next(): void
  prev(): void
  eject(): void
  setVibe(albumId: string, fam: Family | null): void
  toggleMic(): Promise<void>
  setVolume(v: number): void
  notify(text: string, kind?: 'info' | 'error'): void
  setLook(look: Look): void
}

export type Store = State & Actions

const sortKey = (a: Album) => a.artist.replace(/^the\s+/i, '').toLowerCase() + '\u0000' + a.year + a.title.toLowerCase()

function buildCrates(albums: Album[]): Crate[] {
  const crates: Crate[] = []
  for (let i = 0; i < albums.length; i += CRATE_SIZE) {
    const slice = albums.slice(i, i + CRATE_SIZE)
    const first = (x: Album) => x.artist.replace(/^the\s+/i, '').charAt(0).toUpperCase()
    const a = first(slice[0])
    const b = first(slice[slice.length - 1])
    crates.push({ index: crates.length, albums: slice, label: a === b ? a : `${a}–${b}` })
  }
  return crates
}

function loadVibes(): Record<string, Family> {
  try {
    return JSON.parse(localStorage.getItem('rekkerd.vibes') ?? '{}')
  } catch {
    return {}
  }
}

let deck: Deck | null = null
let micStream: MediaStream | null = null
let micCtx: AudioContext | null = null
let dropTimer: number | null = null
let booted = false

export const useStore = create<Store>((set, get) => {
  const events: DeckEvents = {
    onState: (np) => set({ nowPlaying: np, starting: np ? false : get().starting }),
    onEnd: () => {
      // Run-out groove: lift the arm, leave the record on the platter.
      set({ nowPlaying: null })
    },
    onError: (msg) => get().notify(msg, 'error'),
    onInfo: (msg) => get().notify(msg, 'info'),
  }

  const syncAnalyser = () => {
    if (get().mic) return
    setAnalyser(deck?.analyser() ?? null)
  }

  const setLibrary = (albums: Album[]) => {
    const sorted = [...albums].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1))
    const crates = buildCrates(sorted)
    let recent: string[] = []
    try {
      recent = JSON.parse(localStorage.getItem(`rekkerd.recent.${get().source}`) ?? '[]')
    } catch {
      /* ignore */
    }
    const ids = new Set(sorted.map((a) => a.id))
    set({
      recent: recent.filter((id) => ids.has(id)), albums: sorted, crates, crate: Math.min(get().crate, Math.max(0, crates.length - 1)), status: 'ready', statusText: '' })
  }

  const resetDeck = async () => {
    if (dropTimer !== null) clearTimeout(dropTimer)
    await deck?.stop()
    set({ loadedId: null, phase: 'empty', nowPlaying: null, heldId: null, starting: false })
  }

  return {
    source: 'demo',
    status: 'idle',
    statusText: '',
    albums: [],
    crates: [],
    crate: 0,
    focus: {},
    heldId: null,
    dragging: false,
    overDeck: false,
    loadedId: null,
    phase: 'empty',
    nowPlaying: null,
    starting: false,
    vibes: loadVibes(),
    mic: false,
    volume: 0.8,
    toast: null,
    genreRev: 0,
    recent: [],
    look: initialLook(),

    async boot() {
      if (booted) return
      booted = true
      try {
        if (await auth.handleRedirect()) {
          await get().connectSpotify()
          return
        }
      } catch (e) {
        get().notify(e instanceof Error ? e.message : String(e), 'error')
      }
      if (auth.isLoggedIn() && localStorage.getItem('rekkerd.source') === 'spotify') {
        await get().connectSpotify()
      } else {
        get().loadDemo()
      }
    },

    loadDemo() {
      void resetDeck()
      localStorage.setItem('rekkerd.source', 'demo')
      deck = new DemoDeck(events)
      deck.setVolume(get().volume)
      set({ source: 'demo', crate: 0, focus: {} })
      setLibrary(demoLibrary())
      syncAnalyser()
    },

    async connectSpotify() {
      if (!auth.isLoggedIn()) {
        try {
          await auth.beginLogin()
        } catch (e) {
          get().notify(e instanceof Error ? e.message : String(e), 'error')
        }
        return
      }
      await resetDeck()
      localStorage.setItem('rekkerd.source', 'spotify')
      const sd = new SpotifyDeck(events)
      sd.setVolume(get().volume)
      deck = sd
      syncAnalyser()
      set({ source: 'spotify', status: 'loading', statusText: 'Pulling records off the shelf…', crate: 0, focus: {} })
      try {
        const albums = await fetchLibrary((n, total) => set({ statusText: `Pulling records off the shelf… ${n}/${total}` }))
        if (!albums.length) {
          get().notify('Your Spotify library has no saved albums yet. Save some albums in Spotify and reload.', 'info')
        }
        setLibrary(albums)
        void sd.init()
        enrichGenres(albums, () => set((s) => ({ genreRev: s.genreRev + 1 }))).catch(() => {
          /* genres are a nice-to-have */
        })
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        set({ status: 'error', statusText: msg })
        get().notify(msg, 'error')
      }
    },

    logout() {
      auth.logout()
      get().loadDemo()
    },

    setCrate(i) {
      const n = get().crates.length
      if (!n) return
      set({ crate: Math.max(0, Math.min(n - 1, i)) })
    },

    flip(delta) {
      const { crate, crates, focus, heldId } = get()
      if (heldId) return
      const c = crates[crate]
      if (!c) return
      const cur = focus[crate] ?? 0
      const nextIdx = cur + delta
      if (nextIdx < 0) {
        if (crate > 0) set({ crate: crate - 1 })
        return
      }
      if (nextIdx >= c.albums.length) {
        if (crate < crates.length - 1) set({ crate: crate + 1 })
        return
      }
      set({ focus: { ...focus, [crate]: nextIdx } })
    },

    setFocus(crate, index) {
      set((s) => ({ focus: { ...s.focus, [crate]: index }, crate }))
    },

    pullOut(id) {
      const s = get()
      if (s.heldId) return
      const albumId = id ?? s.crates[s.crate]?.albums[s.focus[s.crate] ?? 0]?.id
      if (!albumId || albumId === s.loadedId) return
      set({ heldId: albumId })
    },

    putBack() {
      set({ heldId: null, dragging: false, overDeck: false })
    },

    setDragging(d, over = false) {
      set({ dragging: d, overDeck: d && over })
    },

    dropOnDeck() {
      const s = get()
      const album = s.albums.find((a) => a.id === s.heldId)
      if (!album || !deck) return
      // Browsers only allow audio to start inside a user gesture.
      deck.unlock()
      if (dropTimer !== null) clearTimeout(dropTimer)
      void deck.stop()
      const recent = [album.id, ...s.recent.filter((x) => x !== album.id)].slice(0, 8)
      localStorage.setItem(`rekkerd.recent.${s.source}`, JSON.stringify(recent))
      set({ loadedId: album.id, heldId: null, dragging: false, overDeck: false, phase: 'dropping', nowPlaying: null, starting: true, recent })
      const d = deck
      // Let the record settle and the arm swing over before the needle drops.
      dropTimer = window.setTimeout(async () => {
        set({ phase: 'loaded' })
        try {
          await d.play(album, getFamily(album, get().vibes))
          syncAnalyser()
        } catch (e) {
          set({ starting: false })
          get().notify(e instanceof Error ? e.message : String(e), 'error')
        }
      }, 1400)
    },

    togglePlay() {
      const s = get()
      if (!deck || s.phase !== 'loaded') return
      const album = s.albums.find((a) => a.id === s.loadedId)
      deck.unlock()
      const run = async () => {
        if (!s.nowPlaying && album) {
          set({ starting: true })
          await deck!.play(album, getFamily(album, s.vibes))
          syncAnalyser()
        } else if (s.nowPlaying?.paused) await deck!.resume()
        else await deck!.pause()
      }
      run().catch((e) => {
        set({ starting: false })
        get().notify(e instanceof Error ? e.message : String(e), 'error')
      })
    },

    next() {
      deck?.next().catch((e) => get().notify(String(e?.message ?? e), 'error'))
    },
    prev() {
      deck?.prev().catch((e) => get().notify(String(e?.message ?? e), 'error'))
    },

    eject() {
      void resetDeck()
    },

    setVibe(albumId, fam) {
      const vibes = { ...get().vibes }
      if (fam) vibes[albumId] = fam
      else delete vibes[albumId]
      localStorage.setItem('rekkerd.vibes', JSON.stringify(vibes))
      set({ vibes })
    },

    async toggleMic() {
      if (get().mic) {
        micStream?.getTracks().forEach((t) => t.stop())
        void micCtx?.close()
        micStream = null
        micCtx = null
        set({ mic: false })
        syncAnalyser()
        return
      }
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } })
        micCtx = new AudioContext()
        const src = micCtx.createMediaStreamSource(micStream)
        const an = micCtx.createAnalyser()
        an.fftSize = 2048
        an.smoothingTimeConstant = 0.5
        src.connect(an)
        setAnalyser(an)
        set({ mic: true })
        get().notify('Listening through your microphone: the lights now follow whatever is actually playing in the room.')
      } catch {
        get().notify('Microphone access was blocked.', 'error')
      }
    },

    setVolume(v) {
      deck?.setVolume(v)
      set({ volume: v })
    },

    setLook(look) {
      localStorage.setItem('rekkerd.look', look)
      set({ look })
    },

    notify(text, kind = 'info') {
      set({ toast: { text, kind, id: Date.now() } })
    },
  }
})

export function getFamily(album: Album | undefined | null, vibes: Record<string, Family>): Family {
  if (!album) return 'default'
  return vibes[album.id] ?? album.family ?? familyFromGenres(album.genres)
}

export function getProfile(album: Album | undefined | null, vibes: Record<string, Family>): Profile {
  return PROFILES[getFamily(album, vibes)]
}

export const isPlaying = (s: State) => s.phase === 'loaded' && !!s.nowPlaying && !s.nowPlaying.paused
