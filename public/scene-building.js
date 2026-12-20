// Builds the hospital from the same floor plan the routes use, so what you see is where you walk.
import {
  BoxGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Path, PlaneGeometry, Shape, Vector2,
} from './vendor/three.js'
import { BLOCKS, CELL, cellsOf, roomOf, spacesOn, wallsOn } from './floor-plan.js'
import { createFurniture, createPlants } from './scene-rooms.js'
import { copies, standing, tiled } from './scene-shapes.js'
import {
  ceiling, createRandom, facade, grain, hospitalWall, signBoard, terrazzo, tiles, windowWall, wood,
} from './scene-textures.js'
import { LIFT_DEPTH, STAIRS, STOREY } from './walk-path.js'

export const LOW_WALL = 1.4 // walls are cut here when a floor is open to look inside
const WALL_HEIGHT = STOREY - 0.02
const CEILING_HEIGHT = 3.4
const DOOR_HEIGHT = 2.5
const SLAB = 0.3
const INNER = 0.16
const OUTER = 0.26
const STEPS_PER_FLIGHT = 13
const FLOOR_COLORS = {
  clinic: '#c3dbef', service: '#d5cdec', emergency: '#f3b9b1', warmth: '#ffd79c', staff: '#dfe4e3',
}
const PLANTS = [
  [[-36.6, 1.7], [36.6, 1.7], [-1.8, -13.6], [1.8, -13.6], [-36.6, 48.3], [36.6, 51.7]],
  [[-36.6, 1.7], [36.6, 1.7], [-36.6, 48.3], [36.6, 51.7]],
  [[-36.6, 1.7], [36.6, 1.7]],
]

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
  const cap = plain('#47626a')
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
    rooms: Object.fromEntries(Object.entries(FLOOR_COLORS).map(([kind, color]) =>
      [kind, textured(floorTiles, { color, roughness: 0.6 })])),
    chosen: textured(floorTiles, { color: '#ff9d4d', roughness: 0.6 }),
  }
}

// `outX, outZ` of a wall point out of the building, and the front of a box is its outside.
const turnOf = ({ alongX, outX, outZ }) => {
  if (alongX) return outZ < 0 ? 0 : Math.PI
  return outX > 0 ? Math.PI / 2 : -Math.PI / 2
}
const placed = (wall) => ({ x: wall.x, z: wall.z, turn: turnOf(wall) })

// What is left of a wall next to a 3 m doorway.
const jambOf = (wall) => {
  const { door } = wall.spaces.find((s) => s?.place)
  const axis = wall.alongX ? 'x' : 'z'
  return { ...placed(wall), [axis]: wall[axis] + Math.sign(wall[axis] - door[axis]) * 0.75 }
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
  const centres = spaces.filter((s) => s.type === 'corridor').flatMap(cellsOf)
    .map(({ x, z }) => ({ x: x + CELL / 2, y: 0.01, z: z + CELL / 2 }))
  group.add(copies(tile, materials.corridor, centres))
  return new Map(spaces.filter((s) => s.type === 'room').map((s) => {
    const mesh = new Mesh(tiled(s.x1 - s.x0, s.z1 - s.z0, CELL), materials.rooms[kindOf(s.place)])
    mesh.position.set((s.x0 + s.x1) / 2, 0.01, -(s.z0 + s.z1) / 2)
    group.add(mesh)
    return [s, mesh]
  }))
}

const corridorSide = ({ spaces, outX, outZ }) =>
  (spaces[0].type === 'corridor' ? [-outX, -outZ] : [outX, outZ])

// Things along corridor walls. Only solid walls between a corridor and something else count.
const addCorridorDetails = ({ base, detail }, materials, spaces, walls, seed) => {
  const random = createRandom(seed)
  const staffDoors = spaces.filter((s) => s.type === 'room' && !s.place && s.door).map((s) => s.door)
  const hasDoor = (w) => staffDoors.some((d) => Math.hypot(d.x - w.x, d.z - w.z) < 0.1)
  const along = walls.filter((w) => w.kind === 'inside' && w.spaces.some((s) => s.type === 'corridor'))
  const off = (w, distance, y = 0) => {
    const [inX, inZ] = corridorSide(w)
    return { ...placed(w), x: w.x + inX * distance, z: w.z + inZ * distance, y }
  }
  const doors = along.filter(hasDoor)
  const solid = along.filter((w) => !hasDoor(w))
  const benches = solid.filter(() => random() > 0.78)
  base.add(
    copies(standing(1.15, LOW_WALL + 0.02, INNER + 0.1), materials.door, doors.map(placed)),
    copies(standing(1.9, 0.07, 0.46), materials.steel, benches.map((w) => off(w, 0.45, 0.44))),
    copies(standing(1.9, 0.34, 0.05), materials.steel, benches.map((w) => off(w, 0.2, 0.6))),
    copies(standing(0.07, 0.44, 0.4), materials.frame, benches.map((w) => off(w, 0.45))),
  )
  detail.add(
    copies(standing(1.15, 2.2, INNER + 0.11), materials.door, doors.map(placed)),
    copies(standing(1.4, 2.35, INNER + 0.06), materials.frame, doors.map(placed)),
    copies(new CylinderGeometry(0.025, 0.025, CELL, 8).rotateZ(Math.PI / 2), materials.steel,
      solid.map((w) => off(w, 0.16, 0.95))),
  )
}

const addCeiling = ({ detail }, materials, spaces) => {
  const cells = spaces.filter((s) => s.type === 'corridor' || s.type === 'room').flatMap(cellsOf)
  detail.add(
    copies(new PlaneGeometry(CELL, CELL).rotateX(Math.PI / 2), materials.ceiling,
      cells.map(({ x, z }) => ({ x: x + CELL / 2, y: CEILING_HEIGHT, z: z + CELL / 2 }))),
    copies(new BoxGeometry(1.2, 0.05, 0.4), materials.lamp,
      cells.filter(({ x, z }) => (x / CELL + z / CELL) % 2 === 0 && x % 5 === 0)
        .map(({ x, z }) => ({ x, y: CEILING_HEIGHT - 0.03, z }))),
  )
}

const addSigns = ({ detail }, places) => {
  const size = new PlaneGeometry(2.9, 0.81)
  places.forEach((place) => {
    const room = roomOf(place.id)
    if (!room) return
    const { door } = room
    const alongX = door.z === room.z0 || door.z === room.z1
    const map = signBoard(place.hi, place.name, place.kind === 'emergency' ? '#b3261e' : undefined)
    const material = new MeshStandardMaterial({
      map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.35, roughness: 0.8,
    })
    // Above the doorway, in the corridor, readable from both directions.
    const x = alongX ? door.x : door.x + (door.x === room.x0 ? -2.5 : 2.5)
    const z = alongX ? door.z + (door.z === room.z0 ? -2.5 : 2.5) : door.z
    ;[0, Math.PI].forEach((side) => {
      const sign = new Mesh(size, material)
      sign.position.set(x, 2.95, -z)
      sign.rotation.y = side + (alongX ? Math.PI / 2 : 0)
      sign.translateZ(0.03)
      detail.add(sign)
    })
  })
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
    copies(standing(5.6, 0.25, 25), materials.roof, [{ x: 30, y: CEILING_HEIGHT + 0.06, z: 27.5 }]),
    copies(standing(9, 0.3, 4.4), materials.cream,
      [{ x: 0, y: 3.5, z: -17.2 }, { x: -30, y: 3.5, z: -17.2 }]),
    copies(new CylinderGeometry(0.16, 0.16, 3.5, 14).translate(0, 1.75, 0), materials.cream,
      [0, -30].flatMap((x) => [-4, 4].map((side) => ({ x: x + side, z: -19 })))),
  )
}

const PART_NAMES = ['base', 'full', 'low', 'detail', 'lids']

const createFloor = (map, materials, floor) => {
  const parts = Object.fromEntries(PART_NAMES.map((name) => [name, new Group()]))
  const spaces = spacesOn(floor)
  const walls = wallsOn(floor)
  const kinds = new Map(map.places.map((p) => [p.id, p.kind]))
  const above = spacesOn(floor + 1)
  const isTop = (s) => !above.some((a) => a.type === s.type && a.x0 === s.x0 && a.z0 === s.z0)
  addWalls(parts.full, materials, walls, WALL_HEIGHT)
  addWalls(parts.low, materials, walls, LOW_WALL)
  addCorridorDetails(parts, materials, spaces, walls, 5 + floor * 31)
  addCeiling(parts, materials, spaces)
  addSigns(parts, map.places.filter((p) => p.floor === floor))
  addShafts(parts, materials, spaces, isTop)
  addSlabs(parts, materials, floor, spaces)
  parts.base.add(
    createFurniture(spaces.filter((s) => s.type === 'room')),
    createPlants(PLANTS[floor].map(([x, z]) => ({ x, z }))),
  )
  const group = new Group()
  group.add(...Object.values(parts))
  group.traverse((node) => {
    node.castShadow = node.material !== materials.glass
    node.receiveShadow = true
  })
  const roomFloors = addFloors(parts.base, materials, spaces, (place) => kinds.get(place) ?? 'staff')
  parts.base.children.forEach((mesh) => { mesh.receiveShadow = true })
  return { group, ...parts, roomFloors }
}

/**
 * One group per floor. `full` and `low` are the same walls, whole and cut open. `detail` is only
 * seen from inside, `lids` are the roofs.
 */
export const createBuilding = (map) => {
  const materials = createMaterials()
  const floors = [0, 1, 2].map((floor) => createFloor(map, materials, floor))
  const kinds = new Map(map.places.map((p) => [p.id, p.kind]))
  const highlight = (placeId) => floors.forEach(({ roomFloors }) =>
    roomFloors.forEach((mesh, { place }) => {
      const isChosen = place !== null && place === placeId
      mesh.material = isChosen ? materials.chosen : materials.rooms[kinds.get(place) ?? 'staff']
    }))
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
