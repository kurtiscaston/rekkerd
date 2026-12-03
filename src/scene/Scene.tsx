import { Suspense, useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, BrightnessContrast, ChromaticAberration, DepthOfField, EffectComposer, HueSaturation, N8AO, Noise, Vignette } from '@react-three/postprocessing'
import { Ink, LookMaterials, RealEnvironment, type Look } from './looks'
import * as THREE from 'three'
import { Room } from './Room'
import { Crates } from './Crates'
import { Turntable } from './Turntable'
import { HeldRecord } from './HeldRecord'
import { Ledge } from './Ledge'
import { Conductor, Dust, Lights, WallVisualizer } from './Lighting'
import { CAMERA_POS, CAMERA_TARGET } from './layout'
import { setMaxAnisotropy } from './textures'
import { frame } from '../audio/signal'
import { useStore } from '../store'

const look = new THREE.Vector3()
const want = new THREE.Vector3()

/** Gentle parallax with the mouse, a slow drift while music plays. */
function CameraRig() {
  const { camera, size, gl } = useThree()
  useEffect(() => setMaxAnisotropy(gl.capabilities.getMaxAnisotropy()), [gl])
  useEffect(() => {
    // /?debug exposes a world→screen helper for automated UI tests.
    if (!new URLSearchParams(location.search).has('debug')) return
    Object.assign(window, {
      rekkerdProject: (x: number, y: number, z: number) => {
        const v = new THREE.Vector3(x, y, z).project(camera)
        return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height }
      },
    })
  }, [camera, size])
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    // Portrait screens: step back and widen so the crate + deck still fit.
    const aspect = size.width / size.height
    cam.fov = aspect < 1 ? 58 : aspect < 1.4 ? 50 : 42
    cam.updateProjectionMatrix()
  }, [camera, size])
  useFrame((state, dt) => {
    const s = useStore.getState()
    const aspect = size.width / size.height
    const back = aspect < 0.7 ? 1.15 : aspect < 1 ? 0.65 : aspect < 1.4 ? 0.25 : 0
    const p = state.pointer
    const calm = s.dragging || s.heldId ? 0.25 : 1
    const drift = frame.dim * 0.04
    const t = state.clock.elapsedTime
    want.set(
      CAMERA_POS.x + (aspect < 1 ? 0.05 : 0) + p.x * 0.06 * calm + Math.sin(t * 0.13) * drift,
      CAMERA_POS.y + p.y * 0.03 * calm + back * 0.25 + Math.sin(t * 0.11) * drift * 0.5,
      CAMERA_POS.z + back,
    )
    const k = 1 - Math.exp(-dt * 2.5)
    camera.position.lerp(want, k)
    look.set(CAMERA_TARGET.x + (aspect < 1 ? 0.05 : 0), CAMERA_TARGET.y + (aspect < 1 ? 0.05 : 0), CAMERA_TARGET.z)
    camera.lookAt(look)
  })
  return null
}

const LOOK_BG: Record<Look, string> = { classic: '#0b0908', toon: '#1b1220', real: '#060504' }

function Effects({ look }: { look: Look }) {
  if (look === 'toon') {
    return (
      <EffectComposer multisampling={0} key="toon">
        <Ink thickness={2} />
        <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.8} luminanceSmoothing={0.15} />
        <HueSaturation saturation={0.08} />
        <Vignette eskil={false} offset={0.35} darkness={0.45} />
      </EffectComposer>
    )
  }
  if (look === 'real') {
    return (
      <EffectComposer multisampling={0} key="real">
        <N8AO aoRadius={0.35} distanceFalloff={0.6} intensity={3} quality="high" halfRes={false} />
        <DepthOfField worldFocusDistance={1.8} worldFocusRange={1.1} bokehScale={2.2} />
        <Bloom mipmapBlur intensity={0.45} luminanceThreshold={0.85} luminanceSmoothing={0.3} />
        <BrightnessContrast brightness={0.02} contrast={0.14} />
        <ChromaticAberration offset={new THREE.Vector2(0.0006, 0.0004)} radialModulation modulationOffset={0.3} />
        <Noise opacity={0.025} />
        <Vignette eskil={false} offset={0.25} darkness={0.85} />
      </EffectComposer>
    )
  }
  return (
    <EffectComposer multisampling={4} key="classic">
      <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.75} luminanceSmoothing={0.2} />
      <Noise opacity={0.035} />
      <Vignette eskil={false} offset={0.2} darkness={0.75} />
    </EffectComposer>
  )
}

export function Scene() {
  const look = useStore((s) => s.look)
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: CAMERA_POS.toArray(), fov: 42, near: 0.05, far: 30 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl, camera }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
        camera.lookAt(CAMERA_TARGET)
      }}
      onPointerMissed={() => {
        const s = useStore.getState()
        if (s.heldId && !s.dragging) s.putBack()
      }}
    >
      <color attach="background" args={[LOOK_BG[look]]} />
      <fog attach="fog" args={[LOOK_BG[look], 4, 11]} />
      <Conductor />
      <CameraRig />
      <LookMaterials look={look} />
      {look === 'real' && <RealEnvironment dimTarget={0.85} />}
      <Suspense fallback={null}>
        <Lights />
        <Room />
        <WallVisualizer />
        <Ledge />
        <Crates />
        <Turntable />
        <HeldRecord />
        <Dust />
      </Suspense>
      <Effects look={look} />
    </Canvas>
  )
}
