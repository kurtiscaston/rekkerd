import { useEffect, useRef, useState } from 'react'
import { getFamily, isPlaying, useStore } from '../store'
import { FAMILIES, PROFILES, type Family } from '../genre'
import { getClientId, isLoggedIn, redirectUri, setClientId } from '../spotify/auth'
import { LOOKS } from '../scene/looks'

export function Overlay() {
  return (
    <div className="overlay">
      <TopBar />
      <Toast />
      <Loading />
      <HeldCard />
      <CrateNav />
      <NowPlayingBar />
      <Hint />
    </div>
  )
}

/* ------------------------------- top bar ------------------------------ */

function TopBar() {
  const source = useStore((s) => s.source)
  const count = useStore((s) => s.albums.length)
  const [open, setOpen] = useState(false)
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-dot" aria-hidden />
        rekkerd
      </div>
      <div className="source">
        <LookPicker />
        <span className={`chip ${source}`}>
          {source === 'spotify' ? 'Spotify' : 'Demo crate'} · {count} {count === 1 ? 'record' : 'records'}
        </span>
        {source === 'demo' ? (
          <button className="btn primary" onClick={() => setOpen(true)}>
            Connect Spotify
          </button>
        ) : (
          <>
            <button className="btn ghost" onClick={() => useStore.getState().loadDemo()}>
              Demo crate
            </button>
            <button className="btn ghost" onClick={() => useStore.getState().logout()}>
              Log out
            </button>
          </>
        )}
      </div>
      {open && <ConnectPanel onClose={() => setOpen(false)} />}
    </header>
  )
}

function LookPicker() {
  const look = useStore((s) => s.look)
  return (
    <div className="seg" role="radiogroup" aria-label="Look">
      {LOOKS.map((l) => (
        <button key={l.id} role="radio" aria-checked={look === l.id} className={look === l.id ? 'on' : ''} onClick={() => useStore.getState().setLook(l.id)}>
          {l.label}
        </button>
      ))}
    </div>
  )
}

function ConnectPanel({ onClose }: { onClose: () => void }) {
  const [id, setId] = useState(getClientId())
  const [copied, setCopied] = useState(false)
  const uri = redirectUri()
  const connect = () => {
    if (!id.trim()) return
    setClientId(id)
    void useStore.getState().connectSpotify()
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Connect Spotify">
        <h2>Bring your own records</h2>
        <p>
          rekkerd reads your <b>saved albums</b> and plays them through Spotify. Spotify asks every app to have its own Client ID, so you need
          to set one up once:
        </p>
        <ol>
          <li>
            Create an app at{' '}
            <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
              developer.spotify.com/dashboard
            </a>{' '}
            and tick <i>Web API</i> and <i>Web Playback SDK</i>.
          </li>
          <li>
            Add this Redirect URI:
            <span className="copy-row">
              <code>{uri}</code>
              <button
                className="btn ghost small"
                onClick={() => {
                  void navigator.clipboard.writeText(uri)
                  setCopied(true)
                }}
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </span>
          </li>
          <li>Paste the app's Client ID here:</li>
        </ol>
        <input
          className="input"
          placeholder="Client ID"
          value={id}
          onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && connect()}
          autoFocus
        />
        <p className="fine">
          Playing in the browser needs Spotify Premium. Without it, rekkerd plays on whichever Spotify app you have open (phone, desktop, speaker).
          Development-mode apps allow up to 5 users, and each one has to be added under <i>User Management</i>.
        </p>
        <div className="row end">
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={connect} disabled={!id.trim()}>
            {isLoggedIn() ? 'Load my library' : 'Log in with Spotify'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------- toast ------------------------------- */

function Toast() {
  const toast = useStore((s) => s.toast)
  const [shown, setShown] = useState<typeof toast>(null)
  useEffect(() => {
    if (!toast) return
    setShown(toast)
    const t = setTimeout(() => setShown(null), toast.kind === 'error' ? 9000 : 6000)
    return () => clearTimeout(t)
  }, [toast])
  if (!shown) return null
  return (
    <div className={`toast ${shown.kind}`} role="status" onClick={() => setShown(null)}>
      {shown.text}
    </div>
  )
}

function Loading() {
  const status = useStore((s) => s.status)
  const text = useStore((s) => s.statusText)
  if (status !== 'loading') return null
  return (
    <div className="loading">
      <div className="spinner" />
      <span>{text}</span>
    </div>
  )
}

/* ----------------------------- held record ---------------------------- */

function HeldCard() {
  const album = useStore((s) => s.albums.find((a) => a.id === s.heldId))
  const vibes = useStore((s) => s.vibes)
  const dragging = useStore((s) => s.dragging)
  useStore((s) => s.genreRev)
  if (!album) return null
  const fam = getFamily(album, vibes)
  const auto = album.family ?? null
  return (
    <aside className={`held card ${dragging ? 'faded' : ''}`}>
      <div className="eyebrow">{album.year}</div>
      <h2 className="title">{album.title}</h2>
      <div className="artist">{album.artist}</div>
      {album.tracks.length > 0 && (
        <ol className="tracks">
          {album.tracks.slice(0, 12).map((t) => (
            <li key={t.id}>
              <span>{t.name}</span>
              <span className="dur">{fmt(t.durationMs)}</span>
            </li>
          ))}
          {album.tracks.length > 12 && <li className="more">+{album.tracks.length - 12} more</li>}
        </ol>
      )}
      {album.genres.length > 0 && (
        <div className="genres">
          {album.genres.slice(0, 5).map((g) => (
            <span key={g} className="chip">
              {g}
            </span>
          ))}
        </div>
      )}
      <label className="vibe">
        <span>Room vibe</span>
        <select
          value={vibes[album.id] ?? ''}
          onChange={(e) => useStore.getState().setVibe(album.id, (e.target.value || null) as Family | null)}
        >
          <option value="">Auto · {PROFILES[auto ?? fam].label}</option>
          {FAMILIES.filter((f) => f !== 'default').map((f) => (
            <option key={f} value={f}>
              {PROFILES[f].label}
            </option>
          ))}
        </select>
        <Swatch fam={fam} />
      </label>
      <div className="row">
        <button className="btn primary" onClick={() => useStore.getState().dropOnDeck()}>
          Put it on
        </button>
        <button className="btn ghost" onClick={() => useStore.getState().putBack()}>
          Put back
        </button>
      </div>
    </aside>
  )
}

function Swatch({ fam }: { fam: Family }) {
  return (
    <span className="swatch" aria-hidden>
      {PROFILES[fam].palette.map((c) => (
        <i key={c} style={{ background: c }} />
      ))}
    </span>
  )
}

/* ------------------------------ crate nav ----------------------------- */

function CrateNav() {
  const crates = useStore((s) => s.crates)
  const crate = useStore((s) => s.crate)
  const focus = useStore((s) => s.focus[s.crate] ?? 0)
  const held = useStore((s) => !!s.heldId)
  if (!crates.length) return null
  const c = crates[crate]
  const front = c.albums[focus]
  return (
    <nav className={`cratenav ${held ? 'faded' : ''}`} aria-label="Crates">
      <div className="crate-tabs">
        {crates.map((x) => (
          <button key={x.index} className={`tab ${x.index === crate ? 'on' : ''}`} onClick={() => useStore.getState().setCrate(x.index)} title={`Crate ${x.label}`}>
            {x.label}
          </button>
        ))}
      </div>
      {front && (
        <div className="front">
          <span className="muted">
            {focus + 1}/{c.albums.length}
          </span>{' '}
          <b>{front.artist}</b> · {front.title}
        </div>
      )}
    </nav>
  )
}

/* ----------------------------- now playing ---------------------------- */

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function NowPlayingBar() {
  const album = useStore((s) => s.albums.find((a) => a.id === s.loadedId))
  const np = useStore((s) => s.nowPlaying)
  const starting = useStore((s) => s.starting)
  const playing = useStore(isPlaying)
  const phase = useStore((s) => s.phase)
  const mic = useStore((s) => s.mic)
  const volume = useStore((s) => s.volume)
  const vibes = useStore((s) => s.vibes)
  useStore((s) => s.genreRev)
  const bar = useRef<HTMLDivElement>(null)
  const time = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let raf = 0
    const tick = () => {
      const n = useStore.getState().nowPlaying
      if (n && bar.current && time.current) {
        const pos = Math.min(n.durationMs, n.positionMs + (n.paused ? 0 : performance.now() - n.sampledAt))
        bar.current.style.transform = `scaleX(${n.durationMs ? pos / n.durationMs : 0})`
        time.current.textContent = `${fmt(pos)} / ${fmt(n.durationMs)}`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  if (!album) return null
  const fam = getFamily(album, vibes)
  const s = useStore.getState()
  const status = phase === 'dropping' ? 'Cueing up…' : starting && !np ? 'Starting…' : !np ? 'Needle up' : np.paused ? 'Paused' : 'Now playing'
  return (
    <section className="np card" aria-label="Now playing">
      <img className="np-cover" src={album.coverUrl} alt="" />
      <div className="np-meta">
        <div className="eyebrow">
          {status} · <Swatch fam={fam} /> {PROFILES[fam].label}
        </div>
        <div className="np-track">{np?.trackName ?? album.title}</div>
        <div className="np-artist">
          {album.artist} — {album.title}
        </div>
        <div className="np-progress">
          <div className="np-bar">
            <div ref={bar} className="np-fill" />
          </div>
          <span ref={time} className="np-time" />
        </div>
      </div>
      <div className="np-controls">
        <button className="icon" onClick={() => s.prev()} aria-label="Previous track" disabled={!np}>
          ⏮
        </button>
        <button className="icon big" onClick={() => s.togglePlay()} aria-label={playing ? 'Pause' : 'Play'} disabled={phase !== 'loaded'}>
          {playing ? '⏸' : '▶'}
        </button>
        <button className="icon" onClick={() => s.next()} aria-label="Next track" disabled={!np}>
          ⏭
        </button>
        <button className="icon" onClick={() => s.eject()} aria-label="Take the record off" title="Take the record off">
          ⏏
        </button>
      </div>
      <div className="np-extra">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => s.setVolume(Number(e.target.value))}
          aria-label="Volume"
        />
        <button
          className={`btn ghost small ${mic ? 'on' : ''}`}
          onClick={() => void s.toggleMic()}
          title="Let the lights follow the real sound in your room, picked up by your microphone"
        >
          {mic ? '● Mic' : 'Mic'}
        </button>
      </div>
    </section>
  )
}

/* -------------------------------- hints ------------------------------- */

function Hint() {
  const held = useStore((s) => !!s.heldId)
  const dragging = useStore((s) => s.dragging)
  const over = useStore((s) => s.overDeck)
  const hasCrates = useStore((s) => s.crates.length > 0)
  const loaded = useStore((s) => !!s.loadedId)
  if (!hasCrates) return null
  const text = dragging
    ? over
      ? 'Let go to drop it on the platter'
      : 'Carry it over to the turntable'
    : held
      ? 'Drag it onto the turntable · Enter to put it on · Esc to put it back'
      : `Scroll or ← → to flip · click or drag the front record out · ↑ ↓ change crate${loaded ? ' · space to play/pause' : ''}`
  return <div className="hint">{text}</div>
}
