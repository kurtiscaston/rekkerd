import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { frame, updateSignal } from '../audio/signal'
import { getProfile, isPlaying, useStore } from '../store'
import { PROFILES, type Profile } from '../genre'
import { CREDENZA, DECK_POS, WALL_Z } from './layout'
import { LAMP_POS, lampShadeMat } from './Room'
import { dotTexture } from './textures'

const damp = THREE.MathUtils.damp

/**
 * Live, smoothed copy of the current profile so palette changes cross-fade
 * instead of snapping when a new record goes on.
 */
const live = {
  c: [new THREE.Color(), new THREE.Color(), new THREE.Color()] as THREE.Color[],
  target: PROFILES.default,
}
PROFILES.default.palette.forEach((p, i) => live.c[i].set(p))
const tmp = new THREE.Color()

function currentProfile(): Profile {
  const s = useStore.getState()
  return getProfile(
    s.albums.find((a) => a.id === (s.loadedId ?? s.heldId)),
    s.vibes,
  )
}

/** Runs first each frame: advances the audio signal and palette. */
export function Conductor() {
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const s = useStore.getState()
    const playing = isPlaying(s)
    const profile = currentProfile()
    live.target = profile
    const np = s.nowPlaying
    const pos = np ? (np.positionMs + (np.paused ? 0 : performance.now() - np.sampledAt)) / 1000 : null
    updateSignal(dt, playing, profile, pos)
    for (let i = 0; i < 3; i++) live.c[i].lerp(tmp.set(profile.palette[i]), 1 - Math.exp(-dt * 1.5))
  }, -1)
  return null
}

/* ------------------------------- the rig ------------------------------ */

export function Lights() {
  const hemi = useRef<THREE.HemisphereLight>(null)
  const lamp = useRef<THREE.PointLight>(null)
  const moon = useRef<THREE.DirectionalLight>(null)
  const washL = useRef<THREE.PointLight>(null)
  const washC = useRef<THREE.PointLight>(null)
  const washR = useRef<THREE.PointLight>(null)
  const under = useRef<THREE.PointLight>(null)
  const spot = useRef<THREE.SpotLight>(null)
  const deckLight = useRef<THREE.PointLight>(null)
  const spotTarget = useMemo(() => {
    const o = new THREE.Object3D()
    o.position.set(DECK_POS.x, DECK_POS.y, DECK_POS.z)
    return o
  }, [])

  useFrame((_, dt) => {
    const p = live.target
    const f = frame
    const d = f.dim
    const t = f.t
    const e = p.energy
    const [c1, c2, c3] = live.c

    // Room lights fade as the music takes over.
    const roomK = 1 - d * p.dim
    let lampK = roomK
    if (p.style === 'flicker') lampK = Math.max(roomK, d * (0.28 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7) + 0.15 * f.mid))
    const look = useStore.getState().look
    const fill = look === 'toon' ? 1.5 : look === 'real' ? 0.45 : 1
    if (hemi.current) hemi.current.intensity = (0.25 + 0.55 * roomK) * fill
    if (lamp.current) lamp.current.intensity = 9 * lampK
    lampShadeMat.emissiveIntensity = 0.1 + 1.6 * lampK
    if (moon.current) moon.current.intensity = 0.25 + 0.2 * d

    // Mood lights.
    let l = 0
    let c = 0
    let r = 0
    const beat = f.beat
    switch (p.style) {
      case 'pulse':
        l = r = 0.35 + 0.9 * f.bass + 0.6 * beat
        c = 0.3 + 0.8 * f.mid
        break
      case 'strobe': {
        const flash = Math.pow(beat, 5)
        l = r = 0.25 + 0.6 * f.bass + 3 * flash
        c = 0.2 + 2.5 * flash
        break
      }
      case 'sweep':
        l = 0.3 + 1.1 * f.bass * (0.5 + 0.5 * Math.sin(t * 1.7))
        r = 0.3 + 1.1 * f.bass * (0.5 + 0.5 * Math.sin(t * 1.7 + Math.PI))
        c = 0.3 + 0.8 * f.high + 0.6 * beat
        break
      case 'drift':
        l = 0.5 + 0.35 * Math.sin(t * 0.31) + 0.3 * f.mid
        r = 0.5 + 0.35 * Math.sin(t * 0.27 + 2) + 0.3 * f.mid
        c = 0.4 + 0.3 * Math.sin(t * 0.21 + 4)
        break
      case 'flicker':
        l = 0.35 + 0.25 * f.mid + 0.08 * Math.sin(t * 13) * Math.sin(t * 5.3)
        r = 0.35 + 0.25 * f.mid + 0.08 * Math.sin(t * 11 + 1) * Math.sin(t * 4.1)
        c = 0.25 + 0.4 * f.bass
        break
      case 'bounce': {
        const odd = f.beatCount % 2 === 1
        l = 0.25 + (odd ? 1.3 * beat : 0.2 * beat) + 0.4 * f.bass
        r = 0.25 + (odd ? 0.2 * beat : 1.3 * beat) + 0.4 * f.bass
        c = 0.3 + 0.6 * f.mid
        break
      }
    }
    const k = d * (0.6 + 0.6 * e)
    // Colour choice per light; sweep and bounce rotate the palette on beats.
    const rot = p.style === 'sweep' || p.style === 'bounce' ? f.beatCount % 3 : 0
    const pal = [c1, c2, c3]
    const cl = pal[rot % 3]
    const cc = pal[(rot + 2) % 3]
    const cr = pal[(rot + 1) % 3]
    if (washL.current) {
      washL.current.intensity = 3.2 * l * k
      washL.current.color.copy(cl)
    }
    if (washR.current) {
      washR.current.intensity = 3.2 * r * k
      washR.current.color.copy(cr)
    }
    if (washC.current) {
      washC.current.intensity = 2.2 * c * k
      washC.current.color.copy(cc)
    }
    if (under.current) {
      under.current.intensity = 1.8 * (0.4 + f.bass) * k
      under.current.color.copy(c1)
    }
    if (deckLight.current) {
      deckLight.current.intensity = 0.6 * d + 0.5 * f.beat * k
      deckLight.current.color.copy(c3).lerp(tmp.set('#ffffff'), 0.4)
    }
    if (spot.current) {
      const sweepAmt = p.style === 'sweep' ? 0.9 : p.style === 'drift' ? 0.3 : 0.15
      spotTarget.position.x = DECK_POS.x - 0.6 + Math.sin(t * 0.7) * sweepAmt
      spotTarget.position.z = DECK_POS.z + Math.cos(t * 0.53) * 0.3
      spotTarget.updateMatrixWorld()
      spot.current.intensity = damp(spot.current.intensity, (4 + 10 * f.high * e + 6 * beat * e) * d, 10, dt)
      spot.current.color.copy(c2)
    }
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={['#ffe9cf', '#2a1d14', 0.8]} />
      {/* Cool moonlight from an unseen window, front-left */}
      <directionalLight ref={moon} position={[-3, 3, 2.5]} intensity={0.3} color="#7f9bd6" />
      <pointLight
        ref={lamp}
        position={LAMP_POS}
        color="#ffb06a"
        intensity={9}
        distance={8}
        decay={1.6}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.002}
      />
      {/* Wall wash behind the credenza */}
      <pointLight ref={washL} position={[-0.5, CREDENZA.top + 0.3, WALL_Z + 0.1]} intensity={0} distance={2.6} decay={1.5} />
      <pointLight ref={washC} position={[0.25, CREDENZA.top + 0.5, WALL_Z + 0.12]} intensity={0} distance={2.4} decay={1.5} />
      <pointLight ref={washR} position={[1.15, CREDENZA.top + 0.3, WALL_Z + 0.1]} intensity={0} distance={2.6} decay={1.5} />
      {/* Glow spilling from under the credenza onto the floor */}
      <pointLight ref={under} position={[0, 0.08, CREDENZA.z1 - 0.1]} intensity={0} distance={1.8} decay={1.5} />
      <pointLight ref={deckLight} position={[DECK_POS.x, DECK_POS.y + 0.55, DECK_POS.z + 0.2]} intensity={0} distance={1.2} decay={2} />
      <primitive object={spotTarget} />
      <spotLight ref={spot} position={[0.2, 2.7, 0.3]} angle={0.42} penumbra={0.85} intensity={0} distance={5} decay={1.4} target={spotTarget} />
    </>
  )
}

/* --------------------------- wall projection -------------------------- */

const wallVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const wallFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime, uBass, uMid, uHigh, uBeat, uDim, uAspect, uMode, uEnergy;
uniform vec3 uC1, uC2, uC3;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; }
  return v;
}

vec3 rings(vec2 p) {
  float r = length(p);
  float t = uTime;
  vec3 col = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float rr = fract(t * 0.18 + fi * 0.25) * 1.6;
    float w = 0.012 + 0.05 * uBass;
    float ring = smoothstep(w, 0.0, abs(r - rr)) * (1.0 - rr / 1.6);
    col += ring * mix(uC1, uC2, fi / 3.0);
  }
  col += uC3 * smoothstep(0.5, 0.0, r) * (0.2 + 0.8 * uBeat);
  return col;
}

vec3 bars(vec2 p, vec2 uv) {
  float n = 24.0;
  float x = abs(uv.x - 0.5) * 2.0;
  float id = floor(x * n);
  float band = id / n;
  float lvl = mix(uBass, mix(uMid, uHigh, smoothstep(0.4, 1.0, band)), smoothstep(0.0, 0.4, band));
  float h = 0.08 + lvl * (0.55 + 0.45 * noise(vec2(id * 3.1, uTime * 3.0)));
  h *= 0.8 + 0.4 * uBeat;
  float inBar = step(fract(x * n), 0.72);
  float y = uv.y;
  float bar = inBar * smoothstep(h, h - 0.02, y);
  vec3 c = mix(uC1, uC2, y / max(h, 0.01));
  float cap = inBar * smoothstep(0.015, 0.0, abs(y - h - 0.03));
  return c * bar * 0.9 + uC3 * cap;
}

vec3 waves(vec2 p) {
  vec3 col = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float y = sin(p.x * (2.0 + fi * 0.7) + uTime * (0.6 + fi * 0.15) + fi) * (0.12 + 0.18 * uBass) + (fi - 2.0) * 0.12;
    float w = 0.006 + 0.018 * uMid;
    float line = smoothstep(w * 6.0, 0.0, abs(p.y - y));
    col += line * mix(uC1, uC2, fi / 4.0) * 0.55;
  }
  return col;
}

vec3 aurora(vec2 p) {
  float t = uTime * 0.12;
  float n = fbm(vec2(p.x * 1.5 + t, p.y * 0.6 - t * 0.5));
  float curtain = smoothstep(0.35, 0.75, fbm(vec2(p.x * 3.0 + n * 2.0, t * 2.0)));
  float fade = smoothstep(-0.7, 0.2, p.y) * smoothstep(0.9, 0.1, p.y);
  vec3 c = mix(uC1, uC2, n);
  c = mix(c, uC3, smoothstep(0.6, 0.9, n));
  return c * curtain * fade * (0.6 + 0.6 * uMid);
}

vec3 lasers(vec2 p) {
  vec2 o = vec2(0.0, -0.75);
  vec2 d = p - o;
  float a = atan(d.x, d.y);
  float r = length(d);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float ang = sin(uTime * (0.5 + fi * 0.13) + fi * 1.7) * 1.1;
    float beam = smoothstep(0.02 + 0.03 * uHigh, 0.0, abs(a - ang)) * smoothstep(1.8, 0.2, r);
    col += beam * mix(uC1, uC2, fract(fi * 0.37)) * (0.4 + 1.2 * uBeat);
  }
  col += uC3 * smoothstep(0.25, 0.0, length(p - o)) * uBass;
  return col;
}

vec3 bokeh(vec2 p) {
  vec3 col = vec3(0.0);
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    vec2 c = vec2(hash(vec2(fi, 1.0)) * 2.0 - 1.0, hash(vec2(fi, 7.0)) * 1.2 - 0.6);
    c.x *= uAspect * 0.9;
    c += 0.12 * vec2(sin(uTime * 0.3 + fi), cos(uTime * 0.23 + fi * 1.3));
    float s = 0.08 + 0.14 * hash(vec2(fi, 3.0));
    s *= 0.8 + 0.5 * (mod(fi, 3.0) < 1.0 ? uBass : uMid);
    float d = length(p - c);
    float disc = smoothstep(s, s * 0.8, d) * 0.35 + smoothstep(s, s * 0.92, d) * smoothstep(s * 0.8, s, d) * 0.4;
    col += disc * (mod(fi, 3.0) < 1.0 ? uC1 : mod(fi, 3.0) < 2.0 ? uC2 : uC3);
  }
  return col;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  p.x *= uAspect;
  vec3 col;
  int m = int(uMode + 0.5);
  if (m == 0) col = rings(p);
  else if (m == 1) col = bars(p, vUv);
  else if (m == 2) col = waves(p);
  else if (m == 3) col = aurora(p);
  else if (m == 4) col = lasers(p);
  else col = bokeh(p);

  // A soft colour wash so the wall is never just black.
  float glow = smoothstep(1.3, 0.0, length(p * vec2(0.6, 1.0)));
  col += glow * mix(uC1, uC2, 0.5 + 0.5 * sin(uTime * 0.2)) * (0.08 + 0.22 * uBass);

  // Fade edges so it reads as light on plaster, not a screen.
  float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
  gl_FragColor = vec4(col * edge * uDim, 1.0);
}
`

export function WallVisualizer() {
  const W = 3.6
  const H = 1.7
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: wallVert,
        fragmentShader: wallFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uMid: { value: 0 },
          uHigh: { value: 0 },
          uBeat: { value: 0 },
          uDim: { value: 0 },
          uEnergy: { value: 0.5 },
          uAspect: { value: W / H },
          uMode: { value: 0 },
          uC1: { value: new THREE.Color() },
          uC2: { value: new THREE.Color() },
          uC3: { value: new THREE.Color() },
        },
      }),
    [],
  )
  const mesh = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const u = mat.uniforms
    const p = live.target
    u.uTime.value = frame.t
    u.uBass.value = frame.bass
    u.uMid.value = frame.mid
    u.uHigh.value = frame.high
    u.uBeat.value = frame.beat
    u.uDim.value = frame.dim * 1.3
    u.uEnergy.value = p.energy
    u.uMode.value = p.projection
    u.uC1.value.copy(live.c[0])
    u.uC2.value.copy(live.c[1])
    u.uC3.value.copy(live.c[2])
    if (mesh.current) mesh.current.visible = frame.dim > 0.01
  })
  return (
    <mesh ref={mesh} material={mat} position={[0.15, CREDENZA.top + 0.25 + H / 2, WALL_Z + 0.004]} renderOrder={2}>
      <planeGeometry args={[W, H]} />
    </mesh>
  )
}

/* -------------------------------- dust -------------------------------- */

export function Dust({ count = 420 }: { count?: number }) {
  const ref = useRef<THREE.Points>(null)
  const { geo, base } = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(count * 3)
    const base = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      base[i * 4] = -1.4 + Math.random() * 3.4
      base[i * 4 + 1] = 0.2 + Math.random() * 2
      base[i * 4 + 2] = WALL_Z + 0.1 + Math.random() * 1.6
      base[i * 4 + 3] = Math.random() * 100
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    return { geo: g, base }
  }, [count])
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.012,
        map: dotTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.2,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    [],
  )
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const pos = geo.attributes.position as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    const lift = frame.bass * frame.dim * 0.02
    for (let i = 0; i < count; i++) {
      const s = base[i * 4 + 3]
      arr[i * 3] = base[i * 4] + Math.sin(t * 0.07 + s) * 0.15
      arr[i * 3 + 1] = base[i * 4 + 1] + Math.sin(t * 0.05 + s * 1.3) * 0.2 + lift * Math.sin(s)
      arr[i * 3 + 2] = base[i * 4 + 2] + Math.cos(t * 0.06 + s * 0.7) * 0.15
    }
    pos.needsUpdate = true
    mat.color.copy(live.c[1]).lerp(tmp.set('#ffe7c4'), 1 - frame.dim)
    mat.opacity = 0.12 + frame.dim * (0.25 + 0.5 * frame.high)
    mat.size = 0.01 + frame.dim * 0.008 * (1 + frame.beat)
  })
  return <points ref={ref} geometry={geo} material={mat} />
}
