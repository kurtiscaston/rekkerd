import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore, type Crate as CrateData } from '../store'
import { Sleeve } from './Sleeve'
import { ACTIVE_CRATE_X, CRATE, CRATE_SPACING, CRATE_Z, CREDENZA, RECORD_GAP, recordObjects } from './layout'
import { woodTexture } from './textures'

const damp = THREE.MathUtils.damp
const noRaycast = () => {}

export function Crates() {
  const crates = useStore((s) => s.crates)
  const active = useStore((s) => s.crate)
  const visible = crates.filter((c) => c.index >= active - 4 && c.index <= active + 2)
  return (
    <group>
      {visible.map((c) => (
        <CrateView key={c.index} data={c} rel={c.index - active} />
      ))}
    </group>
  )
}

/** Where a crate sits given its offset from the active one. */
function crateTarget(rel: number) {
  const x = ACTIVE_CRATE_X + rel * CRATE_SPACING
  // Crates further right than the next one sink into the credenza, so they
  // never collide with the turntable.
  const y = rel >= 2 ? CREDENZA.top - 0.5 : CREDENZA.top
  return { x, y }
}

function CrateBox() {
  const mat = useMemo(() => {
    const map = woodTexture('#a8794a', 21).clone()
    map.needsUpdate = true
    map.repeat.set(0.6, 0.6)
    return new THREE.MeshStandardMaterial({ map, roughness: 0.8 })
  }, [])
  const { w, d, back, front, wall } = CRATE
  const sideShape = useMemo(() => {
    // Side panel slopes from the tall back down to the short front.
    const s = new THREE.Shape()
    s.moveTo(-d / 2, 0)
    s.lineTo(d / 2, 0)
    s.lineTo(d / 2, front)
    s.lineTo(-d / 2 + 0.08, back)
    s.lineTo(-d / 2, back)
    s.closePath()
    return s
  }, [back, d, front])
  return (
    <group>
      <mesh material={mat} position={[0, wall / 2, 0]} receiveShadow castShadow>
        <boxGeometry args={[w, wall, d]} />
      </mesh>
      <mesh material={mat} position={[0, back / 2, -d / 2 + wall / 2]} castShadow>
        <boxGeometry args={[w, back, wall]} />
      </mesh>
      <mesh material={mat} position={[0, front / 2, d / 2 - wall / 2]} castShadow>
        <boxGeometry args={[w, front, wall]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} material={mat} position={[(side * (w - wall)) / 2, 0, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow>
          <extrudeGeometry args={[sideShape, { depth: wall, bevelEnabled: false }]} />
        </mesh>
      ))}
    </group>
  )
}

function CrateView({ data, rel }: { data: CrateData; rel: number }) {
  const group = useRef<THREE.Group>(null)
  const records = useRef<(THREE.Group | null)[]>([])
  const hovered = useRef(-1)
  const initial = useMemo(() => crateTarget(rel), [])
  const focus = useStore((s) => s.focus[data.index] ?? 0)
  const heldId = useStore((s) => s.heldId)
  const loadedId = useStore((s) => s.loadedId)
  const isActive = rel === 0

  useEffect(() => {
    const objs = records.current
    data.albums.forEach((a, i) => {
      const o = objs[i]
      if (o) recordObjects.set(a.id, o)
    })
    return () => {
      data.albums.forEach((a) => recordObjects.delete(a.id))
    }
  }, [data])

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const t = crateTarget(rel)
    g.position.x = damp(g.position.x, t.x, 7, dt)
    g.position.y = damp(g.position.y, t.y, 7, dt)

    const n = data.albums.length
    const innerFront = CRATE.d / 2 - CRATE.wall
    const innerBack = -CRATE.d / 2 + CRATE.wall
    // Non-active crates show records upright, so you can read the stack.
    const f = isActive ? focus : 0
    for (let i = 0; i < n; i++) {
      const o = records.current[i]
      if (!o) continue
      let z: number
      let y = 0.012
      let rx: number
      if (i < f) {
        // Flipped forward, leaning over the front wall. The first one flipped
        // is at the bottom of the pile, furthest forward and flattest.
        z = innerFront - 0.085 - Math.min(i, 24) * 0.0042
        y = 0.012
        rx = Math.max(0.3, 0.5 - i * 0.007)
      } else {
        // Standing, packed from the back and resting against each other.
        z = innerBack + 0.062 + (n - 1 - i) * RECORD_GAP
        rx = -0.17
        if (i === f && isActive) y += 0.022
        if (i === hovered.current && i !== f) y += 0.03
        if (i === hovered.current && i === f) y += 0.035
      }
      o.position.z = damp(o.position.z, z, 14, dt)
      o.position.y = damp(o.position.y, y, 14, dt)
      o.rotation.x = damp(o.rotation.x, rx, 12, dt)
    }
  })

  const grab = (i: number) => {
    const o = records.current[i]
    if (o) recordObjects.set(data.albums[i].id, o)
    useStore.getState().pullOut(data.albums[i].id)
  }
  const onOver = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    hovered.current = i
    document.body.style.cursor = 'pointer'
  }
  const onOut = (i: number) => () => {
    if (hovered.current === i) hovered.current = -1
    document.body.style.cursor = ''
  }
  const onClick = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const s = useStore.getState()
    if (s.heldId) return
    if (!isActive) {
      s.setCrate(data.index)
      return
    }
    if (i === focus) grab(i)
    else s.setFocus(data.index, i)
  }
  // Press on the front record and drag: it comes straight out of the crate
  // and follows the pointer, so you can carry it to the turntable in one go.
  const onDown = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    if (!isActive || i !== focus || e.button !== 0) return
    e.stopPropagation()
    const x0 = e.nativeEvent.clientX
    const y0 = e.nativeEvent.clientY
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 10) return
      cleanup()
      const s = useStore.getState()
      if (s.heldId) return
      grab(i)
      useStore.getState().setDragging(true)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', cleanup)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', cleanup)
  }
  const onDouble = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const s = useStore.getState()
    if (s.heldId || !isActive) return
    s.setFocus(data.index, i)
    grab(i)
  }

  return (
    <group ref={group} position={[initial.x, initial.y, CRATE_Z]}>
      <CrateBox />
      {data.albums.map((a, i) => (
        <group
          key={a.id}
          ref={(o) => {
            records.current[i] = o
          }}
          visible={a.id !== heldId && a.id !== loadedId}
          position={[0, 0.012, -CRATE.d / 2 + 0.03 + (data.albums.length - 1 - i) * RECORD_GAP]}
        >
          <Sleeve
            album={a}
            raycast={a.id === heldId || a.id === loadedId ? noRaycast : THREE.Mesh.prototype.raycast}
            onPointerOver={onOver(i)} onPointerOut={onOut(i)} onClick={onClick(i)}
            onPointerDown={onDown(i)} onDoubleClick={onDouble(i)}
          />
        </group>
      ))}
    </group>
  )
}
