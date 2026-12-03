# rekkerd

Your Spotify library as a crate of records in a room. Flip through albums,
pull one out to look at the cover, drag it onto the turntable, and watch the
room change: the lamp dims, the wall lights up, and the lighting moves with
the music in a style that depends on the genre.

## Run it

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173/. It starts with a **demo crate**: about 65 made-up
albums with generated covers and an in-browser synth that plays something in
the style of each genre, so everything works before you connect Spotify.

## How to use it

| | |
|---|---|
| Flip through a crate | scroll, or ← → |
| Change crate | ↑ ↓, the crate tabs, or click another crate |
| Pull a record out | click the front record (or press Enter) |
| Put it on | drag it onto the turntable, click the turntable, or press Enter |
| Drag straight from the crate | press on the front record and drag |
| Play / pause | space, or click the turntable |
| Put it back | Esc, or click anywhere empty |

The ledge on the wall shows what you played most recently. Click a record there
to pull it out.

## Connecting Spotify

Spotify requires every app to have its own Client ID. You set one up once:

1. Create an app at <https://developer.spotify.com/dashboard>. Tick **Web API**
   and **Web Playback SDK**.
2. Add the redirect URI `http://127.0.0.1:5173/`. Spotify no longer accepts
   `localhost`, so use the IP address. For a deployed copy, add that URL too.
3. Click **Connect Spotify** in the app and paste the Client ID. You can also
   put it in `.env.local` as `VITE_SPOTIFY_CLIENT_ID` (see `.env.example`).

Login uses PKCE entirely in the browser, so no server or client secret is
involved.

Some limits come from Spotify, not from rekkerd:

- **Playing in the browser needs Premium.** rekkerd registers itself as a
  Spotify Connect device called "rekkerd turntable". Without Premium it falls
  back to controlling whatever Spotify app you already have open: phone,
  desktop or speaker.
- **Development-mode apps** allow up to 5 users, each added under
  *User Management* in the dashboard, and the app owner needs Premium.
- **Genres** come from each album's artists. Spotify has been removing parts of
  the Web API for development-mode apps, so if genre lookups are refused,
  albums get the neutral "Mixed" lighting. You can choose a **Room vibe** for
  any record yourself; the choice is saved.

## Looks

The switch in the top bar changes how the room is rendered. You can also open
it in a given look with `?look=toon` or `?look=real`.

- **Classic:** the default warm, slightly grainy render.
- **Cel-shaded:** toon materials with three light bands, flat fills instead of
  wood and plaster textures, and ink outlines from a depth-and-colour edge pass.
- **Ultra-real:** physical materials (lacquered wood, glossy sleeves, surface
  grain as bump), reflections from a generated environment, ambient occlusion
  (N8AO), depth of field, and a filmic grade. It is the heaviest on the GPU.

## How the lights work

Each genre family (electronic, hip-hop, rock, metal, punk, pop, jazz, soul,
classical, ambient, folk, reggae, latin) has a profile in
[`src/genre.ts`](src/genre.ts):

- a palette
- a typical tempo
- an energy level
- how dark the room gets
- a lighting style: pulse, strobe, sweep, drift, flicker or bounce
- a pattern projected on the wall: rings, bars, waves, aurora, lasers or bokeh

What drives the lights depends on the source:

- **Demo crate:** the synth's real audio goes through an `AnalyserNode`, and
  bass, mid, treble and beat detection drive the lights.
- **Spotify:** the stream is DRM-protected, so the browser can't analyse it,
  and Spotify has retired its audio-analysis API. The lights follow a beat
  generated from the genre's tempo and locked to the playback position. To use
  the real sound instead, press **Mic** in the player bar: the lights then
  follow your microphone, which hears whatever is playing in the room.

## Code map

```
src/
  store.ts            app state (zustand): crates, held record, turntable, playback
  decks.ts            DemoDeck (synth) and SpotifyDeck (Web Playback SDK / Connect)
  genre.ts            genre → family → lighting profile
  audio/signal.ts     per-frame bass/mid/high/beat, from an analyser or generated
  demo/library.ts     generated demo albums and cover art
  demo/synth.ts       WebAudio band, one style per genre family
  spotify/            PKCE auth, Web API calls, SDK loader
  scene/              three.js room (react-three-fiber)
    Crates.tsx        crates on the credenza and the flip mechanic
    HeldRecord.tsx    the record in your hands and dragging it
    Turntable.tsx     platter, tonearm, and the sleeve on display
    Lighting.tsx      light rig, wall shader, dust
    Ledge.tsx         recently-played wall ledge
    Room.tsx          walls, floor, credenza, speakers, lamp
    looks.tsx         classic / cel-shaded / ultra-real material and effect swaps
  ui/Overlay.tsx      HTML overlay: top bar, record card, player bar
```

Add `?debug` to the URL to expose the store as `window.rekkerd`.
