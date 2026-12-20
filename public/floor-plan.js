// Geometry of the floor plan on a 2.5 m grid. Walls are worked out from the spaces: a wall stands
// wherever two neighbouring cells belong to different spaces.
import { OPENINGS, SPACES } from './building.js'

export const CELL = 2.5

const near = (a, b, limit) => Math.abs(a - b) < limit

export const spacesOn = (floor) => SPACES.filter((s) => s.floor === floor)

const roomByPlace = new Map(SPACES.filter((s) => s.place).map((s) => [s.place, s]))
export const roomOf = (placeId) => roomByPlace.get(placeId)

/** The 2.5 m cells of a space, as their corner with the lowest x and z. */
export const cellsOf = ({ x0, x1, z0, z1 }) =>
  Array.from({ length: (x1 - x0) / CELL }, (_, i) => x0 + i * CELL).flatMap((x) =>
    Array.from({ length: (z1 - z0) / CELL }, (_, j) => ({ x, z: z0 + j * CELL })))

const SHAFTS = new Set(['lift', 'stairs'])
const isShaftDoor = (edge, a, b) => edge.alongX &&
  ((a.type === 'corridor' && SHAFTS.has(b.type)) || (b.type === 'corridor' && SHAFTS.has(a.type)))

// All room doors are in corridor walls and take two cells of wall.
const isDoorway = (edge, a, b) => edge.alongX && [a, b].some(({ door }) =>
  door && edge.z === door.z && near(edge.x, door.x, CELL))

const kindOf = (edge, a, b) => {
  if (!b) {
    if (edge.alongX && edge.floor === 0 &&
      OPENINGS.some(({ x, z }) => z === edge.z && near(x, edge.x, CELL))) return 'open'
    return a.isGallery ? 'glass' : 'outside'
  }
  if (a.type === 'corridor' && b.type === 'corridor') return 'open'
  if (isShaftDoor(edge, a, b)) return 'shaft'
  return isDoorway(edge, a, b) ? 'doorway' : 'inside'
}

/**
 * One wall piece per cell edge: { x, z, alongX, kind, outX, outZ, spaces }.
 * x and z are the middle of the piece. outX and outZ point away from the first space.
 */
export const wallsOn = (floor) => {
  const owner = new Map(spacesOn(floor).flatMap((s) => cellsOf(s).map(({ x, z }) => [`${x},${z}`, s])))
  const half = CELL / 2
  return [...owner].flatMap(([key, a]) => {
    const [x, z] = key.split(',').map(Number)
    return [
      { x: x + half, z, alongX: true, outX: 0, outZ: -1 },
      { x: x + half, z: z + CELL, alongX: true, outX: 0, outZ: 1 },
      { x, z: z + half, alongX: false, outX: -1, outZ: 0 },
      { x: x + CELL, z: z + half, alongX: false, outX: 1, outZ: 0 },
    ].flatMap((side) => {
      const b = owner.get(`${x + side.outX * CELL},${z + side.outZ * CELL}`)
      const isCounted = b && side.outX + side.outZ < 0 // the neighbour already lists this wall
      if (a === b || isCounted) return []
      const edge = { ...side, floor }
      const kind = kindOf(edge, a, b)
      return kind === 'open' ? [] : [{ ...edge, kind, spaces: [a, b] }]
    })
  })
}
