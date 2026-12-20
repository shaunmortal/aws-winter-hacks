// Furniture. A room is filled in its own directions: u runs along the wall with the door,
// v runs from the door to the far wall. `turn` 0 faces the door.
import {
  BoxGeometry, CylinderGeometry, Group, MeshStandardMaterial, TorusGeometry,
} from './vendor/three.js'
import { copies, standing } from './scene-shapes.js'
import { groupBy } from './group.js'

const BACK = Math.PI

const range = (from, to, step) =>
  Array.from({ length: Math.max(0, Math.floor((to - from) / step + 0.001) + 1) }, (_, i) => from + i * step)

// How to get from u, v to map x, z for each wall a door can be in.
const localView = ({ x0, x1, z0, z1, door }) => {
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2]
  const [width, depth] = [x1 - x0, z1 - z0]
  const at = door ?? { x: cx, z: z0 }
  if (at.z === z0) return { U: width, V: depth, doorU: at.x - cx, turn: 0, toMap: (u, v) => [cx + u, z0 + v] }
  if (at.z === z1) return { U: width, V: depth, doorU: cx - at.x, turn: Math.PI, toMap: (u, v) => [cx - u, z1 - v] }
  if (at.x === x0) return { U: depth, V: width, doorU: cz - at.z, turn: -Math.PI / 2, toMap: (u, v) => [x0 + v, cz - u] }
  return { U: depth, V: width, doorU: at.z - cz, turn: Math.PI / 2, toMap: (u, v) => [x1 - v, cz + u] }
}

const chairRows = ({ U, doorU }, from, to) =>
  range(from, to, 1.3).flatMap((v) => range(-U / 2 + 1.2, U / 2 - 1.2, 0.7)
    .filter((u) => Math.abs(u - doorU) > 1.2)
    .map((u) => ({ kind: 'chair', u, v, turn: BACK })))

const FILLERS = {
  beds: ({ U, V, doorU }) => {
    const spots = range(-U / 2 + 1.2, U / 2 - 1.2, 2.5)
    const nearDoor = V < 10 ? [] : spots.filter((u) => Math.abs(u - doorU) > 3.2)
    return [
      ...spots.map((u) => ({ kind: 'bed', u, v: V - 1.35 })),
      ...nearDoor.map((u) => ({ kind: 'bed', u, v: 1.35, turn: BACK })),
    ]
  },
  counter: (view) => [
    { kind: 'counter', u: 0, v: view.V - 2.6, scale: [view.U - 2.2, 1, 1] },
    { kind: 'cabinet', u: 0, v: view.V - 0.45, scale: [view.U - 1, 1, 1] },
    ...chairRows(view, 2.2, view.V - 4.4),
  ],
  seats: (view) => [
    { kind: 'counter', u: 0, v: view.V - 1.9, scale: [view.U * 0.5, 1, 1] },
    ...chairRows(view, 2.9, view.V - 3.6),
  ],
  heated: (view) => [
    ...chairRows(view, 3, view.V - 3),
    ...range(-view.U / 2 + 2, view.U / 2 - 2, 3.3).map((u) => ({ kind: 'heater', u, v: view.V - 0.6 })),
  ],
  scanner: ({ V }) => [
    { kind: 'scanner', u: 4, v: V - 2.4 },
    { kind: 'bed', u: 4, v: V - 3.9 },
    { kind: 'bed', u: -4.6, v: V - 1.5 },
    { kind: 'cabinet', u: -1, v: V - 0.45, scale: [3, 1, 1] },
  ],
  toilet: ({ U, V }) => [
    ...range(-U / 2 + 0.9, U / 2 - 0.9, 1.5).map((u) => ({ kind: 'cabinet', u, v: V - 0.5 })),
    { kind: 'counter', u: 1.6, v: 2.6, scale: [1.2, 1, 1] },
  ],
  none: () => [],
  desks: ({ U, V }) => [
    ...range(-U / 2 + 1.6, U / 2 - 1.2, 3.1).flatMap((u) =>
      range(Math.min(3.4, V - 1.4), V - 1.4, 4).flatMap((v) => [
        { kind: 'desk', u, v },
        { kind: 'chair', u, v: v + 0.8 },
      ])),
  ],
}

const createShapes = () => {
  const plain = (color, more = {}) => new MeshStandardMaterial({ color, roughness: 0.75, ...more })
  const steel = plain('#b9c1c4', { metalness: 0.6, roughness: 0.4 })
  const white = plain('#fbfbf8')
  const teal = plain('#5f8480')
  const wood = plain('#b98a5b')
  return {
    bed: [
      [standing(0.95, 0.42, 2), steel],
      [new BoxGeometry(1, 0.18, 2.05).translate(0, 0.5, 0), white],
      [new BoxGeometry(1.04, 0.1, 1.2).translate(0, 0.57, 0.4), plain('#b98372', { roughness: 1 })],
      [new BoxGeometry(0.6, 0.12, 0.36).translate(0, 0.65, -0.75), white],
      [standing(1.02, 0.95, 0.06).translate(0, 0, -1.04), steel],
    ],
    chair: [
      [new BoxGeometry(0.52, 0.07, 0.5).translate(0, 0.44, 0), teal],
      [new BoxGeometry(0.52, 0.5, 0.06).translate(0, 0.72, -0.25), teal],
      [standing(0.08, 0.42, 0.4), steel],
    ],
    counter: [
      [standing(1, 1, 0.7), plain('#f1ede4')],
      [new BoxGeometry(1.02, 0.07, 0.86).translate(0, 1.03, 0), wood],
    ],
    cabinet: [[standing(1, 1.3, 0.5), plain('#d3dbdb')]],
    desk: [
      [new BoxGeometry(1.5, 0.06, 0.75).translate(0, 0.75, 0), wood],
      [standing(1.35, 0.72, 0.5), plain('#e3ddd0')],
    ],
    heater: [
      [standing(1.5, 0.75, 0.22), plain('#5b5f61')],
      [new BoxGeometry(1.35, 0.5, 0.05).translate(0, 0.4, 0.12),
        plain('#ff7a2e', { emissive: '#ff5a12', emissiveIntensity: 1.6 })],
    ],
    scanner: [
      [new TorusGeometry(1, 0.42, 16, 36).translate(0, 1.15, 0), white],
      [standing(2.3, 0.55, 0.9), plain('#dfe6e8')],
    ],
  }
}

/** Fills all rooms of one floor. */
export const createFurniture = (rooms) => {
  const items = rooms.flatMap((room) => {
    const view = localView(room)
    return FILLERS[room.furniture](view).map(({ kind, u, v, turn = 0, scale }) => {
      const [x, z] = view.toMap(u, v)
      return { kind, x, z, scale, turn: view.turn + turn }
    })
  })
  const group = new Group()
  const byKind = groupBy(items, (item) => item.kind)
  Object.entries(createShapes()).forEach(([kind, parts]) => {
    const found = byKind.get(kind)
    if (found) parts.forEach(([geometry, material]) => group.add(copies(geometry, material, found)))
  })
  return group
}

/** Plants in pots, for corridor corners. */
export const createPlants = (spots) => {
  const group = new Group()
  group.add(
    copies(new CylinderGeometry(0.24, 0.18, 0.45, 14).translate(0, 0.225, 0),
      new MeshStandardMaterial({ color: '#b86a46', roughness: 0.9 }), spots),
    copies(new CylinderGeometry(0.06, 0.34, 0.75, 9).translate(0, 0.8, 0),
      new MeshStandardMaterial({ color: '#5d7f43', roughness: 1 }), spots),
  )
  return group
}
