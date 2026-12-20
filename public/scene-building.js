// Builds the hospital from the same map the routes use, so what you see is where you walk.
// Map z points away from the gate. In the 3D world that is -z, with y up.
import {
  BoxGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, InstancedMesh, Mesh,
  AdditiveBlending, MeshBasicMaterial, MeshStandardMaterial, Object3D, Path, PlaneGeometry, Shape,
  Vector2,
} from './vendor/three.js'
import {
  ceiling, createRandom, facadePanel, glow, grain, hospitalWall, signBoard, terrazzo, wood,
} from './scene-textures.js'
import { LIFT_DEPTH, STAIRS, STOREY } from './walk-path.js'

const CELL = 2.5 // corridors are two cells wide and every place sits on a multiple of 5 m
const WALL_HEIGHT = 3.4
const SLAB = 0.3
const PANEL_WIDTH = 4
const PANEL_HEIGHT = STOREY - SLAB
const STEPS_PER_FLIGHT = 13
const SHAFT_DEPTH = { lift: 5.2, stairs: 9.6 }
const LIT_WINDOWS = 0.42

const BLOCKS = [
  { x0: -36, x1: 36, z0: -14, z1: 14, floors: 3 },
  { x0: -36, x1: 36, z0: 40, z1: 60, floors: 2 },
]
// Ground floor gaps in the outside walls: doors, and where the glass gallery joins.
const FACADE_GAPS = [[0, -14], [-30, -14], [0, 14], [30, 14], [0, 40], [30, 40]]
const DOORS = [[0, -12.5], [-30, -12.5], [0, 2.5], [0, 47.5]]
const ROOM_WALLS = [
  { z0: -14, z1: -2.5, xs: [-20, -11, 11, 19, 28] },
  { z0: 2.5, z1: 14, xs: [-21, -14, 14, 21] },
  { z0: 40, z1: 47.5, xs: [-28, -20, -12, -5, 5, 12, 20] },
  { z0: 52.5, z1: 60, xs: [-28, -20, -12, 12, 20, 28] },
]

const near = (a, b, limit) => Math.abs(a - b) < limit
const isGallery = ({ x, z, alongX }, floor) =>
  floor === 0 && !alongX && near(x, 30, 3) && z > 14 && z < 40

/** Many copies of one shape in a single draw call. Items are in map metres. */
export const copies = (geometry, material, items) => {
  const mesh = new InstancedMesh(geometry, material, items.length)
  const helper = new Object3D()
  items.forEach(({ x, y = 0, z, turn = 0, scale = [1, 1, 1] }, i) => {
    helper.position.set(x, y, -z)
    helper.rotation.set(0, turn, 0)
    helper.scale.set(...scale)
    helper.updateMatrix()
    mesh.setMatrixAt(i, helper.matrix)
  })
  return mesh
}

const standing = (width, height, depth) =>
  new BoxGeometry(width, height, depth).translate(0, height / 2, 0)

const createMaterials = () => {
  const wallMap = hospitalWall()
  const ceilingMap = ceiling()
  const concrete = grain(3, {
    base: '#77736c', spots: ['rgba(30,28,25,0.16)', 'rgba(190,185,175,0.1)'],
    repeat: [0.06, 0.06], isColor: true,
  })
  const facade = (seed, isLit) => {
    const { map, light } = facadePanel(seed, isLit)
    return new MeshStandardMaterial({
      map, roughness: 0.82, emissive: '#ffffff', emissiveMap: light, emissiveIntensity: 1.5,
    })
  }
  return {
    floor: new MeshStandardMaterial({
      map: terrazzo(), roughness: 0.3, emissive: '#3a2c1c', emissiveIntensity: 0.2,
    }),
    wall: new MeshStandardMaterial({
      map: wallMap, roughness: 0.7, emissive: '#ffd9ae', emissiveMap: wallMap, emissiveIntensity: 0.2,
    }),
    ceiling: new MeshStandardMaterial({
      map: ceilingMap, roughness: 0.95, emissive: '#ffd9ae', emissiveMap: ceilingMap,
      emissiveIntensity: 0.16,
    }),
    concrete: new MeshStandardMaterial({ map: concrete, roughness: 0.85, transparent: true }),
    roof: new MeshStandardMaterial({ map: concrete, roughness: 0.85, transparent: true }),
    steel: new MeshStandardMaterial({ color: '#a9afb3', metalness: 0.92, roughness: 0.3 }),
    frame: new MeshStandardMaterial({ color: '#2b3135', metalness: 0.75, roughness: 0.42 }),
    door: new MeshStandardMaterial({ map: wood(), roughness: 0.5 }),
    sheet: new MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.9 }),
    blanket: new MeshStandardMaterial({ color: '#6d2f2a', roughness: 1 }),
    glass: new MeshStandardMaterial({
      color: '#9fc0cf', metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.13,
      depthWrite: false, side: DoubleSide,
    }),
    lamp: new MeshBasicMaterial(),
    pool: new MeshBasicMaterial({
      map: glow(), color: '#ffc98a', transparent: true, opacity: 0.1, depthWrite: false,
      blending: AdditiveBlending,
    }),
    litPanels: [facade(41, true), facade(42, true), facade(43, true)],
    darkPanel: facade(44, false),
  }
}

const corridorsOn = ({ places, links }, floor) => {
  const placeById = new Map(places.map((p) => [p.id, p]))
  return links
    .filter((l) => l.type === 'corridor')
    .map(({ a, b }) => [placeById.get(a), placeById.get(b)])
    .filter(([a]) => a.floor === floor)
}

const cellsOf = (corridors) => {
  const keys = corridors.flatMap(([a, b]) => {
    const found = []
    for (let x = Math.min(a.x, b.x) - CELL; x < Math.max(a.x, b.x) + CELL; x += CELL) {
      for (let z = Math.min(a.z, b.z) - CELL; z < Math.max(a.z, b.z) + CELL; z += CELL) {
        found.push(`${x},${z}`)
      }
    }
    return found
  })
  return new Set(keys)
}

// A wall stands wherever a corridor cell has no neighbour. `inX, inZ` point into the corridor.
const edgesOf = (cells) => [...cells].flatMap((key) => {
  const [x, z] = key.split(',').map(Number)
  const half = CELL / 2
  return [
    { x: x + half, z, alongX: true, inX: 0, inZ: 1, next: [x, z - CELL] },
    { x: x + half, z: z + CELL, alongX: true, inX: 0, inZ: -1, next: [x, z + CELL] },
    { x, z: z + half, alongX: false, inX: 1, inZ: 0, next: [x - CELL, z] },
    { x: x + CELL, z: z + half, alongX: false, inX: -1, inZ: 0, next: [x + CELL, z] },
  ].filter(({ next }) => !cells.has(next.join()))
})

const shaftsOf = ({ places, links }) => {
  const placeById = new Map(places.map((p) => [p.id, p]))
  return ['lift', 'stairs'].flatMap((type) => {
    const ends = links.filter((l) => l.type === type).flatMap(({ a, b }) => [a, b])
    const columns = Map.groupBy([...new Set(ends)].map((id) => placeById.get(id)), (p) => `${p.x},${p.z}`)
    return [...columns.values()].map((stops) => ({
      type, x: stops[0].x, z: stops[0].z, top: Math.max(...stops.map((p) => p.floor)),
    }))
  })
}

const isOpen = (edge, floor, shafts) =>
  (floor === 0 && edge.alongX &&
    DOORS.some(([x, z]) => near(edge.x, x, CELL) && near(edge.z, z, 0.1))) ||
  shafts.some((s) => floor <= s.top && edge.alongX && edge.inZ === -1 &&
    near(edge.x, s.x, CELL) && near(edge.z, s.z + CELL, 0.1))

const turnOf = (edge) => (edge.alongX ? 0 : Math.PI / 2)

const addCorridorShell = ({ cut, detail }, materials, cells, edges, floor) => {
  const centres = [...cells].map((key) => {
    const [x, z] = key.split(',').map(Number)
    return { x: x + CELL / 2, z: z + CELL / 2 }
  })
  const tile = new PlaneGeometry(CELL, CELL)
  const ground = copies(tile.clone().rotateX(-Math.PI / 2), materials.floor,
    centres.map((c) => ({ ...c, y: 0.015 })))
  detail.add(copies(tile.clone().rotateX(Math.PI / 2), materials.ceiling,
    centres.map((c) => ({ ...c, y: WALL_HEIGHT }))))

  const glass = edges.filter((e) => isGallery(e, floor))
  const solid = edges.filter((e) => !isGallery(e, floor))
  const place = (edge) => ({ x: edge.x, z: edge.z, turn: turnOf(edge) })
  cut.add(
    copies(standing(CELL + 0.14, WALL_HEIGHT, 0.14), materials.wall, solid.map(place)),
    copies(standing(CELL, WALL_HEIGHT, 0.03), materials.glass, glass.map(place)),
    copies(standing(0.09, WALL_HEIGHT, 0.14), materials.frame,
      glass.map((e) => ({ x: e.x, z: e.z - CELL / 2 }))),
    copies(standing(CELL, 0.1, 0.12), materials.frame,
      glass.flatMap((e) => [0, 1.05, WALL_HEIGHT - 0.1].map((y) => ({ ...place(e), y })))),
  )
  return { ground, solid }
}

const addFurniture = ({ detail }, materials, walls, seed) => {
  const random = createRandom(seed)
  const choice = walls.map((edge) => ({ edge, roll: random() }))
  const place = ({ edge }, inward, y = 0) => ({
    x: edge.x + edge.inX * inward, y, z: edge.z + edge.inZ * inward, turn: turnOf(edge),
  })
  const doors = choice.filter(({ roll }) => roll < 0.24)
  const benches = choice.filter(({ roll }) => roll > 0.76)
  const railed = choice.filter(({ roll }) => roll >= 0.24)
  detail.add(
    copies(standing(1.15, 2.25, 0.1), materials.door, doors.map((d) => place(d, 0.07))),
    copies(standing(1.4, 2.4, 0.05), materials.frame, doors.map((d) => place(d, 0.06))),
    copies(standing(2, 0.06, 0.46), materials.steel, benches.map((b) => place(b, 0.42, 0.44))),
    copies(standing(2, 0.4, 0.05), materials.steel, benches.map((b) => place(b, 0.17, 0.56))),
    copies(standing(0.06, 0.44, 0.4), materials.frame, benches.map((b) => place(b, 0.42))),
    copies(new CylinderGeometry(0.025, 0.025, CELL, 8).rotateZ(Math.PI / 2), materials.steel,
      railed.map((r) => place(r, 0.13, 0.95))),
  )
}

const addLamps = ({ detail }, materials, corridors) => {
  const spots = new Map(corridors.flatMap(([a, b]) => {
    const steps = Math.round(Math.hypot(a.x - b.x, a.z - b.z) / 5)
    return Array.from({ length: steps + 1 }, (_, i) => {
      const part = steps ? i / steps : 0
      const [x, z] = [a.x + (b.x - a.x) * part, a.z + (b.z - a.z) * part]
      return [`${x},${z}`, { x, z, turn: a.z === b.z ? 0 : Math.PI / 2 }]
    })
  })).values()
  const lamps = [...spots]
  detail.add(copies(new BoxGeometry(1.5, 0.05, 0.42), materials.lamp,
    lamps.map((l) => ({ ...l, y: WALL_HEIGHT - 0.03 }))))
  return copies(new PlaneGeometry(5.5, 4.6).rotateX(-Math.PI / 2), materials.pool,
    lamps.map((l) => ({ ...l, y: 0.03 })))
}

const addSigns = ({ detail }, places, corridors) => {
  const size = new PlaneGeometry(3, 0.84)
  places.filter((p) => p.kind !== 'junction').forEach((place) => {
    const corridor = corridors.find((ends) => ends.includes(place))
    if (!corridor) return
    const map = signBoard(place.hi, place.name, place.kind === 'emergency' ? '#8f1414' : undefined)
    const material = new MeshStandardMaterial({
      map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3, color: '#8f8f8f', roughness: 1,
    })
    const alongX = corridor[0].z === corridor[1].z
    ;[0, Math.PI].forEach((side) => {
      const sign = new Mesh(size, material)
      sign.position.set(place.x, 2.82, -place.z)
      sign.rotation.y = side + (alongX ? Math.PI / 2 : 0)
      sign.translateZ(0.03)
      detail.add(sign)
    })
  })
}

const addShaft = ({ cut, detail }, materials, shaft, floor) => {
  const depth = SHAFT_DEPTH[shaft.type] - CELL
  const back = shaft.z + CELL + depth
  const wall = standing(CELL, WALL_HEIGHT, 0.14)
  const sideWalls = [-1, 1].map((side) => ({
    x: shaft.x + side * CELL, z: shaft.z + CELL + depth / 2, turn: Math.PI / 2,
    scale: [depth / CELL, (STOREY - 0.01) / WALL_HEIGHT, 1],
  }))
  cut.add(copies(wall, materials.wall, [
    ...sideWalls,
    { x: shaft.x, z: back, scale: [2, (STOREY - 0.01) / WALL_HEIGHT, 1] },
  ]))
  if (shaft.type === 'lift') {
    detail.add(
      copies(standing(1.35, WALL_HEIGHT, 0.16), materials.steel,
        [-1, 1].map((side) => ({ x: shaft.x + side * 1.82, z: shaft.z + CELL }))),
      copies(standing(5, 0.9, 0.16), materials.steel,
        [{ x: shaft.x, y: WALL_HEIGHT - 0.9, z: shaft.z + CELL }]),
    )
    return
  }
  if (floor === shaft.top) return
  const rise = STOREY / 2 / STEPS_PER_FLIGHT
  const run = (STAIRS.far - STAIRS.near) / STEPS_PER_FLIGHT
  const flights = Array.from({ length: STEPS_PER_FLIGHT }, (_, i) => [
    { x: shaft.x - STAIRS.side, y: i * rise, z: shaft.z + STAIRS.near + (i + 0.5) * run },
    {
      x: shaft.x + STAIRS.side, y: STOREY / 2 + i * rise,
      z: shaft.z + STAIRS.far - (i + 0.5) * run,
    },
  ]).flat()
  detail.add(
    copies(standing(2.1, rise, run + 0.04), materials.concrete, flights),
    copies(standing(4.7, 0.16, 1.5), materials.concrete,
      [{ x: shaft.x, y: STOREY / 2 - 0.16, z: shaft.z + STAIRS.far + 0.75 }]),
  )
}

const addOutsideWalls = ({ cut }, materials, floor) => {
  const random = createRandom(97 + floor * 13)
  const panels = BLOCKS.filter((b) => floor < b.floors).flatMap(({ x0, x1, z0, z1 }) => {
    const along = (from, to) =>
      Array.from({ length: (to - from) / PANEL_WIDTH }, (_, i) => from + (i + 0.5) * PANEL_WIDTH)
    return [
      ...along(x0, x1).flatMap((x) => [{ x, z: z0, turn: 0 }, { x, z: z1, turn: Math.PI }]),
      ...along(z0, z1).flatMap((z) => [
        { x: x0, z, turn: -Math.PI / 2 }, { x: x1, z, turn: Math.PI / 2 },
      ]),
    ]
  }).filter(({ x, z }) =>
    floor > 0 || !FACADE_GAPS.some(([gapX, gapZ]) => gapZ === z && near(x, gapX, 3)))

  const styles = [...materials.litPanels, materials.darkPanel]
  const styled = panels.map((panel) => ({
    panel,
    style: random() < LIT_WINDOWS ? Math.floor(random() * materials.litPanels.length) : styles.length - 1,
  }))
  const shape = standing(PANEL_WIDTH, PANEL_HEIGHT, 0.28)
  styles.forEach((material, style) =>
    cut.add(copies(shape, material, styled.filter((s) => s.style === style).map((s) => s.panel))))
}

// Closes the space between a doorway in the outside wall and the corridor behind it.
const addDoorways = ({ cut }, materials) => {
  const depthBehind = { '-14': 1.5, 14: 11.5, 40: 7.5 }
  const doorways = FACADE_GAPS.filter(([x]) => x !== 30)
  const sides = doorways.flatMap(([x, z]) => [-1, 1].map((side) => ({
    x: x + side * 2.5, z: z + (z === 14 ? -1 : 1) * depthBehind[z] / 2, scale: [0.16, 1, depthBehind[z]],
  })))
  const beside = doorways.filter(([x]) => x === 0).flatMap(([x, z]) =>
    [-1, 1].map((side) => ({ x: x + side * 3.25, z, scale: [1.5, 1, 0.28] })))
  const above = doorways.map(([x, z]) => ({ x, y: WALL_HEIGHT, z, scale: [5, 0.8 / PANEL_HEIGHT, 0.3] }))
  cut.add(copies(standing(1, PANEL_HEIGHT, 1), materials.roof, [...sides, ...beside, ...above]))
}

const addRooms = ({ cut, beds }, materials, floor) => {
  const rooms = ROOM_WALLS.filter((r) => floor < (r.z0 < 14 ? 3 : 2)).flatMap(({ z0, z1, xs }) =>
    xs.map((x) => ({ x, z: (z0 + z1) / 2, depth: z1 - z0 })))
  cut.add(copies(standing(0.12, WALL_HEIGHT, 1), materials.sheet,
    rooms.map(({ x, z, depth }) => ({ x, z, scale: [1, 1, depth] }))))
  const spots = rooms.flatMap(({ x, z }) => [{ x: x + 1.8, z }, { x: x + 4.4, z }])
  beds.add(
    copies(standing(0.95, 0.55, 2.05), materials.sheet, spots),
    copies(standing(1, 0.12, 1.25), materials.blanket,
      spots.map((s) => ({ ...s, y: 0.52, z: s.z - 0.35 }))),
  )
}

const rectangle = ({ x0, x1, z0, z1 }) =>
  [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new Vector2(x, z))

const slabFor = (block, shafts, material) => {
  const shape = new Shape(rectangle(block))
  shape.holes = shafts.map((s) => new Path(rectangle({
    x0: s.x - 2.4, x1: s.x + 2.4, z0: s.z + 2.6, z1: s.z + SHAFT_DEPTH[s.type] - 0.1,
  })))
  const geometry = new ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false })
  return new Mesh(geometry.rotateX(-Math.PI / 2).translate(0, -SLAB, 0), material)
}

const addSlabs = ({ base, lids }, materials, floor, shafts) => {
  BLOCKS.forEach((block) => {
    const inBlock = shafts.filter((s) => s.z > block.z0 && s.z < block.z1 && floor > 0)
    if (floor < block.floors) base.add(slabFor(block, inBlock, materials.concrete))
    if (floor !== block.floors - 1) return
    const roof = slabFor(block, [], materials.roof)
    roof.position.y = STOREY
    const [width, depth] = [block.x1 - block.x0, block.z1 - block.z0]
    const [x, z] = [(block.x0 + block.x1) / 2, (block.z0 + block.z1) / 2]
    lids.add(roof, copies(standing(1, 0.8, 1), materials.roof, [
      { x, y: STOREY, z: block.z0, scale: [width, 1, 0.3] },
      { x, y: STOREY, z: block.z1, scale: [width, 1, 0.3] },
      { x: block.x0, y: STOREY, z, scale: [0.3, 1, depth] },
      { x: block.x1, y: STOREY, z, scale: [0.3, 1, depth] },
    ]))
  })
  if (floor === 0) {
    lids.add(
      copies(standing(5.6, 0.25, 26), materials.roof, [{ x: 30, y: WALL_HEIGHT + 0.06, z: 27 }]),
      copies(standing(9, 0.3, 5), materials.roof,
        [{ x: 0, y: 3.5, z: -16.4 }, { x: -30, y: 3.5, z: -16.4 }]),
    )
  }
}

/**
 * Returns one group per floor. `cut` holds walls that can be lowered to look inside, `detail` is
 * only worth drawing up close, `lids` are the roofs.
 */
export const createBuilding = (map) => {
  const materials = createMaterials()
  materials.lamp.color.setRGB(3.4, 2.7, 1.9)
  const shafts = shaftsOf(map)
  const floors = [0, 1, 2].map((floor) => {
    const parts = Object.fromEntries(
      ['base', 'cut', 'detail', 'beds', 'lids'].map((name) => [name, new Group()]))
    const corridors = corridorsOn(map, floor)
    const cells = cellsOf(corridors)
    const edges = edgesOf(cells).filter((edge) => !isOpen(edge, floor, shafts))
    const { ground, solid } = addCorridorShell(parts, materials, cells, edges, floor)
    parts.base.add(ground, addLamps(parts, materials, corridors))
    addFurniture(parts, materials, solid, 5 + floor * 31)
    addSigns(parts, map.places.filter((p) => p.floor === floor), corridors)
    shafts.filter((s) => floor <= s.top).forEach((s) => addShaft(parts, materials, s, floor))
    addOutsideWalls(parts, materials, floor)
    if (floor === 0) addDoorways(parts, materials)
    addRooms(parts, materials, floor)
    addSlabs(parts, materials, floor, shafts)
    const group = new Group()
    group.add(...Object.values(parts))
    return { group, ...parts }
  })
  return { floors, materials }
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
