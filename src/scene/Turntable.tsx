import { useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore, isPlaying, getProfile } from '../store'
import { coverTexture, grooveTexture, woodTexture } from './textures'
import { Sleeve } from './Sleeve'
import { CREDENZA, DECK_POS, PLATTER_Y, PLINTH, VINYL_R, WALL_Z } from './layout'
import { frame } from '../audio/signal'

const damp = THREE.MathUtils.damp
const RPM_33 = (33.333 / 60) * Math.PI * 2

/* Tonearm geometry (relative to the plinth centre, on its top surface). */
const PIVOT = new THREE.Vector2(0.172, -0.122)
const ARM_L = 0.236
const REST_ANGLE = 0.04

/** Arm angle (rotation about Y) that puts the stylus at radius r from the spindle. */
const angleTable: { phi: number; r: number }[] = []
for (let phi = REST_ANGLE; phi > -1.3; phi -= 0.002) {
  const x = PIVOT.x + ARM_L * Math.sin(phi)
  const z = PIVOT.y + ARM_L * Math.cos(phi)
  angleTable.push({ phi, r: Math.hypot(x, z) })
}
function angleForRadius(r: number) {
  for (const e of angleTable) if (e.r <= r) return e.phi
  return angleTable[angleTable.length - 1].phi
}
const LEAD_IN = 0.146
const RUN_OUT = 0.062

export function Turntable() {
  const loadedId = useStore((s) => s.loadedId)
  const album = useStore((s) => s.albums.find((a) => a.id === s.loadedId))
  const heldId = useStore((s) => s.heldId)

  const platter = useRef<THREE.Group>(null)
  const vinyl = useRef<THREE.Group>(null)
  const arm = useRef<THREE.Group>(null)
  const armLift = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const omega = useRef(0)

  const mats = useMemo(() => {
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#3d2614', 7), roughness: 0.55 })
    const top = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.45, metalness: 0.3 })
    const alu = new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.28, metalness: 0.95 })
    const chrome = new THREE.MeshStandardMaterial({ color: '#e8e8ea', roughness: 0.15, metalness: 1 })
    const black = new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: 0.7 })
    const vinylMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: grooveTexture(),
      roughness: 0.32,
      metalness: 0.2,
      clearcoat: 0.8,
      clearcoatRoughness: 0.35,
    })
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, opacity: 0, toneMapped: false })
    return { wood, top, alu, chrome, black, vinylMat, ringMat }
  }, [])

  const labelMat = useMemo(() => {
    const map = album ? coverTexture(album.coverUrl) : null
    return new THREE.MeshStandardMaterial({ map, color: map ? '#ffffff' : (album?.tint ?? '#888'), roughness: 0.6 })
  }, [album])

  useFrame((_, dt) => {
    const s = useStore.getState()
    const playing = isPlaying(s)

    // Platter spin-up/down like a real belt drive.
    omega.current = damp(omega.current, playing ? RPM_33 : 0, playing ? 1.6 : 0.9, dt)
    if (platter.current) platter.current.rotation.y -= omega.current * dt

    // Record lowering onto the spindle.
    if (vinyl.current) vinyl.current.position.y = damp(vinyl.current.position.y, 0, 5, dt)

    // Tonearm.
    let target = REST_ANGLE
    let lift = 0
    const np = s.nowPlaying
    if (s.phase === 'loaded' && (np || s.starting)) {
      const tracks = Math.max(1, s.albums.find((a) => a.id === s.loadedId)?.tracks.length ?? 1)
      let progress = 0
      if (np) {
        const pos = np.positionMs + (np.paused ? 0 : performance.now() - np.sampledAt)
        progress = (np.trackIndex + Math.min(1, pos / Math.max(1, np.durationMs))) / tracks
      }
      target = angleForRadius(LEAD_IN - (LEAD_IN - RUN_OUT) * progress)
      lift = !np || np.paused ? 0.035 : 0
    } else if (s.phase === 'dropping') {
      target = angleForRadius(LEAD_IN + 0.004)
      lift = 0.035
    }
    if (arm.current) arm.current.rotation.y = damp(arm.current.rotation.y, target, 2.2, dt)
    if (armLift.current) armLift.current.rotation.x = damp(armLift.current.rotation.x, -lift * 3, 6, dt)

    // Drop-target glow.
    const profile = getProfile(s.albums.find((a) => a.id === s.loadedId), s.vibes)
    const glow = s.overDeck ? 0.9 : s.heldId ? 0.25 + 0.15 * Math.sin(performance.now() / 300) : playing ? 0.15 * frame.beat : 0
    mats.ringMat.opacity = damp(mats.ringMat.opacity, glow, 10, dt)
    mats.ringMat.color.set(s.heldId ? '#ffcf8a' : profile.palette[0])
    if (ring.current) ring.current.visible = mats.ringMat.opacity > 0.01
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const s = useStore.getState()
    if (s.heldId) s.dropOnDeck()
    else if (s.loadedId) s.togglePlay()
  }
  const setCursor = (c: string) => () => (document.body.style.cursor = c)

  return (
    <group position={DECK_POS}>
      <group onClick={onClick} onPointerOver={setCursor('pointer')} onPointerOut={setCursor('')}>
        {/* Plinth */}
        <mesh material={mats.wood} position={[0, PLINTH.h / 2 + 0.012, 0]} castShadow receiveShadow>
          <boxGeometry args={[PLINTH.w, PLINTH.h - 0.012, PLINTH.d]} />
        </mesh>
        <mesh material={mats.top} position={[0, PLINTH.h + 0.001, 0]} receiveShadow>
          <boxGeometry args={[PLINTH.w - 0.004, 0.004, PLINTH.d - 0.004]} />
        </mesh>
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
          <mesh key={i} material={mats.black} position={[x * (PLINTH.w / 2 - 0.04), 0.006, z * (PLINTH.d / 2 - 0.04)]}>
            <cylinderGeometry args={[0.022, 0.026, 0.012, 20]} />
          </mesh>
        ))}
        {/* Start/stop + speed buttons and a pilot light */}
        <mesh material={mats.alu} position={[-PLINTH.w / 2 + 0.045, PLINTH.h + 0.005, PLINTH.d / 2 - 0.04]}>
          <cylinderGeometry args={[0.016, 0.016, 0.008, 24]} />
        </mesh>
        <PilotLight />

        {/* Platter (spins) */}
        <group ref={platter} position={[-0.035, 0, 0]}>
          <mesh material={mats.alu} position={[0, PLINTH.h + 0.011, 0]} castShadow>
            <cylinderGeometry args={[0.158, 0.158, 0.02, 72]} />
          </mesh>
          <mesh material={mats.black} position={[0, PLATTER_Y - 0.0005, 0]}>
            <cylinderGeometry args={[0.15, 0.15, 0.003, 72]} />
          </mesh>
          <mesh material={mats.chrome} position={[0, PLATTER_Y + 0.012, 0]}>
            <cylinderGeometry args={[0.0035, 0.0035, 0.026, 12]} />
          </mesh>
          {loadedId && album && (
            <group ref={vinyl} key={loadedId} position={[0, 0.32, 0]}>
              <mesh material={mats.vinylMat} position={[0, PLATTER_Y + 0.002, 0]} castShadow>
                <cylinderGeometry args={[VINYL_R, VINYL_R, 0.0022, 96]} />
              </mesh>
              <mesh material={labelMat} position={[0, PLATTER_Y + 0.0034, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.05, 64]} />
              </mesh>
            </group>
          )}
        </group>
        {/* Glow ring shows where to drop */}
        <mesh ref={ring} material={mats.ringMat} position={[-0.035, PLINTH.h + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.165, 0.178, 96]} />
        </mesh>

        {/* Tonearm */}
        <group position={[PIVOT.x - 0.035, PLINTH.h, PIVOT.y]}>
          <mesh material={mats.black} position={[0, 0.012, 0]}>
            <cylinderGeometry args={[0.026, 0.03, 0.024, 32]} />
          </mesh>
          <group ref={arm} rotation={[0, REST_ANGLE, 0]}>
            <group ref={armLift} position={[0, 0.042, 0]}>
              <mesh material={mats.chrome} position={[0, 0, -0.03]}>
                <cylinderGeometry args={[0.014, 0.014, 0.03, 24]} />
              </mesh>
              <mesh material={mats.chrome} position={[0, 0, ARM_L / 2 - 0.01]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.0035, 0.0035, ARM_L, 12]} />
              </mesh>
              {/* Headshell, angled like an S-arm */}
              <group position={[0, -0.006, ARM_L - 0.005]} rotation={[0, 0.38, 0]}>
                <mesh material={mats.black} position={[0, 0, 0.012]}>
                  <boxGeometry args={[0.014, 0.008, 0.034]} />
                </mesh>
                <mesh material={mats.alu} position={[0, -0.009, 0.014]}>
                  <boxGeometry args={[0.009, 0.01, 0.014]} />
                </mesh>
              </group>
            </group>
          </group>
          {/* Arm rest */}
          <mesh material={mats.black} position={[0.004, 0.02, 0.19]}>
            <cylinderGeometry args={[0.005, 0.005, 0.04, 12]} />
          </mesh>
        </group>
      </group>

      {/* The sleeve of whatever's playing, leaning on the wall behind */}
      {album && (
        <group position={[-0.02, 0, WALL_Z - DECK_POS.z + 0.045]} rotation={[-0.1, 0, 0]}>
          <Sleeve album={album} />
        </group>
      )}

      {/* An invisible, generous drop target for raycasting while holding a record */}
      {heldId && (
        <mesh position={[0, 0.2, 0]} onClick={onClick} visible={false}>
          <boxGeometry args={[PLINTH.w * 1.3, 0.4, PLINTH.d * 1.4]} />
        </mesh>
      )}
    </group>
  )
}

function PilotLight() {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff5a1f', toneMapped: false }), [])
  useFrame(() => {
    const on = isPlaying(useStore.getState())
    mat.color.set(on ? '#ff5a1f' : '#3a1206')
  })
  return (
    <mesh material={mat} position={[-PLINTH.w / 2 + 0.085, PLINTH.h + 0.004, PLINTH.d / 2 - 0.04]}>
      <sphereGeometry args={[0.004, 12, 12]} />
    </mesh>
  )
}

export const DECK_TOP_Y = CREDENZA.top + PLATTER_Y
