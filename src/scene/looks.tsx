/**
 * Visual "looks" for the room. The scene is authored once with standard PBR
 * materials; a look swaps materials, scene lighting and post-processing:
 *
 *  - classic: the default warm, slightly grainy render
 *  - toon:    cel-shaded, flat banded light with ink outlines
 *  - real:    reflections, ambient occlusion, depth of field and filmic grading
 */
import { forwardRef, useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { frame } from '../audio/signal'

export type Look = 'classic' | 'toon' | 'real'
export const LOOKS: { id: Look; label: string }[] = [
  { id: 'classic', label: 'Classic' },
  { id: 'toon', label: 'Cel-shaded' },
  { id: 'real', label: 'Ultra-real' },
]

export function initialLook(): Look {
  const q = new URLSearchParams(location.search).get('look')
  const v = q ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('rekkerd.look') : null)
  return v === 'toon' || v === 'real' ? v : 'classic'
}

/* ------------------------------ materials ----------------------------- */

let toonRamp: THREE.DataTexture | null = null
function ramp() {
  if (!toonRamp) {
    // Three hard bands: shadow, mid, lit.
    const data = new Uint8Array([105, 100, 120, 255, 185, 180, 190, 255, 255, 255, 255, 255])
    toonRamp = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat)
    toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter
    toonRamp.needsUpdate = true
  }
  return toonRamp
}

type Std = THREE.MeshStandardMaterial
const variants = new Map<Std, Partial<Record<Look, THREE.Material>>>()

/** Average colour of a canvas texture, so cel shading can use flat fills. */
const avgCache = new WeakMap<THREE.Texture, THREE.Color>()
function averageColor(tex: THREE.Texture) {
  let c = avgCache.get(tex)
  if (!c) {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 1
    const g = cv.getContext('2d')!
    g.drawImage(tex.image as CanvasImageSource, 0, 0, 1, 1)
    const [r, gg, b] = g.getImageData(0, 0, 1, 1).data
    c = new THREE.Color().setRGB(r / 255, gg / 255, b / 255, THREE.SRGBColorSpace)
    avgCache.set(tex, c)
  }
  return c
}

function makeVariant(src: Std, look: Look): THREE.Material {
  if (look === 'toon') {
    // Procedural surface textures (wood grain, plaster, floor boards) become
    // flat fills; printed artwork keeps its image.
    const flat = src.map instanceof THREE.CanvasTexture
    const m = new THREE.MeshToonMaterial({
      color: flat ? src.color.clone().multiply(averageColor(src.map!)) : src.color,
      map: flat ? null : src.map,
      gradientMap: ramp(),
      emissive: src.emissive,
      emissiveMap: src.emissiveMap,
      emissiveIntensity: src.emissiveIntensity,
      transparent: src.transparent,
      opacity: src.opacity,
      side: src.side,
    })
    return m
  }
  // real
  const m = new THREE.MeshPhysicalMaterial({
    color: src.color,
    map: src.map,
    roughness: src.roughness,
    metalness: src.metalness,
    emissive: src.emissive,
    emissiveMap: src.emissiveMap,
    emissiveIntensity: src.emissiveIntensity,
    transparent: src.transparent,
    opacity: src.opacity,
    side: src.side,
  })
  if (src instanceof THREE.MeshPhysicalMaterial) {
    m.clearcoat = src.clearcoat
    m.clearcoatRoughness = src.clearcoatRoughness
  }
  // Use the colour texture as a bump map so wood grain, plaster and floor
  // boards catch light at grazing angles.
  const tex = src.map
  const isCanvas = tex instanceof THREE.CanvasTexture
  if (tex && isCanvas && src.metalness < 0.5) {
    m.bumpMap = tex
    m.bumpScale = 1.2
  }
  // Lacquered wood: textured, fairly smooth, non-metal.
  if (isCanvas && src.roughness <= 0.6 && src.metalness < 0.5) {
    m.clearcoat = Math.max(m.clearcoat, 0.35)
    m.clearcoatRoughness = 0.3
    m.roughness = Math.min(1, src.roughness + 0.1)
  }
  // Printed sleeves: slightly glossy card stock.
  if (tex && !isCanvas) {
    m.roughness = 0.42
    m.sheen = 0.3
    m.sheenRoughness = 0.6
  }
  m.envMapIntensity = 1
  return m
}

function variantOf(src: THREE.Material, look: Look): THREE.Material {
  if (look === 'classic' || !(src instanceof THREE.MeshStandardMaterial)) return src
  let entry = variants.get(src)
  if (!entry) variants.set(src, (entry = {}))
  return (entry[look] ??= makeVariant(src, look))
}

/** Keep animated properties (glows, fades, swapped labels) in sync. */
function sync(src: Std, dst: THREE.Material) {
  const d = dst as Std
  if (dst instanceof THREE.MeshToonMaterial && src.map instanceof THREE.CanvasTexture) {
    // flat fill: colour was baked at creation
  } else d.color.copy(src.color)
  d.emissive?.copy(src.emissive)
  d.emissiveIntensity = src.emissiveIntensity
  d.opacity = src.opacity
  if (d.map !== src.map && !(dst instanceof THREE.MeshToonMaterial && src.map instanceof THREE.CanvasTexture)) {
    d.map = src.map
    d.needsUpdate = true
  }
}

/**
 * Walks the scene and swaps every PBR material for the active look's
 * variant. Originals are kept on userData so switching back is lossless.
 */
export function LookMaterials({ look }: { look: Look }) {
  const scene = useThree((s) => s.scene)

  const apply = useMemo(
    () => () => {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || mesh.material instanceof THREE.ShaderMaterial) return
        const current = mesh.material
        const ud = mesh.userData
        // First visit, or the component swapped in a new material since we
        // last assigned one: treat what's there now as the original.
        if (ud.origMaterial === undefined || current !== ud.assigned) ud.origMaterial = current
        const orig = ud.origMaterial as THREE.Material | THREE.Material[]
        let next: THREE.Material | THREE.Material[]
        if (Array.isArray(orig)) {
          const mapped = orig.map((m) => variantOf(m, look))
          const same = Array.isArray(current) && current.length === mapped.length && current.every((m, i) => m === mapped[i])
          next = same ? current : mapped
        } else {
          next = variantOf(orig, look)
        }
        mesh.material = next
        ud.assigned = next
      })
    },
    [scene, look],
  )

  useEffect(() => apply(), [apply])

  let n = 0
  useFrame(() => {
    // New meshes appear as you flip crates; catch them a few times a second.
    if (++n % 10 === 0) apply()
    if (look === 'classic') return
    for (const [src, v] of variants) {
      const dst = v[look]
      if (dst) sync(src, dst)
    }
  })
  return null
}

/* ----------------------------- environment ---------------------------- */

/** Reflections for the ultra-real look, dimmed with the room lights. */
export function RealEnvironment({ dimTarget }: { dimTarget: number }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  useFrame(() => {
    scene.environmentIntensity = 0.32 * (1 - frame.dim * dimTarget) + 0.04
  })
  return null
}

/* ----------------------------- ink outlines ---------------------------- */

const inkFrag = /* glsl */ `
uniform float uNear;
uniform float uFar;
uniform float uThickness;
uniform vec3 uInk;

float viewZ(vec2 uv) {
  float d = readDepth(uv);
  return (uNear * uFar) / ((uFar - uNear) * d - uFar);
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec2 t = texelSize * uThickness;
  float z = viewZ(uv);
  // Depth discontinuities (silhouettes), scaled by distance.
  float zl = viewZ(uv - vec2(t.x, 0.0));
  float zr = viewZ(uv + vec2(t.x, 0.0));
  float zu = viewZ(uv + vec2(0.0, t.y));
  float zd = viewZ(uv - vec2(0.0, t.y));
  float dz = abs(zl + zr + zu + zd - 4.0 * z) / max(0.4, -z);
  float edgeD = smoothstep(0.006, 0.02, dz);
  // Colour edges (creases, printed artwork), kept subtle.
  float cl = luma(texture2D(inputBuffer, uv - vec2(t.x, 0.0)).rgb);
  float cr = luma(texture2D(inputBuffer, uv + vec2(t.x, 0.0)).rgb);
  float cu = luma(texture2D(inputBuffer, uv + vec2(0.0, t.y)).rgb);
  float cd = luma(texture2D(inputBuffer, uv - vec2(0.0, t.y)).rgb);
  float edgeC = smoothstep(0.3, 0.55, length(vec2(cr - cl, cu - cd)));
  float edge = max(edgeD, edgeC * 0.55);
  // Gentle posterise to flatten gradients.
  vec3 c = floor(inputColor.rgb * 7.0 + 0.5) / 7.0;
  c = mix(inputColor.rgb, c, 0.55);
  outputColor = vec4(mix(c, uInk, edge), inputColor.a);
}
`

class InkEffect extends Effect {
  constructor({ thickness = 1.3, ink = '#1a0f0a' } = {}) {
    super('InkEffect', inkFrag, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uNear', new THREE.Uniform(0.05)],
        ['uFar', new THREE.Uniform(30)],
        ['uThickness', new THREE.Uniform(thickness)],
        ['uInk', new THREE.Uniform(new THREE.Color(ink))],
      ]),
    })
  }
}

export const Ink = forwardRef<InkEffect, { thickness?: number }>(function Ink({ thickness }, ref) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const effect = useMemo(() => new InkEffect({ thickness }), [thickness])
  useEffect(() => {
    effect.uniforms.get('uNear')!.value = camera.near
    effect.uniforms.get('uFar')!.value = camera.far
  }, [camera, effect])
  return <primitive ref={ref} object={effect} dispose={null} />
})
