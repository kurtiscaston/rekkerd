import * as THREE from 'three'

/** All measurements in metres. The back wall sits at z = WALL_Z. */
export const WALL_Z = -1.3
export const CREDENZA = { x0: -3.4, x1: 1.5, top: 0.62, z0: -1.26, z1: -0.72 }
export const CRATE_Z = -0.99
export const ACTIVE_CRATE_X = -0.14
export const CRATE_SPACING = 0.44
export const CRATE = { w: 0.36, d: 0.4, back: 0.24, front: 0.11, wall: 0.012 }

export const SLEEVE = 0.315
export const SLEEVE_T = 0.0045
export const RECORD_GAP = 0.0072

export const DECK_POS = new THREE.Vector3(0.84, CREDENZA.top, -0.98)
export const PLINTH = { w: 0.46, h: 0.085, d: 0.36 }
export const PLATTER_Y = PLINTH.h + 0.022
export const VINYL_R = 0.15

export const CAMERA_POS = new THREE.Vector3(0.3, 1.7, 0.5)
export const CAMERA_TARGET = new THREE.Vector3(0.3, 0.93, -1.0)

/** Mutable registry so the held record can start from where the crate record was. */
export const recordObjects = new Map<string, THREE.Object3D>()
