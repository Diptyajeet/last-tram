import * as THREE from 'three'

/** A repeatable random generator, so a street looks the same on every visit. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const unit = {
  box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
  tube: new THREE.CylinderGeometry(1, 1, 1, 10).toNonIndexed(),
  cone: new THREE.CylinderGeometry(0.02, 1, 1, 10).toNonIndexed(),
  ball: new THREE.SphereGeometry(1, 12, 9).toNonIndexed(),
  dome: new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(),
}
export type Shape = keyof typeof unit
interface Turn { rx?: number; ry?: number; rz?: number; /** Darkens the bottom, like old plaster or a hand-painted shade. */ shade?: number }

const matrix = new THREE.Matrix4()
const normals = new THREE.Matrix3()
const turn = new THREE.Quaternion()
const euler = new THREE.Euler()
const v = new THREE.Vector3()
const color = new THREE.Color()

/**
 * Collects many simple shapes into one mesh. Colours live in the corners, a
 * little uneven on purpose, so everything looks brushed and costs one draw call.
 */
export class Kit {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  constructor(private readonly random = seeded(7), private readonly uneven = 0.09) {}

  /** x, y and z are the middle of the shape. */
  add(shape: Shape, x: number, y: number, z: number, w: number, h: number, d: number, paint: string, { rx = 0, ry = 0, rz = 0, shade = 0.22 }: Turn = {}): this {
    const source = unit[shape]
    const p = source.attributes.position!
    const n = source.attributes.normal!
    matrix.compose(v.set(x, y, z), turn.setFromEuler(euler.set(rx, ry, rz)), new THREE.Vector3(w, h, d))
    normals.getNormalMatrix(matrix)
    const shift = this.random()
    for (let i = 0; i < p.count; i++) {
      const low = p.getY(i) < 0 ? 1 - shade : 1
      v.fromBufferAttribute(p, i).applyMatrix4(matrix)
      this.positions.push(v.x, v.y, v.z)
      this.uvs.push((v.x + v.z) * 0.23 + shift, (v.y + v.z * 0.5) * 0.23 + shift)
      v.fromBufferAttribute(n, i).applyMatrix3(normals).normalize()
      this.normals.push(v.x, v.y, v.z)
      color.set(paint).multiplyScalar(low * (1 + (this.random() - 0.5) * this.uneven))
      this.colors.push(color.r, color.g, color.b)
    }
    return this
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, paint: string, t?: Turn) { return this.add('box', x, y, z, w, h, d, paint, t) }
  /** An upright tube. Turn it with rx or rz. */
  tube(x: number, y: number, z: number, r: number, h: number, paint: string, t?: Turn) { return this.add('tube', x, y, z, r, h, r, paint, t) }
  ball(x: number, y: number, z: number, r: number, paint: string, t?: Turn) { return this.add('ball', x, y, z, r, r, r, paint, t) }

  get isEmpty() { return this.positions.length === 0 }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.computeBoundingSphere()
    return g
  }
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, g: c.getContext('2d')! }
}

/** Soft strokes that are multiplied over every surface. */
function brushTexture(): THREE.Texture {
  const { c, g } = canvas(256, 256)
  const r = seeded(3)
  g.fillStyle = '#f2f2f2'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 900; i++) {
    const tone = r() > 0.5 ? 255 : 170
    g.strokeStyle = `rgba(${tone},${tone},${tone},${0.05 + r() * 0.1})`
    g.lineWidth = 1 + r() * 7
    const x = r() * 256, y = r() * 256, l = 10 + r() * 46
    for (const dx of [-256, 0, 256]) { g.beginPath(); g.moveTo(x + dx, y); g.quadraticCurveTo(x + dx + l * 0.5, y + (r() - 0.5) * 12, x + dx + l, y + (r() - 0.5) * 7); g.stroke() }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A round soft light, for lamps and glows. */
function glowTexture(): THREE.Texture {
  const { c, g } = canvas(64, 64)
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

/** Materials that everything shares. */
export class Paints {
  readonly brush = brushTexture()
  readonly glowMap = glowTexture()
  readonly solid = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.brush })
  /** Lit windows, bulbs and signs. They do not need light to be seen. */
  readonly lit = new THREE.MeshBasicMaterial({ vertexColors: true })
  readonly people: THREE.MeshToonMaterial
  readonly outline = new THREE.MeshBasicMaterial({ color: '#141019', side: THREE.BackSide })
  readonly halo = (paint: string, opacity = 0.5) => new THREE.SpriteMaterial({ map: this.glowMap, color: paint, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })

  constructor() {
    const steps = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat)
    steps.minFilter = steps.magFilter = THREE.NearestFilter
    steps.needsUpdate = true
    this.people = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps })
    // The outline is the same mesh, a little fatter and seen from inside.
    this.outline.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * 0.028;')
    }
  }
  /** One mesh with a dark line around it. */
  outlined(kit: Kit): THREE.Group {
    const geometry = kit.geometry()
    const group = new THREE.Group()
    group.add(new THREE.Mesh(geometry, this.people), new THREE.Mesh(geometry, this.outline))
    return group
  }
}
