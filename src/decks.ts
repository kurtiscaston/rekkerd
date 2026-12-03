/**
 * A "deck" is whatever actually makes sound when a record is on the platter.
 * DemoDeck drives the WebAudio synth; SpotifyDeck drives Spotify playback
 * (the in-browser Web Playback SDK when possible, else Spotify Connect).
 */
import type { Album, NowPlaying } from './types'
import type { Family } from './genre'
import { Synth } from './demo/synth'
import { api, fetchAlbumTracks, SpotifyError } from './spotify/api'
import { accessToken } from './spotify/auth'
import { loadSdk, type SpPlayer, type SpPlayerState } from './spotify/sdk'

export interface DeckEvents {
  onState(np: NowPlaying | null): void
  /** The record reached the run-out groove. */
  onEnd(): void
  onError(msg: string): void
  onInfo?(msg: string): void
}

export interface Deck {
  play(album: Album, family: Family, trackIndex?: number): Promise<void>
  pause(): Promise<void>
  resume(): Promise<void>
  next(): Promise<void>
  prev(): Promise<void>
  stop(): Promise<void>
  setVolume(v: number): void
  /** Real audio to analyse, if this deck can provide it. */
  analyser(): AnalyserNode | null
  /** Must be called synchronously inside a user gesture before play(). */
  unlock(): void
}

/* -------------------------------- demo -------------------------------- */

export class DemoDeck implements Deck {
  private synth: Synth | null = null
  private album: Album | null = null
  private family: Family = 'default'
  private index = 0
  private paused = false
  private timer: number | null = null
  private volume = 0.8

  constructor(private ev: DeckEvents) {}

  private get s() {
    this.synth ??= new Synth()
    this.synth.setVolume(this.volume)
    return this.synth
  }

  unlock() {
    void this.s.ctx.resume()
  }

  analyser() {
    return this.s.analyser
  }

  async play(album: Album, family: Family, trackIndex = 0) {
    this.album = album
    this.family = family
    this.index = trackIndex
    this.paused = false
    await this.s.start(family, album.seed ?? 1, trackIndex)
    this.tick()
    if (this.timer === null) this.timer = window.setInterval(() => this.tick(), 250)
  }

  private tick() {
    const a = this.album
    if (!a) return
    const t = a.tracks[this.index]
    const pos = this.s.position * 1000
    if (!this.paused && pos >= t.durationMs) {
      if (this.index + 1 < a.tracks.length) void this.play(a, this.family, this.index + 1)
      else {
        void this.stop()
        this.ev.onEnd()
      }
      return
    }
    this.ev.onState({
      trackIndex: this.index,
      trackName: t.name,
      positionMs: pos,
      durationMs: t.durationMs,
      paused: this.paused,
      sampledAt: performance.now(),
    })
  }

  async pause() {
    this.paused = true
    await this.s.pause()
    this.tick()
  }
  async resume() {
    this.paused = false
    await this.s.resume()
    this.tick()
  }
  async next() {
    if (this.album && this.index + 1 < this.album.tracks.length) await this.play(this.album, this.family, this.index + 1)
  }
  async prev() {
    if (!this.album) return
    if (this.s.position > 3 || this.index === 0) await this.play(this.album, this.family, this.index)
    else await this.play(this.album, this.family, this.index - 1)
  }
  async stop() {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    this.synth?.stop()
    this.album = null
    this.ev.onState(null)
  }
  setVolume(v: number) {
    this.volume = v
    this.synth?.setVolume(v)
  }
}

/* ------------------------------- spotify ------------------------------- */

export class SpotifyDeck implements Deck {
  private player: SpPlayer | null = null
  private deviceId: string | null = null
  private ready: Promise<void> | null = null
  private sdkFailed = false
  private album: Album | null = null
  private poll: number | null = null
  private volume = 0.8
  private lastState: NowPlaying | null = null
  private sawPlaying = false

  constructor(private ev: DeckEvents) {}

  analyser() {
    return null
  }

  unlock() {
    void this.player?.activateElement?.()
  }

  /** Start the in-browser player early so it's ready by the first drop. */
  init() {
    this.ready ??= this.initSdk().catch((e) => {
      this.sdkFailed = true
      this.ev.onInfo?.(`${e instanceof Error ? e.message : e}. Using Spotify Connect: start Spotify on any device and rekkerd will control it.`)
    })
    return this.ready
  }

  private async initSdk() {
    await loadSdk()
    const player = new window.Spotify!.Player({
      name: 'rekkerd turntable',
      getOAuthToken: (cb) => void accessToken().then(cb),
      volume: this.volume,
    })
    this.player = player
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Spotify player did not become ready')), 15000)
      player.addListener('ready', ({ device_id }) => {
        clearTimeout(t)
        this.deviceId = device_id
        resolve()
      })
      player.addListener('not_ready', () => (this.deviceId = null))
      player.addListener('initialization_error', (e) => reject(new Error(e.message)))
      player.addListener('authentication_error', (e) => reject(new Error(e.message)))
      player.addListener('account_error', () => reject(new Error('In-browser playback needs Spotify Premium')))
      player.addListener('playback_error', (e) => this.ev.onError(e.message))
      player.addListener('player_state_changed', (s) => this.onSdkState(s))
      void player.connect().then((ok) => {
        if (!ok) reject(new Error('Spotify player could not connect'))
      })
    })
  }

  private indexOf(id: string | null | undefined, uri: string | null | undefined) {
    const a = this.album
    if (!a) return 0
    const i = a.tracks.findIndex((t) => (id && t.id === id) || (uri && t.uri === uri))
    return Math.max(0, i)
  }

  private onSdkState(s: SpPlayerState | null) {
    if (!s || !this.album) return
    const ct = s.track_window.current_track
    const np: NowPlaying = {
      trackIndex: this.indexOf(ct.linked_from?.id ?? ct.id, ct.linked_from?.uri ?? ct.uri),
      trackName: ct.name,
      positionMs: s.position,
      durationMs: s.duration,
      paused: s.paused,
      sampledAt: performance.now(),
    }
    this.emit(np)
  }

  private emit(np: NowPlaying) {
    // Detect run-out: was playing the last track, now paused at position 0.
    const last = this.lastState
    if (!np.paused) this.sawPlaying = true
    if (last && this.album && this.sawPlaying && np.paused && np.positionMs === 0 && last.trackIndex === this.album.tracks.length - 1 && np.trackIndex === 0) {
      this.lastState = null
      this.sawPlaying = false
      this.ev.onEnd()
      return
    }
    this.lastState = np
    this.ev.onState(np)
  }

  private startPolling() {
    if (this.poll !== null) return
    const run = async () => {
      if (!this.album) return
      try {
        const s = await api<{
          is_playing: boolean
          progress_ms: number
          item: { id: string; uri: string; name: string; duration_ms: number; linked_from?: { id: string; uri: string } } | null
        } | undefined>('/me/player')
        if (!s?.item) return
        this.emit({
          trackIndex: this.indexOf(s.item.linked_from?.id ?? s.item.id, s.item.linked_from?.uri ?? s.item.uri),
          trackName: s.item.name,
          positionMs: s.progress_ms,
          durationMs: s.item.duration_ms,
          paused: !s.is_playing,
          sampledAt: performance.now(),
        })
      } catch {
        /* transient */
      }
    }
    this.poll = window.setInterval(run, 2000)
    void run()
  }

  private stopPolling() {
    if (this.poll !== null) clearInterval(this.poll)
    this.poll = null
  }

  private q() {
    return this.deviceId && !this.sdkFailed ? `?device_id=${this.deviceId}` : ''
  }

  async play(album: Album, _family: Family, trackIndex = 0) {
    await this.init()
    this.album = album
    this.sawPlaying = false
    this.lastState = null
    if (album.tracks.length === 0 || album.tracks.length >= 50) {
      try {
        album.tracks = await fetchAlbumTracks(album.id)
      } catch {
        /* we'll live without a tracklist */
      }
    }
    try {
      await api(`/me/player/play${this.q()}`, {
        method: 'PUT',
        body: JSON.stringify({ context_uri: album.uri, offset: { position: trackIndex }, position_ms: 0 }),
      })
    } catch (e) {
      if (e instanceof SpotifyError && e.status === 404) {
        throw new Error('No Spotify device is available. Open Spotify on your phone or computer and try again.')
      }
      if (e instanceof SpotifyError && e.status === 403) {
        throw new Error('Spotify refused playback. Controlling playback requires Spotify Premium.')
      }
      throw e
    }
    if (!this.player || this.sdkFailed) this.startPolling()
  }

  async pause() {
    if (this.player && !this.sdkFailed) await this.player.pause()
    else await api(`/me/player/pause`, { method: 'PUT' })
    if (this.lastState) this.emit({ ...this.lastState, paused: true, sampledAt: performance.now() })
  }
  async resume() {
    if (this.player && !this.sdkFailed) await this.player.resume()
    else await api(`/me/player/play`, { method: 'PUT' })
  }
  async next() {
    if (this.player && !this.sdkFailed) await this.player.nextTrack()
    else await api(`/me/player/next`, { method: 'POST' })
  }
  async prev() {
    if (this.player && !this.sdkFailed) await this.player.previousTrack()
    else await api(`/me/player/previous`, { method: 'POST' })
  }
  async stop() {
    const had = this.album
    this.album = null
    this.stopPolling()
    this.lastState = null
    this.ev.onState(null)
    if (!had) return
    try {
      await this.pause()
    } catch {
      /* already stopped */
    }
  }
  setVolume(v: number) {
    this.volume = v
    void this.player?.setVolume(v)
  }
}
