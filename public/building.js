// Works out the whole hospital from rooms.js: rooms, corridors, lifts and stairs (SPACES) and the
// places and links the routes run on (BUILDING). x and z are metres, floor 0 is the ground floor.
//
// Block A, B and C stand behind each other. Two open courtyards (short, cold) and a covered
// gallery on the east side (longer, warm, also on the first floor) join them.
import { DEPARTMENTS, OUTSIDE, TOILET } from './rooms.js'
import { linkKey } from './route.js'

export const FLOORS = [0, 1, 2, 3]
export const SLOT = 5
const HALF = SLOT / 2
const LAST_SLOT = 55
const ROOM_DEPTH = 7.5
const DOOR_TO_PLACE = 2.5 // a place is this far inside the door of its room
const SLOTS = Array.from({ length: (2 * LAST_SLOT) / SLOT + 1 }, (_, i) => i * SLOT - LAST_SLOT)

const BLOCK_Z = { A: 0, B: 45, C: 90 }
const GALLERY_X = 35
const GALLERY_FLOORS = [0, 1]
const SHAFT_WORDS = {
  lift: ['lift', 'elevator', 'लिफ्ट'], stairs: ['stairs', 'staircase', 'seedhi', 'zeena', 'सीढ़ी', 'ज़ीना'],
}
const SHAFT_SPOTS = [['lift', 1, -5], ['stairs', 1, 5], ['lift', 2, 25], ['stairs', 2, -35]]

// Hindi names are often followed by से or तक, so they use words that stay the same then.
// Openings from the corridor to the outside: [id, block, side, x, English, Hindi]
const ENTRANCES = [
  ['door-main', 'A', 'S', 0, 'the main entrance', 'मुख्य प्रवेश'],
  ['door-emergency', 'A', 'S', -30, 'the emergency entrance', 'आपातकालीन प्रवेश'],
  ['door-a-north', 'A', 'N', 0, 'the Block A courtyard door', 'ब्लॉक A आंगन द्वार'],
  ['door-b-south', 'B', 'S', 0, 'the Block B front door', 'ब्लॉक B मुख्य द्वार'],
  ['door-b-north', 'B', 'N', 0, 'the Block B courtyard door', 'ब्लॉक B आंगन द्वार'],
  ['door-c-south', 'C', 'S', 0, 'the Block C front door', 'ब्लॉक C मुख्य द्वार'],
]
const OUTDOOR_LINKS = [
  ['main-gate', 'door-main'], ['main-gate', 'door-emergency'], ['main-gate', 'rain-basera'],
  ['door-a-north', 'door-b-south'], ['door-b-north', 'door-c-south'],
]
const GALLERIES = [['A', 'B'], ['B', 'C']]

const signOf = (side) => (side === 'N' ? 1 : -1)
/** z of a point `depth` metres from the middle of the corridor, on the given side. */
const zAt = (block, side, depth) => BLOCK_Z[block] + signOf(side) * depth
const between = (a, b) => [Math.min(a, b), Math.max(a, b)]
const spaceAt = (type, floor, [x0, x1], [z0, z1], more = {}) => ({ type, floor, x0, x1, z0, z1, ...more })
const besideCorridor = (block, side) =>
  between(zAt(block, side, HALF), zAt(block, side, HALF + ROOM_DEPTH))

const blockFloors = Object.keys(BLOCK_Z).flatMap((block) => FLOORS.map((floor) => ({ block, floor })))

export const SHAFTS = Object.keys(BLOCK_Z).flatMap((block) =>
  SHAFT_SPOTS.map(([type, n, x]) => ({
    id: `${type}-${block}${n}`.toLowerCase(), type, block, x,
    name: `${type === 'lift' ? 'Lift' : 'Stairs'} ${block}${n}`,
    hi: `${type === 'lift' ? 'लिफ्ट' : 'सीढ़ी'} ${block}${n}`,
  })))

const hasGallery = (block, side, floor) => GALLERY_FLOORS.includes(floor) &&
  GALLERIES.some(([south, north]) => (side === 'N' ? south : north) === block)

const openingsOn = ({ block, floor }) => [
  ...(floor === 0 ? ENTRANCES.filter((e) => e[1] === block).map(([, , side, x]) => ({ side, x })) : []),
  ...['N', 'S'].filter((side) => hasGallery(block, side, floor)).map((side) => ({ side, x: GALLERY_X })),
]

/** Like A112: block A, first floor. Odd numbers are on the south side of the corridor. */
const numberOf = ({ block, floor }, side, x) => {
  const n = 2 * SLOTS.indexOf(x) + (side === 'S' ? 1 : 2)
  return `${block}${floor}${String(n).padStart(2, '0')}`
}

const bigRooms = (at) => DEPARTMENTS[at.block][at.floor].big
  .map(([id, side, x, slots, kind, furniture, name, hi, aliases]) =>
    ({ id, side, x, slots, kind, furniture, name, hi, aliases }))

const toilets = () => [-LAST_SLOT, LAST_SLOT].map((x) =>
  ({ side: 'S', x, slots: 1, kind: 'room', ...TOILET }))

// Everything that is not taken by a big room, a lift, stairs or a way through becomes a room.
const fillerRooms = (at, taken) => {
  const { name, hi, fill } = DEPARTMENTS[at.block][at.floor]
  const free = ['S', 'N'].flatMap((side) => SLOTS.filter((x) => !taken.has(`${side}${x}`)).map((x) => ({ side, x })))
  return free.map((spot, i) => {
    const unit = fill[i % fill.length]
    return {
      ...spot, slots: 1, kind: 'room', furniture: unit.furniture, aliases: [],
      name: `${name} ${unit.name}`, hi: `${hi} ${unit.hi}`,
    }
  })
}

const slotsOf = ({ side, x, slots }) => Array.from({ length: slots }, (_, i) => `${side}${x + i * SLOT}`)

const roomsOn = (at) => {
  const named = [...bigRooms(at), ...toilets()]
  const taken = new Set([
    ...named.flatMap(slotsOf),
    ...openingsOn(at).map(({ side, x }) => `${side}${x}`),
    ...SHAFT_SPOTS.map(([, , x]) => `N${x}`),
  ])
  return [...named, ...fillerRooms(at, taken)].map((room) => {
    const number = numberOf(at, room.side, room.x)
    if (room.kind !== 'room') return { ...room, ...at, number }
    // Many rooms share a name, so the number is a part of it.
    return {
      ...room, ...at, id: number.toLowerCase(), number, group: room.name,
      name: `${room.name} ${number}`, hi: `${room.hi} ${number}`,
    }
  })
}

const rooms = blockFloors.flatMap(roomsOn)

const junctionId = ({ block, floor }, x) => `${block}${floor}:${x}`.toLowerCase()

// People find a spot in a corridor by the lift or the door number next to it.
const landmark = (at, x) => {
  const shaft = SHAFTS.find((s) => s.block === at.block && s.x === x)
  if (shaft) return { name: shaft.name, hi: shaft.hi, shaft: shaft.id, aliases: SHAFT_WORDS[shaft.type] }
  const isHall = (x === 0 || x === GALLERY_X) && openingsOn(at).some((o) => o.x === x)
  const here = isHall ? [] : rooms.filter((r) => r.block === at.block && r.floor === at.floor)
  const room = here.find((r) => r.x === x) ?? here.find((r) => slotsOf(r).some((s) => s.slice(1) === String(x)))
  if (room) return { name: `room ${room.number}`, hi: `रूम ${room.number}` }
  return x === 0
    ? { name: `the Block ${at.block} main hall`, hi: `ब्लॉक ${at.block} मुख्य हॉल` }
    : { name: `the Block ${at.block} covered way`, hi: `ब्लॉक ${at.block} गैलरी` }
}

const corner = (at, x, z, id, names) =>
  ({ id, aliases: [], ...names, floor: at.floor, block: at.block, x, z, kind: 'junction' })

const places = [
  ...OUTSIDE.map(([id, kind, x, z, name, hi, aliases]) => ({ id, name, hi, floor: 0, x, z, kind, aliases })),
  ...rooms.map(({ id, name, hi, floor, block, number, group, x, side, kind, aliases }) =>
    ({ id, name, hi, number, group, floor, block, x, z: zAt(block, side, HALF + DOOR_TO_PLACE), kind, aliases })),
  ...blockFloors.flatMap((at) => SLOTS.map((x) =>
    corner(at, x, BLOCK_Z[at.block], junctionId(at, x), landmark(at, x)))),
  ...ENTRANCES.map(([id, block, side, x, name, hi]) =>
    corner({ block, floor: 0 }, x, zAt(block, side, HALF + ROOM_DEPTH), id, { name, hi })),
]

const links = [
  ...OUTDOOR_LINKS.map(([a, b]) => ({ a, b, type: 'outdoor' })),
  ...blockFloors.flatMap((at) => SLOTS.slice(1).map((x) =>
    ({ a: junctionId(at, x - SLOT), b: junctionId(at, x), type: 'corridor' }))),
  ...rooms.map((room) => ({ a: junctionId(room, room.x), b: room.id, type: 'corridor' })),
  ...ENTRANCES.map(([id, block, , x]) => ({ a: junctionId({ block, floor: 0 }, x), b: id, type: 'corridor' })),
  ...GALLERIES.flatMap(([south, north]) => GALLERY_FLOORS.map((floor) => ({
    a: junctionId({ block: south, floor }, GALLERY_X), b: junctionId({ block: north, floor }, GALLERY_X),
    type: 'corridor',
  }))),
  ...SHAFTS.flatMap(({ id, type, block, x }) => FLOORS.slice(1).map((floor) => ({
    a: junctionId({ block, floor: floor - 1 }, x), b: junctionId({ block, floor }, x), type, shaft: id,
  }))),
]

export const BUILDING = { places, links, shafts: SHAFTS }

const galleryBlocks = GALLERIES.map(([south, north]) => ({
  x0: GALLERY_X - HALF, x1: GALLERY_X + HALF,
  z0: zAt(south, 'N', HALF + ROOM_DEPTH), z1: zAt(north, 'S', HALF + ROOM_DEPTH), floors: GALLERY_FLOORS.length,
}))

/** Outlines of the buildings. */
export const BLOCKS = [
  ...Object.values(BLOCK_Z).map((z) => ({
    x0: -LAST_SLOT - HALF, x1: LAST_SLOT + HALF, z0: z - HALF - ROOM_DEPTH, z1: z + HALF + ROOM_DEPTH,
    floors: FLOORS.length,
  })),
  ...galleryBlocks,
]

/** Where people walk in from the open, as the middle of a 5 m wide opening. */
export const OPENINGS = ENTRANCES.map(([, block, side, x]) => ({ x, z: zAt(block, side, HALF + ROOM_DEPTH) }))

const roomSpace = ({ id, block, floor, side, x, slots, furniture, kind }) =>
  spaceAt('room', floor, [x - HALF, x + slots * SLOT - HALF], besideCorridor(block, side), {
    place: id, furniture, door: { x, z: zAt(block, side, HALF), isWide: kind !== 'room' },
  })

const shaftSpaces = ({ id, type, block, x }) => FLOORS.flatMap((floor) => {
  const across = [x - HALF, x + HALF]
  if (type === 'stairs') return [spaceAt('stairs', floor, across, besideCorridor(block, 'N'), { shaft: id })]
  const [z0, z1] = besideCorridor(block, 'N')
  return [
    spaceAt('lift', floor, across, [z0, z0 + SLOT], { shaft: id }),
    spaceAt('room', floor, across, [z0 + SLOT, z1], { place: null, door: null, furniture: 'none' }),
  ]
})

/** Everything with a floor, as rectangles on a 2.5 m grid. */
export const SPACES = [
  ...blockFloors.flatMap((at) => [
    spaceAt('corridor', at.floor, [-LAST_SLOT - HALF, LAST_SLOT + HALF], [BLOCK_Z[at.block] - HALF, BLOCK_Z[at.block] + HALF]),
    ...openingsOn(at).map(({ side, x }) =>
      spaceAt('corridor', at.floor, [x - HALF, x + HALF], besideCorridor(at.block, side))),
  ]),
  ...galleryBlocks.flatMap(({ x0, x1, z0, z1 }) =>
    GALLERY_FLOORS.map((floor) => spaceAt('corridor', floor, [x0, x1], [z0, z1], { isGallery: true }))),
  ...rooms.map(roomSpace),
  ...SHAFTS.flatMap(shaftSpaces),
]

/** Name of something that can be closed: a lift, stairs or a link between two places. */
export const closureName = (id) => {
  const shaft = SHAFTS.find((s) => s.id === id)
  if (shaft) return { name: shaft.name, hi: shaft.hi }
  const link = links.find((l) => linkKey(l.a, l.b) === id)
  const [a, b] = [link.a, link.b].map((end) => places.find((p) => p.id === end))
  const isOpenAir = link.type === 'outdoor'
  return {
    name: `${isOpenAir ? 'Open way' : 'Corridor'}: ${a.name} – ${b.name}`,
    hi: `${isOpenAir ? 'खुला रास्ता' : 'गलियारा'}: ${a.hi} – ${b.hi}`,
  }
}
