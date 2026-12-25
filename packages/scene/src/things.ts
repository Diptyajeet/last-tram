import * as THREE from 'three'
import { Kind, Trouble } from '@last-tram/sim'
import { Kit, type Paints } from './kit'

/** Things people carry. */
export function makeItem(paints: Paints, kind: number): THREE.Group {
  const k = new Kit(undefined, 0.05)
  if (kind === Kind.Fuse) k.tube(0, 0.16, 0, 0.09, 0.26, '#f6efe0', { rz: Math.PI / 2 }).tube(-0.17, 0.16, 0, 0.1, 0.08, '#e0a83a', { rz: Math.PI / 2 }).tube(0.17, 0.16, 0, 0.1, 0.08, '#e0a83a', { rz: Math.PI / 2 }).box(0, 0.16, 0.09, 0.14, 0.08, 0.02, '#c23b34')
  if (kind === Kind.Umbrella) k.add('cone', 0, 0.42, 0, 0.11, 0.6, 0.11, '#2f3f8c', { rx: Math.PI }).tube(0, 0.86, 0, 0.018, 0.3, '#6b4a2a').tube(0.05, 1, 0, 0.02, 0.12, '#6b4a2a', { rz: 1.2 })
  if (kind === Kind.Banana) for (const a of [-0.35, 0, 0.35]) k.add('ball', a * 0.3, 0.16, a * 0.25, 0.055, 0.2, 0.055, '#ffd23c', { rz: a - 0.6 })
  if (kind === Kind.Bucket) {
    // Open on top: the side is a ring of boards, so the water inside can be seen.
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; k.box(Math.cos(a) * 0.23, 0.2, Math.sin(a) * 0.23, 0.05, 0.38, 0.16, i % 2 ? '#8d9aa5' : '#a8b4bd', { ry: -a }) }
    k.tube(0, 0.03, 0, 0.22, 0.05, '#65717b').tube(0, 0.5, 0, 0.015, 0.36, '#4a525a', { rz: Math.PI / 2 })
  }
  const group = paints.outlined(k)
  if (kind === Kind.Bucket) {
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.21, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#58b7e8' }))
    water.name = 'water'
    group.add(water)
  }
  return group
}

/** Things that lie on the track. */
export function makeTrouble(paints: Paints, kind: number): THREE.Group {
  const k = new Kit(undefined, 0.06)
  const lit = new Kit(undefined, 0)
  if (kind === Trouble.Branch) {
    k.tube(0, 0.35, 0, 0.2, 4, '#5d4129', { rx: 1.45, rz: 0.2 }).tube(0.5, 0.6, 0.7, 0.1, 1.6, '#6d4d31', { rx: 0.8, rz: -0.7 }).tube(-0.4, 0.7, -0.8, 0.09, 1.5, '#6d4d31', { rx: -0.7, rz: 0.7 })
    for (const [x, y, z, r] of [[0.9, 1.1, 1.1, 0.5], [0.3, 0.9, 1.7, 0.55], [-0.8, 1.1, -1.2, 0.5], [0.2, 0.7, -1.6, 0.6], [0.5, 1.2, -0.3, 0.42]] as const) k.add('ball', x, y, z, r, r * 0.7, r, '#3f7a45')
  }
  if (kind === Trouble.Taxi) {
    // A round old yellow taxi. The number plate is left empty on purpose.
    k.add('ball', 0, 0.62, 0, 2.05, 0.5, 0.95, '#f2b91f').box(0, 0.5, 0, 3.7, 0.42, 1.7, '#f2b91f').add('ball', -0.1, 1.1, 0, 1.1, 0.5, 0.78, '#f2b91f').add('ball', -0.1, 1.13, 0.06, 0.98, 0.36, 0.78, '#1d2c40').box(0, 0.68, 0.88, 3.4, 0.08, 0.04, '#2a4f9e')
    for (const x of [-1.2, 1.25]) for (const z of [-0.72, 0.72]) k.tube(x, 0.3, z, 0.34, 0.24, '#17151a', { rx: Math.PI / 2 }).tube(x, 0.3, z * 1.18, 0.15, 0.05, '#c9ced4', { rx: Math.PI / 2 })
    lit.box(-0.1, 1.68, 0, 0.5, 0.18, 0.3, '#fff2b8').ball(-1.95, 0.66, 0.5, 0.13, '#fff1c4').ball(-1.95, 0.66, -0.5, 0.13, '#fff1c4')
  }
  if (kind === Trouble.Cow) {
    k.add('ball', 0, 0.62, 0, 0.95, 0.52, 0.55, '#efe6d6').add('ball', 0.4, 0.74, 0.22, 0.4, 0.32, 0.36, '#7a5238').add('ball', -0.8, 1.12, 0.1, 0.36, 0.3, 0.27, '#efe6d6').add('ball', -1.08, 1.02, 0.12, 0.18, 0.16, 0.2, '#e9b7a6')
      .tube(-0.7, 1.45, 0.24, 0.045, 0.28, '#d9c49a', { rx: 0.5 }).tube(-0.7, 1.45, -0.06, 0.045, 0.28, '#d9c49a', { rx: -0.5 }).box(-0.62, 1.22, 0.4, 0.12, 0.1, 0.24, '#7a5238').ball(-0.98, 1.2, 0.33, 0.045, '#17101a')
      .tube(0.5, 0.18, 0.5, 0.11, 0.7, '#d9cdb8', { rz: 1.4 }).tube(-0.3, 0.18, 0.55, 0.11, 0.7, '#d9cdb8', { rz: 1.5 }).tube(-0.52, 0.95, 0.1, 0.3, 0.07, '#d9822b', { rz: 0.9 })
  }
  if (kind === Trouble.Dog) {
    k.add('ball', 0, 0.45, 0, 0.42, 0.22, 0.2, '#b98146').ball(-0.45, 0.68, 0, 0.2, '#b98146').add('ball', -0.64, 0.62, 0, 0.13, 0.09, 0.1, '#8a5c30').ball(-0.6, 0.76, 0.12, 0.035, '#17101a').box(-0.4, 0.88, 0.1, 0.08, 0.16, 0.08, '#8a5c30').box(-0.4, 0.88, -0.1, 0.08, 0.16, 0.08, '#8a5c30').tube(0.5, 0.65, 0, 0.045, 0.4, '#b98146', { rz: -0.7 })
    for (const x of [-0.25, 0.25]) for (const z of [-0.1, 0.1]) k.tube(x, 0.16, z, 0.05, 0.34, '#a06d38')
  }
  const group = paints.outlined(k)
  if (!lit.isEmpty) group.add(new THREE.Mesh(lit.geometry(), paints.lit))
  return group
}
