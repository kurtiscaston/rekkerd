import { useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeElements } from '@react-three/fiber'
import type { Album } from '../types'
import { SLEEVE, SLEEVE_T } from './layout'
import { coverTexture } from './textures'

const geo = new THREE.BoxGeometry(SLEEVE, SLEEVE, SLEEVE_T)
const edgeMats = new Map<string, THREE.MeshStandardMaterial>()

function edgeMat(tint: string) {
  let m = edgeMats.get(tint)
  if (!m) {
    const c = new THREE.Color(tint).lerp(new THREE.Color('#d8cdb8'), 0.55)
    m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })
    edgeMats.set(tint, m)
  }
  return m
}

const backMat = new THREE.MeshStandardMaterial({ color: '#d9d0c0', roughness: 0.92 })

export function useSleeveMaterials(album: Album) {
  return useMemo(() => {
    const map = coverTexture(album.coverUrl)
    const front = new THREE.MeshStandardMaterial({ map, color: map ? '#ffffff' : album.tint, roughness: 0.55, metalness: 0 })
    const e = edgeMat(album.tint)
    return [e, e, e, e, front, backMat]
  }, [album.coverUrl, album.tint])
}

/**
 * A record sleeve whose origin is the middle of its bottom edge, so rotating
 * the parent on X tilts it like a record in a crate.
 */
export function Sleeve({ album, ...props }: { album: Album } & Omit<ThreeElements['mesh'], 'args'>) {
  const mats = useSleeveMaterials(album)
  return <mesh geometry={geo} material={mats} position={[0, SLEEVE / 2, 0]} castShadow {...props} />
}
