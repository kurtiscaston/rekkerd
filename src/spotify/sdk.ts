/** Minimal typings + loader for the Spotify Web Playback SDK. */

export interface SpPlayerState {
  paused: boolean
  position: number
  duration: number
  track_window: {
    current_track: { id: string | null; uri: string; name: string; linked_from?: { id: string | null; uri: string | null } }
  }
}

export interface SpPlayer {
  connect(): Promise<boolean>
  disconnect(): void
  addListener(ev: 'ready' | 'not_ready', cb: (d: { device_id: string }) => void): boolean
  addListener(ev: 'player_state_changed', cb: (s: SpPlayerState | null) => void): boolean
  addListener(ev: 'initialization_error' | 'authentication_error' | 'account_error' | 'playback_error', cb: (e: { message: string }) => void): boolean
  getCurrentState(): Promise<SpPlayerState | null>
  setVolume(v: number): Promise<void>
  pause(): Promise<void>
  resume(): Promise<void>
  togglePlay(): Promise<void>
  nextTrack(): Promise<void>
  previousTrack(): Promise<void>
  activateElement?(): Promise<void>
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void
    Spotify?: {
      Player: new (opts: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume?: number }) => SpPlayer
    }
  }
}

let loading: Promise<void> | null = null

export function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve()
    const s = document.createElement('script')
    s.src = 'https://sdk.scdn.co/spotify-player.js'
    s.async = true
    s.onerror = () => reject(new Error('Could not load the Spotify Web Playback SDK'))
    document.head.appendChild(s)
    setTimeout(() => reject(new Error('Spotify Web Playback SDK timed out')), 15000)
  })
  return loading
}
