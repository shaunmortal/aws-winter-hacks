// Builds the hospital from the same floor plan the routes use, so what you see is where you walk.
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, Vector2,
} from './vendor/three.js'
import { BLOCKS, FLOORS } from './building.js'
import { CELL, cellsOf, roomOf, spacesOn, wallsOn } from './floor-plan.js'
import { createFurniture, createPlants } from './scene-rooms.js'
import { copies, standing, tiled } from './scene-shapes.js'
import {
  ceiling, createRandom, facade, grain, hospitalWall, litWindow, numberPlates, signBoard, terrazzo, tiles, windowWall, wood,
} from './scene-textures.js'
import { LIFT_DEPTH, STAIRS, STOREY } from './walk-path.js'
import { groupBy } from './group.js'

export const LOW_WALL = 1.4 // walls are cut here when a floor is open to look inside
const WALL_HEIGHT = STOREY - 0.02
const CEILING_HEIGHT = 3.4
const DOOR_HEIGHT = 2.5
const SLAB = 0.3
const INNER = 0.16
const OUTER = 0.26
const STEPS_PER_FLIGHT = 13
const FLOOR_COLORS = {
  clinic: '#d3dfe6', service: '#dcd8e3', emergency: '#ecccc3', warmth: '#efdcb9', room: '#e9e9e4',
}
const DOOR_OPENING = { wide: 3, narrow: 1.6 }
const LONG_BLOCKS = BLOCKS.filter((b) => b.x1 - b.x0 > 20) // all but the galleries
const PLANTS = LONG_BLOCKS.flatMap(({ x0, x1, z0, z1 }) =>
  [x0 + 0.9, x1 - 0.9].map((x) => ({ x, z: (z0 + z1) / 2 + 1.7 })))

const createMaterials = () => {
  const plain = (color, more = {}) => new MeshStandardMaterial({ color, roughness: 0.85, ...more })
  const textured = (map, more = {}) => plain('#ffffff', { map, ...more })
  const floorTiles = tiles()
  const roof = textured(grain(3, {
    base: '#cfcabf', spots: ['rgba(90,84,74,0.12)', 'rgba(255,255,255,0.14)'], repeat: [0.08, 0.08],
  }))
  const wallMap = hospitalWall()
  const wall = textured(wallMap, { emissive: '#ffffff', emissiveMap: wallMap, emissiveIntensity: 0.14 })
  const facadeWall = textured(facade())
  const cream = plain('#efe9dc')
  const lowWall = plain('#f6f3ec')
  const lowOuter = plain('#e9dfca')
  const cap = plain('#8d979a')
  return {
    corridor: textured(terrazzo(), { roughness: 0.38 }),
    ceiling: textured(ceiling(), { roughness: 1, emissive: '#fffaf0', emissiveIntensity: 0.3 }),
    // Order of the sides of a box: right, left, top, bottom, front (outside), back.
    inner: [wall, wall, cream, cream, wall, wall],
    outer: [cream, cream, cream, cream, facadeWall, textured(windowWall())],
    innerLow: [lowWall, lowWall, cap, cap, lowWall, lowWall],
    outerLow: [lowOuter, lowOuter, cap, cap, lowOuter, lowWall],
    cream,
    roof,
    steel: plain('#b4bcc0', { metalness: 0.7, roughness: 0.35 }),
    frame: plain('#5d7076', { metalness: 0.4, roughness: 0.5 }),
    stair: plain('#d8d2c4'),
    door: textured(wood(), { roughness: 0.6 }),
    tank: plain('#23282a', { roughness: 0.6 }),
    glass: plain('#bfe0ea', {
      metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.24, depthWrite: false, side: DoubleSide,
    }),
    lamp: new MeshBasicMaterial({ color: '#ffffff' }),
    litWindow: new MeshBasicMaterial({ map: litWindow(), transparent: true, opacity: 0, visible: false, fog: false }),
    rooms: Object.fromEntries(Object.entries(FLOOR_COLORS).map(([kind, color]) =>
      [kind, textured(floorTiles, { color, roughness: 0.6 })])),
    chosen: textured(floorTiles, { color: '#f5ab74', roughness: 0.6 }),
  }
}

// `outX, outZ` of a wall point out of the building, and the front of a box is its outside.
const turnOf = ({ alongX, outX, outZ }) => {
  if (alongX) return outZ < 0 ? 0 : Math.PI
  return outX > 0 ? Math.PI / 2 : -Math.PI / 2
}
const placed = (wall) => ({ x: wall.x, z: wall.z, turn: turnOf(wall) })

const doorOf = (wall) => wall.spaces.find((s) => s?.door).door
const openingOf = ({ isWide }) => (isWide ? DOOR_OPENING.wide : DOOR_OPENING.narrow)

// What is left of a wall piece next to the opening of a door.
const jambOf = (wall) => {
  const door = doorOf(wall)
  const opening = openingOf(door)
  const width = CELL - opening / 2
  return {
    ...placed(wall), x: door.x + Math.sign(wall.x - door.x) * (opening + width) / 2, scale: [width, 1, 1],
  }
}

// At dawn the light is on behind some of the windows.
const litWindows = (material, walls, seed) => {
  const random = createRandom(seed)
  const lit = walls.filter((w) => w.kind === 'outside' && random() < 0.5)
  const mesh = copies(new PlaneGeometry(1.64, 1.45).translate(0, 1.775, OUTER / 2 + 0.02), material, lit.map(placed))
  const tint = new Color()
  lit.forEach((_, i) => mesh.setColorAt(i, tint.setScalar(0.3 + random() * 0.7)))
  return mesh
}

const addWalls = (group, materials, walls, height) => {
  const isLow = height === LOW_WALL
  const [inner, outer] = isLow
    ? [materials.innerLow, materials.outerLow] : [materials.inner, materials.outer]
  const of = (kind) => walls.filter((w) => w.kind === kind)
  group.add(
    copies(standing(CELL + INNER, height, INNER), inner, of('inside').map(placed)),
    copies(standing(CELL + OUTER, height, OUTER), outer, of('outside').map(placed)),
    copies(standing(1, height, INNER), inner, of('doorway').map(jambOf)),
    copies(standing(CELL, height, 0.04), materials.glass, of('glass').map(placed)),
    copies(standing(0.1, height, 0.16), materials.frame, of('glass').map(({ x, z }) => ({ x, z: z - CELL / 2 }))),
    copies(standing(CELL, 0.1, 0.14), materials.frame,
      of('glass').flatMap((w) => [0, height - 0.1].map((y) => ({ ...placed(w), y })))),
  )
  if (isLow) return
  group.add(copies(standing(CELL, WALL_HEIGHT - DOOR_HEIGHT, INNER), materials.cream,
    of('doorway').map((w) => ({ ...placed(w), y: DOOR_HEIGHT }))))
}

const addFloors = (group, materials, spaces, kindOf) => {
  const tile = new PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2)
  const centres = (found) => found.flatMap(cellsOf)
    .map(({ x, z }) => ({ x: x + CELL / 2, y: 0.01, z: z + CELL / 2 }))
  const rooms = groupBy(spaces.filter((s) => s.type === 'room'), (s) => kindOf(s.place))
  group.add(
    copies(tile, materials.corridor, centres(spaces.filter((s) => s.type === 'corridor'))),
    ...[...rooms].map(([kind, found]) => copies(tile, materials.rooms[kind], centres(found))),
  )
}

const corridorSide = ({ spaces, outX, outZ }) =>
  (spaces[0].type === 'corridor' ? [-outX, -outZ] : [outX, outZ])

// Things along corridor walls. Only solid walls between a corridor and something else count.
const addCorridorDetails = ({ base, detail }, materials, walls, seed) => {
  const random = createRandom(seed)
  const solid = walls.filter((w) => w.kind === 'inside' && w.spaces.some((s) => s.type === 'corridor'))
  const off = (w, distance, y = 0) => {
    const [inX, inZ] = corridorSide(w)
    return { ...placed(w), x: w.x + inX * distance, z: w.z + inZ * distance, y }
  }
  const benches = solid.filter(() => random() > 0.45)
  base.add(
    copies(standing(1.9, 0.07, 0.46), materials.steel, benches.map((w) => off(w, 0.45, 0.44))),
    copies(standing(1.9, 0.34, 0.05), materials.steel, benches.map((w) => off(w, 0.2, 0.6))),
    copies(standing(0.07, 0.44, 0.4), materials.frame, benches.map((w) => off(w, 0.45))),
  )
  // Small rooms have a wooden door that stands open into the room.
  const doors = walls.filter((w) => w.kind === 'doorway' && !doorOf(w).isWide && w.x < doorOf(w).x).map((w) => {
    const [, inZ] = corridorSide(w)
    return { x: doorOf(w).x - DOOR_OPENING.narrow / 2, z: w.z - inZ * 0.78 }
  })
  detail.add(
    copies(standing(0.06, DOOR_HEIGHT - 0.05, 1.5), materials.door, doors),
    copies(new CylinderGeometry(0.025, 0.025, CELL, 8).rotateZ(Math.PI / 2), materials.steel,
      solid.map((w) => off(w, 0.16, 0.95))),
  )
}

const isOnOuterWall = ({ x, z }) => BLOCKS.some(({ x0, z0 }) => x === x0 || z === z0)

const addCeiling = ({ detail }, materials, spaces) => {
  const cells = spaces.filter((s) => s.type === 'corridor' || s.type === 'room').flatMap(cellsOf)
  detail.add(
    copies(new PlaneGeometry(CELL, CELL).rotateX(Math.PI / 2), materials.ceiling,
      cells.map(({ x, z }) => ({ x: x + CELL / 2, y: CEILING_HEIGHT, z: z + CELL / 2 }))),
    copies(new BoxGeometry(1.2, 0.05, 0.4), materials.lamp,
      cells.filter(({ x, z }) => (x / CELL + z / CELL) % 2 === 0 && x % 5 === 0 && !isOnOuterWall({ x, z }))
        .map(({ x, z }) => ({ x, y: CEILING_HEIGHT - 0.03, z }))),
  )
}

// Hangs across the corridor, readable from both directions.
const hangingSign = (name, x, z, kind) => {
  const map = signBoard(name.hi, name.name, kind)
  const material = new MeshStandardMaterial({
    map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.35, roughness: 0.8,
  })
  return [-1, 1].map((side) => {
    const sign = new Mesh(new PlaneGeometry(2.9, 0.81), material)
    sign.position.set(x + side * 0.03, 2.95, -z)
    sign.rotation.y = (side * Math.PI) / 2
    return sign
  })
}

const addSigns = ({ detail }, map, floor) => {
  const places = map.places.filter((p) => p.floor === floor && roomOf(p.id) && p.kind !== 'room')
  const middleOf = ({ z0, door }) => door.z + (door.z === z0 ? -CELL : CELL)
  detail.add(
    ...places.flatMap((p) =>
      hangingSign(p, p.x, middleOf(roomOf(p.id)), p.kind === 'emergency' ? 'red' : undefined)),
    ...map.shafts.flatMap((s) => {
      const { z0 } = spacesOn(floor).find(({ type, x0, x1, ...space }) =>
        type === s.type && s.x > x0 && s.x < x1 && space.shaft === s.id)
      return hangingSign(s, s.x, z0 - CELL, 'dark')
    }),
  )
}

// A number plate sticks out of the wall over every door, so it can be read along the corridor.
const createPlates = (rooms, { areaOf }, material) => {
  const [half, low, high, reach] = [0.02, 2.56, 2.92, 0.78]
  const corners = rooms.flatMap(({ place, index }) => {
    const { door, z0 } = roomOf(place.id)
    const inward = door.z === z0 ? 1 : -1 // towards the corridor, in world z
    const wall = -door.z + inward * 0.1
    const { u0, u1, v0, v1 } = areaOf(index)
    return [-1, 1].flatMap((side) => {
      const x = door.x + side * half
      // The text starts at the wall or at the free end, whichever is left for the reader.
      const [left, right] = side * inward > 0 ? [wall + inward * reach, wall] : [wall, wall + inward * reach]
      const at = (z, y, u, v) => ({ position: [x, y, z], uv: [u, v], normal: [side, 0, 0] })
      const [a, b, c, d] = [at(left, low, u0, v0), at(right, low, u1, v0), at(right, high, u1, v1), at(left, high, u0, v1)]
      return [a, b, c, a, c, d]
    })
  })
  const geometry = new BufferGeometry()
  ;[['position', 3], ['normal', 3], ['uv', 2]].forEach(([name, size]) =>
    geometry.setAttribute(name, new Float32BufferAttribute(corners.flatMap((corner) => corner[name]), size)))
  return new Mesh(geometry, material)
}

const stairSteps = ({ x0, x1, z0 }) => {
  const x = (x0 + x1) / 2
  const z = z0 - CELL // the corridor point in front of the stairs
  const rise = STOREY / 2 / STEPS_PER_FLIGHT
  const run = (STAIRS.far - STAIRS.near) / STEPS_PER_FLIGHT
  const steps = Array.from({ length: STEPS_PER_FLIGHT }, (_, i) => [
    { x: x - STAIRS.side, y: i * rise, z: z + STAIRS.near + (i + 0.5) * run },
    { x: x + STAIRS.side, y: STOREY / 2 + i * rise, z: z + STAIRS.far - (i + 0.5) * run },
  ]).flat()
  return { rise, run, steps, landing: { x, y: STOREY / 2 - 0.16, z: z + STAIRS.far + 0.75 } }
}

const addShafts = ({ full, low, base }, materials, spaces, isTop) => {
  const lifts = spaces.filter((s) => s.type === 'lift').map((s) => ({ x: (s.x0 + s.x1) / 2, z: s.z0 }))
  full.add(
    copies(standing(1.35, WALL_HEIGHT, 0.2), materials.steel,
      lifts.flatMap(({ x, z }) => [-1.82, 1.82].map((side) => ({ x: x + side, z })))),
    copies(standing(5, WALL_HEIGHT - DOOR_HEIGHT, 0.2), materials.steel, lifts.map((l) => ({ ...l, y: DOOR_HEIGHT }))),
  )
  low.add(
    copies(standing(1.35, LOW_WALL, 0.2), materials.steel,
      lifts.flatMap(({ x, z }) => [-1.82, 1.82].map((side) => ({ x: x + side, z })))),
    copies(standing(4.8, 0.05, 4.8), materials.steel, lifts.map(({ x, z }) => ({ x, z: z + CELL }))),
  )
  spaces.filter((s) => s.type === 'stairs' && !isTop(s)).forEach((s) => {
    const { rise, run, steps, landing } = stairSteps(s)
    const build = (group) => group.add(
      copies(standing(2.1, rise, run + 0.04), materials.stair, steps),
      copies(standing(4.7, 0.16, 1.5), materials.stair, [landing]),
    )
    build(full)
    const squashed = new Group()
    squashed.scale.y = LOW_WALL / STOREY
    build(squashed)
    low.add(squashed)
  })
  const bottom = spaces.filter((s) => s.floor === 0 && s.type !== 'room' && s.type !== 'corridor')
  if (bottom.length > 0) {
    base.add(copies(standing(CELL, 0.02, CELL), materials.stair,
      bottom.flatMap(cellsOf).map(({ x, z }) => ({ x: x + CELL / 2, y: -0.015, z: z + CELL / 2 }))))
  }
}

const rectangle = ({ x0, x1, z0, z1 }) =>
  [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new Vector2(x, z))

const slabFor = (block, holes, material) => {
  const shape = new Shape(rectangle(block))
  shape.holes = holes.map((s) => new Path(rectangle({
    x0: s.x0 + 0.1, x1: s.x1 - 0.1, z0: s.z0 + 0.1, z1: s.z1 - 0.1,
  })))
  const geometry = new ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false })
  return new Mesh(geometry.rotateX(-Math.PI / 2).translate(0, -SLAB - 0.01, 0), material)
}

const addSlabs = ({ base, lids }, materials, floor, spaces) => {
  BLOCKS.forEach((block) => {
    const holes = spaces.filter((s) => floor > 0 && (s.type === 'lift' || s.type === 'stairs') &&
      s.z0 >= block.z0 && s.z1 <= block.z1)
    if (floor < block.floors) base.add(slabFor(block, holes, materials.roof))
    if (floor !== block.floors - 1) return
    const roof = slabFor(block, [], materials.roof)
    roof.position.y = STOREY + SLAB
    const [width, depth] = [block.x1 - block.x0, block.z1 - block.z0]
    const [x, z] = [(block.x0 + block.x1) / 2, (block.z0 + block.z1) / 2]
    lids.add(roof, copies(standing(1, 0.95, 1), materials.cream, [
      { x, y: STOREY, z: block.z0, scale: [width + OUTER, 1, OUTER] },
      { x, y: STOREY, z: block.z1, scale: [width + OUTER, 1, OUTER] },
      { x: block.x0, y: STOREY, z, scale: [OUTER, 1, depth] },
      { x: block.x1, y: STOREY, z, scale: [OUTER, 1, depth] },
    ]), copies(new CylinderGeometry(0.95, 0.95, 1.7, 20).translate(0, 1.2, 0), materials.tank,
      width < 20 ? [] : [-26, -23.6, 24].map((tankX) => ({ x: tankX, y: STOREY, z: z + 4 }))))
  })
  if (floor > 0) return
  lids.add(
    copies(standing(9, 0.3, 4.4), materials.cream,
      [{ x: 0, y: 3.5, z: -12.2 }, { x: -30, y: 3.5, z: -12.2 }]),
    copies(new CylinderGeometry(0.16, 0.16, 3.5, 14).translate(0, 1.75, 0), materials.cream,
      [0, -30].flatMap((x) => [-4, 4].map((side) => ({ x: x + side, z: -14 })))),
  )
}

const PART_NAMES = ['base', 'full', 'low', 'detail', 'lids']

const createFloor = (map, materials, plates, floor) => {
  const parts = Object.fromEntries(PART_NAMES.map((name) => [name, new Group()]))
  const spaces = spacesOn(floor)
  const walls = wallsOn(floor)
  const kinds = new Map(map.places.map((p) => [p.id, p.kind]))
  addWalls(parts.full, materials, walls, WALL_HEIGHT)
  addWalls(parts.low, materials, walls, LOW_WALL)
  parts.full.add(litWindows(materials.litWindow, walls, 7 + floor * 13))
  addCorridorDetails(parts, materials, walls, 5 + floor * 31)
  addCeiling(parts, materials, spaces)
  addSigns(parts, map, floor)
  parts.detail.add(createPlates(plates.rooms.filter(({ place }) => place.floor === floor), plates, plates.material))
  addShafts(parts, materials, spaces, () => floor === FLOORS.at(-1))
  addSlabs(parts, materials, floor, spaces)
  parts.base.add(createFurniture(spaces.filter((s) => s.type === 'room')), createPlants(PLANTS))
  const group = new Group()
  group.add(...Object.values(parts))
  group.traverse((node) => {
    node.castShadow = ![materials.glass, materials.litWindow].includes(node.material)
    node.receiveShadow = true
  })
  addFloors(parts.base, materials, spaces, (place) => kinds.get(place) ?? 'room')
  parts.base.children.forEach((mesh) => { mesh.receiveShadow = true })
  return { group, ...parts }
}

const createPlateData = (map) => {
  const rooms = map.places.filter((p) => p.number).map((place, index) => ({ place, index }))
  const { texture, areaOf } = numberPlates(rooms.map(({ place }) => place.number))
  const material = new MeshStandardMaterial({
    map: texture, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.35, roughness: 0.8,
  })
  return { rooms, areaOf, material }
}

/**
 * One group per floor. `full` and `low` are the same walls, whole and cut open. `detail` is only
 * seen from inside, `lids` are the roofs.
 */
export const createBuilding = (map) => {
  const materials = createMaterials()
  const plates = createPlateData(map)
  const floors = FLOORS.map((floor) => createFloor(map, materials, plates, floor))
  const chosen = new Mesh(new PlaneGeometry(), materials.chosen)
  chosen.receiveShadow = true
  const highlight = (placeId) => {
    chosen.removeFromParent()
    const room = roomOf(placeId)
    if (!room) return
    chosen.geometry.dispose()
    chosen.geometry = tiled(room.x1 - room.x0, room.z1 - room.z0, CELL)
    chosen.position.set((room.x0 + room.x1) / 2, 0.02, -(room.z0 + room.z1) / 2)
    floors[room.floor].base.add(chosen)
  }
  return { floors, materials, highlight }
}

/** The lift cabin that rides with the camera. Its front is open. */
export const createLiftCabin = ({ steel, lamp, frame }) => {
  const cabin = new Group()
  const box = (size, [x, y, z], material) => {
    const mesh = new Mesh(new BoxGeometry(...size), material)
    mesh.position.set(x, y, z)
    cabin.add(mesh)
  }
  const back = -(LIFT_DEPTH - CELL)
  box([2.3, 2.6, 0.05], [0, 1.3, back], steel)
  box([0.05, 2.6, 2.5], [-1.15, 1.3, 0], steel)
  box([0.05, 2.6, 2.5], [1.15, 1.3, 0], steel)
  box([2.3, 0.05, 2.5], [0, 0.02, 0], frame)
  box([2.3, 0.05, 2.5], [0, 2.6, 0], steel)
  box([1, 0.04, 1], [0, 2.56, 0], lamp)
  return cabin
}
