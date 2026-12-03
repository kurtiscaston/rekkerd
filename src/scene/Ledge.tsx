import { useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../store'
import { Sleeve } from './Sleeve'
import { SLEEVE, WALL_Z, recordObjects } from './layout'
import { woodTexture } from './textures'

const LEDGE_Y = 1.1
const X0 = -0.72
const X1 = 1.06
const SLOTS = 5
const damp = THREE.MathUtils.damp

/**
 * A picture ledge on the wall, records displayed face-out: the last things
 * you played, topped up with a few picks from the crates.
 */
export function Ledge() {
  const albums = useStore((s) => s.albums)
  const recent = useStore((s) => s.recent)
  const heldId = useStore((s) => s.heldId)
  const loadedId = useStore((s) => s.loadedId)

  const shown = useMemo(() => {
    const byId = new Map(albums.map((a) => [a.id, a]))
    // The record on the platter is on display behind the turntable instead.
    const out = recent.filter((id) => id !== loadedId).map((id) => byId.get(id)).filter((a) => !!a)
    // Top up with evenly spaced picks so the ledge is never bare.
    for (let k = 0; out.length < SLOTS && k < albums.length; k++) {
      const a = albums[Math.floor(((k * 7 + 3) % SLOTS) * (albums.length / SLOTS) + k / SLOTS) % albums.length]
      if (a && !out.includes(a) && a.id !== loadedId) out.push(a)
    }
    return out.slice(0, SLOTS)
  }, [albums, recent, loadedId])

  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: woodTexture('#3d2614', 31), roughness: 0.55 }), [])
  const W = X1 - X0
  if (!albums.length) return null
  return (
    <group position={[0, LEDGE_Y, WALL_Z]}>
      {/* Shelf board with a front lip */}
      <mesh material={mat} position={[(X0 + X1) / 2, -0.01, 0.06]} castShadow receiveShadow>
        <boxGeometry args={[W, 0.02, 0.12]} />
      </mesh>
      <mesh material={mat} position={[(X0 + X1) / 2, 0.012, 0.117]} castShadow>
        <boxGeometry args={[W, 0.026, 0.012]} />
      </mesh>
      {shown.map((a, i) => (
        <LedgeRecord key={a.id} albumId={a.id} x={X0 + (W / SLOTS) * (i + 0.5)} hidden={a.id === heldId} />
      ))}
    </group>
  )
}

function LedgeRecord({ albumId, x, hidden }: { albumId: string; x: number; hidden: boolean }) {
  const album = useStore((s) => s.albums.find((a) => a.id === albumId))!
  const ref = useRef<THREE.Group>(null)
  const hover = useRef(false)
  useFrame((_, dt) => {
    const g = ref.current
    if (!g) return
    g.position.x = damp(g.position.x, x, 6, dt)
    g.position.y = damp(g.position.y, hover.current ? 0.015 : 0, 10, dt)
    g.rotation.x = damp(g.rotation.x, hover.current ? -0.04 : -0.1, 10, dt)
  })
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const s = useStore.getState()
    if (s.heldId || hidden) return
    if (ref.current) recordObjects.set(albumId, ref.current)
    s.pullOut(albumId)
  }
  return (
    <group ref={ref} position={[x, 0, 0.065]} rotation={[-0.1, 0, 0]} visible={!hidden}>
      <Sleeve
        album={album}
        scale={0.92}
        position={[0, (SLEEVE * 0.92) / 2, 0]}
        raycast={hidden ? () => {} : THREE.Mesh.prototype.raycast}
        onClick={onClick}
        onPointerOver={(e) => {
          e.stopPropagation()
          hover.current = true
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          hover.current = false
          document.body.style.cursor = ''
        }}
      />
    </group>
  )
}
