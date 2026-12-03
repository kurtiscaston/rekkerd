import { useMemo, useRef } from 'react'
import { useFrame, type ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'
import { CREDENZA, WALL_Z } from './layout'
import { floorTexture, grilleTexture, wallTexture, woodTexture } from './textures'
import { frame } from '../audio/signal'

/** Shared so the lighting rig can dim the lamp's glowing shade. */
export const lampShadeMat = new THREE.MeshStandardMaterial({
  color: '#f3e3c3',
  emissive: new THREE.Color('#ffb466'),
  emissiveIntensity: 1.4,
  roughness: 0.9,
  side: THREE.DoubleSide,
})
export const LAMP_POS = new THREE.Vector3(1.85, 1.45, -0.95)

export function Room() {
  const mats = useMemo(() => {
    const floor = new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.62 })
    const wall = new THREE.MeshStandardMaterial({ map: wallTexture(), color: '#b8a58a', roughness: 0.95 })
    const sideWall = new THREE.MeshStandardMaterial({ map: wallTexture(), color: '#a8957a', roughness: 0.95 })
    const walnut = new THREE.MeshStandardMaterial({ map: woodTexture('#4a2c17', 3), roughness: 0.5 })
    const walnutDark = new THREE.MeshStandardMaterial({ map: woodTexture('#3a2112', 4), roughness: 0.55 })
    const brass = new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.35, metalness: 0.9 })
    const skirting = new THREE.MeshStandardMaterial({ color: '#e9e0d0', roughness: 0.7 })
    const rug = new THREE.MeshStandardMaterial({ color: '#5a2a2a', roughness: 1 })
    const rugBorder = new THREE.MeshStandardMaterial({ color: '#c9a86a', roughness: 1 })
    const black = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.6 })
    return { floor, wall, sideWall, walnut, walnutDark, brass, skirting, rug, rugBorder, black }
  }, [])

  const cw = CREDENZA.x1 - CREDENZA.x0
  const cx = (CREDENZA.x0 + CREDENZA.x1) / 2
  const cd = CREDENZA.z1 - CREDENZA.z0
  const cz = (CREDENZA.z0 + CREDENZA.z1) / 2
  const legH = 0.14
  const bodyH = CREDENZA.top - legH

  return (
    <group>
      {/* Floor */}
      <mesh material={mats.floor} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 1]} receiveShadow>
        <planeGeometry args={[12, 9]} />
      </mesh>
      {/* Back wall */}
      <mesh material={mats.wall} position={[0, 2, WALL_Z]} receiveShadow>
        <planeGeometry args={[12, 4]} />
      </mesh>
      {/* Right wall (mostly out of frame, catches lamp light) */}
      <mesh material={mats.sideWall} position={[2.6, 2, 1]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[9, 4]} />
      </mesh>
      {/* Skirting */}
      <mesh material={mats.skirting} position={[0, 0.05, WALL_Z + 0.008]}>
        <boxGeometry args={[12, 0.1, 0.016]} />
      </mesh>

      {/* Rug */}
      <mesh material={mats.rugBorder} rotation={[-Math.PI / 2, 0, 0]} position={[0.1, 0.003, 0.1]} receiveShadow>
        <planeGeometry args={[2.6, 1.7]} />
      </mesh>
      <mesh material={mats.rug} rotation={[-Math.PI / 2, 0, 0]} position={[0.1, 0.005, 0.1]} receiveShadow>
        <planeGeometry args={[2.45, 1.55]} />
      </mesh>

      {/* Credenza */}
      <group>
        <mesh material={mats.walnut} position={[cx, legH + bodyH / 2, cz]} castShadow receiveShadow>
          <boxGeometry args={[cw, bodyH, cd]} />
        </mesh>
        {/* Top lip */}
        <mesh material={mats.walnutDark} position={[cx, CREDENZA.top - 0.009, cz + 0.004]} receiveShadow>
          <boxGeometry args={[cw + 0.02, 0.018, cd + 0.012]} />
        </mesh>
        {/* Sliding door seams + brass pulls */}
        {Array.from({ length: 7 }, (_, i) => {
          const x = CREDENZA.x0 + (cw / 7) * (i + 0.5)
          return (
            <group key={i}>
              <mesh material={mats.walnutDark} position={[CREDENZA.x0 + (cw / 7) * i, legH + bodyH / 2, CREDENZA.z1 + 0.001]}>
                <boxGeometry args={[0.006, bodyH - 0.04, 0.002]} />
              </mesh>
              <mesh material={mats.brass} position={[x, legH + bodyH * 0.62, CREDENZA.z1 + 0.008]}>
                <boxGeometry args={[0.09, 0.012, 0.012]} />
              </mesh>
            </group>
          )
        })}
        {/* Legs */}
        {[CREDENZA.x0 + 0.08, CREDENZA.x1 - 0.08].flatMap((x) =>
          [CREDENZA.z0 + 0.06, CREDENZA.z1 - 0.06].map((z) => (
            <mesh key={`${x}${z}`} material={mats.walnutDark} position={[x, legH / 2, z]} castShadow>
              <cylinderGeometry args={[0.018, 0.012, legH, 12]} />
            </mesh>
          )),
        )}
      </group>

      <Speaker position={[1.3, CREDENZA.top, -1.02]} rotation={[0, -0.25, 0]} />
      <Speaker position={[-1.45, CREDENZA.top, -1.02]} rotation={[0, 0.25, 0]} />
      <FloorLamp />
      <Plant position={[-1.35, 0, -0.42]} scale={2.6} />
      <Frame position={[-0.95, 1.62, WALL_Z + 0.015]} />
    </group>
  )
}

function Speaker(props: ThreeElements['group']) {
  const woofer = useRef<THREE.Mesh>(null)
  const tweeter = useRef<THREE.Mesh>(null)
  const mats = useMemo(
    () => ({
      cab: new THREE.MeshStandardMaterial({ map: woodTexture('#5a361d', 13), roughness: 0.55 }),
      grille: new THREE.MeshStandardMaterial({ map: grilleTexture(), roughness: 1 }),
      cone: new THREE.MeshStandardMaterial({ color: '#202022', roughness: 0.75 }),
      ring: new THREE.MeshStandardMaterial({ color: '#8a8a8f', roughness: 0.3, metalness: 0.8 }),
    }),
    [],
  )
  useFrame(() => {
    const b = frame.bass * frame.dim
    if (woofer.current) woofer.current.position.z = 0.152 + b * 0.012
    if (tweeter.current) tweeter.current.scale.setScalar(1 + frame.high * frame.dim * 0.08)
  })
  const W = 0.22
  const H = 0.36
  const D = 0.26
  return (
    <group {...props}>
      <mesh material={mats.cab} position={[0, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, H, D]} />
      </mesh>
      <mesh material={mats.ring} position={[0, H * 0.36, D / 2 + 0.002]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.078, 0.078, 0.004, 40]} />
      </mesh>
      <mesh ref={woofer} material={mats.cone} position={[0, H * 0.36, 0.152]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.07, 0.03, 40, 1, true]} />
      </mesh>
      <mesh material={mats.ring} position={[0, H * 0.76, D / 2 + 0.002]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 0.004, 32]} />
      </mesh>
      <mesh ref={tweeter} material={mats.cone} position={[0, H * 0.76, D / 2 + 0.006]}>
        <sphereGeometry args={[0.016, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
    </group>
  )
}

function FloorLamp() {
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.4, metalness: 0.7 }), [])
  return (
    <group position={[LAMP_POS.x, 0, LAMP_POS.z]}>
      <mesh material={brass} position={[0, 0.012, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.17, 0.024, 32]} />
      </mesh>
      <mesh material={brass} position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.012, 0.012, 1.42, 12]} />
      </mesh>
      <mesh material={lampShadeMat} position={[0, LAMP_POS.y, 0]}>
        <cylinderGeometry args={[0.16, 0.22, 0.3, 40, 1, true]} />
      </mesh>
    </group>
  )
}

function Plant(props: ThreeElements['group']) {
  const mats = useMemo(
    () => ({
      pot: new THREE.MeshStandardMaterial({ color: '#d8cfc0', roughness: 0.8 }),
      leaf: new THREE.MeshStandardMaterial({ color: '#2f5b2a', roughness: 0.7, side: THREE.DoubleSide }),
    }),
    [],
  )
  const leaves = useMemo(() => {
    const out: { pos: [number, number, number]; rot: [number, number, number]; s: number }[] = []
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + i
      out.push({ pos: [Math.cos(a) * 0.03, 0.2 + (i % 4) * 0.05, Math.sin(a) * 0.03], rot: [0.5 + (i % 3) * 0.25, -a, 0], s: 0.7 + (i % 5) * 0.12 })
    }
    return out
  }, [])
  return (
    <group {...props}>
      <mesh material={mats.pot} position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.075, 0.06, 0.16, 28]} />
      </mesh>
      {leaves.map((l, i) => (
        <group key={i} position={l.pos} rotation={l.rot} scale={l.s}>
          <mesh material={mats.leaf} position={[0, 0.09, 0]} castShadow>
            <planeGeometry args={[0.05, 0.2, 1, 1]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Frame(props: ThreeElements['group']) {
  const art = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 340
    const g = c.getContext('2d')!
    g.fillStyle = '#efe6d6'
    g.fillRect(0, 0, 256, 340)
    const cols = ['#e8743b', '#2b4c7e', '#f2c14e', '#1d1d1d']
    for (let i = 0; i < 4; i++) {
      g.fillStyle = cols[i]
      g.beginPath()
      g.arc(128, 150, 100 - i * 24, Math.PI, 0)
      g.fill()
    }
    g.fillStyle = '#1d1d1d'
    g.font = '600 22px Helvetica, Arial, sans-serif'
    g.fillText('SIDE A / SIDE B', 40, 290)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })
  }, [])
  const frameMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.5 }), [])
  return (
    <group {...props}>
      <mesh material={frameMat} castShadow>
        <boxGeometry args={[0.44, 0.58, 0.025]} />
      </mesh>
      <mesh material={art} position={[0, 0, 0.0131]}>
        <planeGeometry args={[0.38, 0.52]} />
      </mesh>
    </group>
  )
}
