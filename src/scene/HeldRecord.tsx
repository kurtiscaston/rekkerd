import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../store'
import { Sleeve } from './Sleeve'
import { DECK_POS, PLATTER_Y, SLEEVE, recordObjects } from './layout'

const v = new THREE.Vector3()
const q = new THREE.Quaternion()
const e = new THREE.Euler()
const deckWorld = new THREE.Vector3(DECK_POS.x - 0.035, DECK_POS.y + PLATTER_Y, DECK_POS.z)

/** Is the pointer (in NDC) over the turntable on screen? */
export function pointerOverDeck(camera: THREE.Camera, ndc: THREE.Vector2, size: { width: number; height: number }) {
  v.copy(deckWorld).project(camera)
  const dx = ((v.x - ndc.x) * size.width) / 2
  const dy = ((v.y - ndc.y) * size.height) / 2
  const r = Math.max(80, Math.min(size.width, size.height) * 0.16)
  return dx * dx + dy * dy < r * r
}

/**
 * The record you've pulled out of the crate. It floats in front of you so
 * you can read the cover, and can be dragged onto the turntable.
 */
export function HeldRecord() {
  const heldId = useStore((s) => s.heldId)
  const album = useStore((s) => s.albums.find((a) => a.id === s.heldId))
  if (!heldId || !album) return null
  return <Held key={heldId} id={heldId} />
}

function Held({ id }: { id: string }) {
  const album = useStore((s) => s.albums.find((a) => a.id === id))!
  const group = useRef<THREE.Group>(null)
  const { camera, gl, size } = useThree()
  const pointer = useRef(new THREE.Vector2())
  const ready = useRef(false)

  // Start exactly where the crate copy was, so it lifts out of the crate.
  useEffect(() => {
    const g = group.current
    const src = recordObjects.get(id)
    if (!g) return
    if (src) {
      src.updateWorldMatrix(true, false)
      src.matrixWorld.decompose(g.position, g.quaternion, g.scale)
      g.scale.setScalar(1)
    } else {
      g.position.copy(deckWorld)
    }
    ready.current = true
  }, [id])

  // While dragging, track the pointer across the whole window.
  useEffect(() => {
    const el = gl.domElement
    const toNdc = (ev: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      pointer.current.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1)
    }
    const move = (ev: PointerEvent) => {
      toNdc(ev)
      const s = useStore.getState()
      if (!s.dragging) return
      const over = pointerOverDeck(camera, pointer.current, size)
      if (over !== s.overDeck) s.setDragging(true, over)
    }
    const up = () => {
      const s = useStore.getState()
      if (!s.dragging) return
      if (s.overDeck) s.dropOnDeck()
      else s.setDragging(false)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [camera, gl, size])

  const rig = useMemo(() => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion() }), [])

  useFrame((state, dt) => {
    const g = group.current
    if (!g || !ready.current) return
    const s = useStore.getState()
    const t = state.clock.elapsedTime
    if (s.dragging && s.overDeck) {
      // Hover flat-ish over the platter, ready to drop.
      rig.pos.set(deckWorld.x, deckWorld.y + 0.09, deckWorld.z + SLEEVE * 0.2)
      rig.quat.setFromEuler(e.set(-1.25, 0, 0))
    } else if (s.dragging) {
      v.set(pointer.current.x, pointer.current.y, 0.5).unproject(camera).sub(camera.position).normalize()
      rig.pos.copy(camera.position).addScaledVector(v, 0.85)
      rig.pos.y -= SLEEVE / 2
      rig.quat.copy(camera.quaternion).multiply(q.setFromEuler(e.set(0.15, 0, -0.06)))
    } else {
      // Held up in front of the camera, a little left of centre.
      const narrow = size.width < size.height
      v.set(narrow ? 0 : -0.11, -SLEEVE / 2 + (narrow ? 0.04 : 0.005), narrow ? -0.78 : -0.64).applyQuaternion(camera.quaternion)
      rig.pos.copy(camera.position).add(v)
      // Undo the camera's own downward pitch so the sleeve stands upright
      rig.quat.copy(camera.quaternion).multiply(q.setFromEuler(e.set(Math.sin(t * 0.8) * 0.015, Math.sin(t * 0.6) * 0.04, 0)))
    }
    const k = 1 - Math.exp(-dt * (s.dragging ? 16 : 7))
    g.position.lerp(rig.pos, k)
    g.quaternion.slerp(rig.quat, k)
  })

  const onDown = (ev: ThreeEvent<PointerEvent>) => {
    ev.stopPropagation()
    const rect = gl.domElement.getBoundingClientRect()
    pointer.current.set(((ev.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1, -((ev.nativeEvent.clientY - rect.top) / rect.height) * 2 + 1)
    useStore.getState().setDragging(true)
  }

  return (
    <group ref={group}>
      {/* Pivot is the bottom edge; shift so the sleeve centre is the grab point. */}
      <Sleeve
        album={album}
        onPointerDown={onDown}
        onPointerOver={() => (document.body.style.cursor = 'grab')}
        onPointerOut={() => (document.body.style.cursor = '')}
      />
    </group>
  )
}
