// Every room, corridor, lift and staircase as rectangles on a 2.5 m grid. Walls are worked out
// from it: a wall stands wherever two neighbouring cells belong to different spaces.
export const CELL = 2.5

export const BLOCKS = [
  { x0: -37.5, x1: 37.5, z0: -15, z1: 15, floors: 3 },
  { x0: -37.5, x1: 37.5, z0: 40, z1: 60, floors: 2 },
  { x0: 17.5, x1: 27.5, z0: 20, z1: 30, floors: 1 },
]

const space = (type) => (floor, [x0, x1], [z0, z1], more = {}) =>
  ({ type, floor, x0, x1, z0, z1, ...more })
const corridor = space('corridor')
const lift = space('lift')
const stairs = space('stairs')
const anyRoom = space('room')
// `door` is the middle of a wide doorway. A room without `place` is for staff and has a shut door.
const room = (place, floor, x, z, door, furniture) =>
  anyRoom(floor, x, z, { place, door: { x: door[0], z: door[1] }, furniture })
const staff = (floor, x, z, doorX, doorZ) =>
  anyRoom(floor, x, z, { place: null, door: doorX === undefined ? null : { x: doorX, z: doorZ }, furniture: 'desks' })

const ward = (...args) => ({ ...staff(...args), furniture: 'beds' }) // beds, but no name of its own

const SOUTH = [-15, -2.5]
const NORTH = [2.5, 15]
const B_SOUTH = [40, 47.5]
const B_NORTH = [52.5, 60]

const shafts = (floor, z) => [
  lift(floor, [-7.5, -2.5], [z + 2.5, z + 7.5]),
  stairs(floor, [2.5, 7.5], [z + 2.5, z + 10]),
]

const upperFloorA = (floor, west, east) => [
  corridor(floor, [-37.5, 37.5], [-2.5, 2.5]),
  ...shafts(floor, 0),
  room(west, floor, [-37.5, -20], NORTH, [-30, 2.5], 'beds'),
  room(east, floor, [20, 37.5], NORTH, [30, 2.5], 'beds'),
  ward(floor, [-20, -7.5], NORTH, -13.75, 2.5),
  staff(floor, [-7.5, -2.5], [7.5, 15]),
  staff(floor, [-2.5, 2.5], NORTH, 1.25, 2.5),
  staff(floor, [2.5, 7.5], [10, 15]),
  ward(floor, [7.5, 20], NORTH, 13.75, 2.5),
  ward(floor, [-37.5, -20], SOUTH, -28.75, -2.5),
  ward(floor, [-20, -5], SOUTH, -11.25, -2.5),
  staff(floor, [-5, 5], SOUTH, 1.25, -2.5),
  ward(floor, [5, 20], SOUTH, 13.75, -2.5),
  ward(floor, [20, 37.5], SOUTH, 28.75, -2.5),
]

export const SPACES = [
  // Ground floor, Block A
  corridor(0, [-37.5, 37.5], [-2.5, 2.5]),
  corridor(0, [-2.5, 2.5], SOUTH),
  corridor(0, [-32.5, -27.5], SOUTH),
  corridor(0, [-2.5, 2.5], NORTH),
  corridor(0, [27.5, 32.5], [2.5, 47.5]),
  ...shafts(0, 0),
  room('emergency', 0, [-27.5, -17.5], SOUTH, [-27.5, -10], 'beds'),
  room('blanket-counter', 0, [-17.5, -10], SOUTH, [-15, -2.5], 'counter'),
  room('reception', 0, [-10, -2.5], SOUTH, [-2.5, -10], 'counter'),
  room('hot-water', 0, [10, 20], SOUTH, [15, -2.5], 'counter'),
  room('warm-hall', 0, [-37.5, -20], NORTH, [-30, 2.5], 'heated'),
  room('g05', 0, [15, 27.5], NORTH, [27.5, 10], 'seats'),
  room('g07', 0, [17.5, 27.5], [20, 30], [27.5, 25], 'seats'),
  staff(0, [-37.5, -32.5], SOUTH, -32.5, -6.25),
  staff(0, [2.5, 10], SOUTH, 2.5, -6.25),
  staff(0, [20, 27.5], SOUTH, 23.75, -2.5),
  staff(0, [27.5, 37.5], SOUTH, 33.75, -2.5),
  staff(0, [-20, -7.5], NORTH, -13.75, 2.5),
  staff(0, [-7.5, -2.5], [7.5, 15]),
  staff(0, [2.5, 7.5], [10, 15]),
  staff(0, [7.5, 15], NORTH, 11.25, 2.5),
  staff(0, [32.5, 37.5], NORTH, 32.5, 8.75),

  // Ground floor, Block B
  corridor(0, [-37.5, 37.5], [47.5, 52.5]),
  corridor(0, [-2.5, 2.5], B_SOUTH),
  ...shafts(0, 50),
  room('xray', 0, [-37.5, -22.5], B_SOUTH, [-30, 47.5], 'scanner'),
  room('pharmacy', 0, [10, 20], B_SOUTH, [15, 47.5], 'counter'),
  staff(0, [-22.5, -10], B_SOUTH, -16.25, 47.5),
  staff(0, [-10, -2.5], B_SOUTH, -6.25, 47.5),
  staff(0, [2.5, 10], B_SOUTH, 6.25, 47.5),
  staff(0, [20, 27.5], B_SOUTH, 23.75, 47.5),
  staff(0, [32.5, 37.5], B_SOUTH, 33.75, 47.5),
  staff(0, [-37.5, -22.5], B_NORTH, -28.75, 52.5),
  staff(0, [-22.5, -7.5], B_NORTH, -13.75, 52.5),
  staff(0, [-7.5, -2.5], [57.5, 60]),
  staff(0, [-2.5, 2.5], B_NORTH, 1.25, 52.5),
  staff(0, [7.5, 22.5], B_NORTH, 13.75, 52.5),
  staff(0, [22.5, 37.5], B_NORTH, 28.75, 52.5),

  // First floor
  ...upperFloorA(1, 'medicine-ward', 'icu'),
  corridor(1, [-37.5, 37.5], [47.5, 52.5]),
  ...shafts(1, 50),
  room('lab', 1, [-37.5, -20], B_NORTH, [-30, 52.5], 'counter'),
  room('blood-bank', 1, [20, 37.5], B_NORTH, [30, 52.5], 'counter'),
  staff(1, [-20, -7.5], B_NORTH, -13.75, 52.5),
  staff(1, [-7.5, -2.5], [57.5, 60]),
  staff(1, [-2.5, 2.5], B_NORTH, 1.25, 52.5),
  staff(1, [7.5, 20], B_NORTH, 13.75, 52.5),
  staff(1, [-37.5, -20], B_SOUTH, -28.75, 47.5),
  staff(1, [-20, -5], B_SOUTH, -11.25, 47.5),
  staff(1, [-5, 5], B_SOUTH, 1.25, 47.5),
  staff(1, [5, 20], B_SOUTH, 13.75, 47.5),
  staff(1, [20, 37.5], B_SOUTH, 28.75, 47.5),

  // Second floor
  ...upperFloorA(2, 'maternity', 'chest-ward'),
]

// Ways in and out of the building, 5 m wide.
const ENTRANCES = [[0, -15], [-30, -15], [0, 15], [0, 40]]

const near = (a, b, limit) => Math.abs(a - b) < limit
const isGallery = (x, z) => near(x, 30, 3) && z > 15 && z < 40 // glass corridor between the blocks

export const spacesOn = (floor) => SPACES.filter((s) => s.floor === floor)
export const roomOf = (placeId) => SPACES.find((s) => s.place && s.place === placeId)

/** The 2.5 m cells of a space, as their corner with the lowest x and z. */
export const cellsOf = ({ x0, x1, z0, z1 }) =>
  Array.from({ length: (x1 - x0) / CELL }, (_, i) => x0 + i * CELL).flatMap((x) =>
    Array.from({ length: (z1 - z0) / CELL }, (_, j) => ({ x, z: z0 + j * CELL })))

// A doorway takes two cells of wall. A staff door is one cell and stays shut.
const doorwayAt = (edge, rooms) => rooms.some(({ place, door }) => {
  if (!place) return false
  const [along, across] = edge.alongX ? ['x', 'z'] : ['z', 'x']
  return edge[across] === door[across] && near(edge[along], door[along], CELL)
})

const SHAFTS = new Set(['lift', 'stairs'])
const isShaftDoor = (edge, a, b) => edge.alongX &&
  ((a.type === 'corridor' && SHAFTS.has(b.type)) || (b.type === 'corridor' && SHAFTS.has(a.type)))

const kindOf = (edge, a, b, rooms) => {
  if (!b) {
    if (edge.alongX && edge.floor === 0 &&
      ENTRANCES.some(([x, z]) => z === edge.z && near(x, edge.x, CELL))) return 'open'
    return isGallery(edge.x, edge.z) ? 'glass' : 'outside'
  }
  if (a.type === 'corridor' && b.type === 'corridor') return 'open'
  if (isShaftDoor(edge, a, b)) return 'shaft'
  return doorwayAt(edge, rooms) ? 'doorway' : 'inside'
}

/**
 * One wall piece per cell edge: { x, z, alongX, kind, outX, outZ, spaces }.
 * x and z are the middle of the piece. outX and outZ point away from the first space.
 */
export const wallsOn = (floor) => {
  const spaces = spacesOn(floor)
  const rooms = spaces.filter((s) => s.type === 'room')
  const owner = new Map(spaces.flatMap((s) => cellsOf(s).map(({ x, z }) => [`${x},${z}`, s])))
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
      const kind = kindOf(edge, a, b, rooms)
      return kind === 'open' ? [] : [{ ...edge, kind, spaces: [a, b] }]
    })
  })
}

/** A point just inside the room of a place, or null when the place has no room or is in it. */
export const entryOf = ({ id, x, z }) => {
  const found = roomOf(id)
  if (!found || (x > found.x0 && x < found.x1 && z > found.z0 && z < found.z1)) return null
  const { door } = found
  const isOnX = door.z === found.z0 || door.z === found.z1
  return isOnX
    ? { x: door.x, z: door.z + (door.z === found.z0 ? 2.5 : -2.5) }
    : { x: door.x + (door.x === found.x0 ? 2.5 : -2.5), z: door.z }
}
