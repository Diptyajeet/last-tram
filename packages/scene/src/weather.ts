import * as THREE from 'three'
import { seeded } from './kit'

/** Rain as short lines that a small program on the graphics card moves. */
export function makeRain(count: number, near: number, far: number, opacity: number) {
  const r = seeded(count)
  const position = new Float32Array(count * 6)
  const offset = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = (r() - 0.5) * 60, y = r() * 16, z = far + r() * (near - far), l = 0.35 + r() * 0.4
    position.set([x, y, z, x, y, z], i * 6)
    offset.set([0, y, l, y], i * 4)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('tail', new THREE.BufferAttribute(offset, 2))
  const uniforms = { time: { value: 0 }, wind: { value: 0.12 }, opacity: { value: opacity } }
  const m = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec2 tail; uniform float time, wind; varying float fade;
      void main() {
        vec3 p = position;
        p.y = mod(position.y - time * 17.0, 16.0) - 1.0;
        float x = position.x - p.y * wind - time * wind * 6.0;
        p.x = mod(x + 30.0, 60.0) - 30.0;
        p += vec3(-wind, 1.0, 0.0) * tail.x;
        fade = tail.x > 0.0 ? 0.0 : 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'uniform float opacity; varying float fade; void main() { gl_FragColor = vec4(0.72, 0.84, 1.0, opacity * (0.35 + 0.65 * fade)); }',
  })
  const lines = new THREE.LineSegments(g, m)
  lines.frustumCulled = false
  return { lines, uniforms }
}

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; r: number; g: number; b: number }

/** Splashes, sparks and hearts. One draw call for all of them. */
export class Bits {
  readonly points: THREE.Points
  private readonly bits: Bit[] = []
  private readonly position: THREE.BufferAttribute
  private readonly color: THREE.BufferAttribute
  private readonly size: THREE.BufferAttribute
  private readonly tint = new THREE.Color()

  constructor(private readonly max: number) {
    const g = new THREE.BufferGeometry()
    this.position = new THREE.BufferAttribute(new Float32Array(max * 3), 3)
    this.color = new THREE.BufferAttribute(new Float32Array(max * 3), 3)
    this.size = new THREE.BufferAttribute(new Float32Array(max), 1)
    g.setAttribute('position', this.position)
    g.setAttribute('color', this.color)
    g.setAttribute('size', this.size)
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute float size; attribute vec3 color; varying vec3 c; void main() { c = color; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = size * projectionMatrix[1][1] * 420.0 / -p.z; }',
      fragmentShader: 'varying vec3 c; void main() { vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; gl_FragColor = vec4(c, 0.92); }',
    }))
    this.points.frustumCulled = false
  }
  burst(x: number, y: number, z: number, paint: string, count: number, { speed = 2.4, up = 2.2, size = 0.09, life = 0.7 } = {}) {
    const { r, g, b } = this.tint.set(paint)
    for (let i = 0; i < count && this.bits.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * speed
      this.bits.push({ x, y, z, vx: Math.cos(a) * s, vy: up * (0.4 + Math.random()), vz: Math.sin(a) * s * 0.5, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), r, g, b })
    }
  }
  update(dt: number) {
    let n = 0
    for (const bit of this.bits) {
      bit.life -= dt
      if (bit.life <= 0) continue
      bit.vy -= 7 * dt
      bit.x += bit.vx * dt; bit.y += bit.vy * dt; bit.z += bit.vz * dt
      this.position.setXYZ(n, bit.x, bit.y, bit.z)
      this.color.setXYZ(n, bit.r, bit.g, bit.b)
      this.size.setX(n, bit.size * Math.min(1, bit.life * 4))
      this.bits[n++] = bit
    }
    this.bits.length = n
    this.points.geometry.setDrawRange(0, n)
    this.position.needsUpdate = this.color.needsUpdate = this.size.needsUpdate = true
  }
}
