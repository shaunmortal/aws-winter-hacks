// The hospital grounds on a cold, bright winter morning.
import {
  BoxGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SphereGeometry, Sprite, SpriteMaterial,
  Vector3,
} from './vendor/three.js'
import { copies, standing, tiled } from './scene-shapes.js'
import {
  createRandom, facade, grain, lawn, leaves, mist, paving, signBoard,
} from './scene-textures.js'
import { walkPoints } from './walk-path.js'

const GROUND_SIZE = 640
const PATH_WIDTH = 5
const FRONT_DOORS = ['door-main', 'door-b-south', 'door-c-south']
const BLOCK_SIGN = { beside: 6, before: 8, height: 2.2 } // metres from the door
const GATE_Z = -34
const TREES = [
  [-12, 17], [-24, 27], [-38, 18], [-49, 27], [13, 26], [23, 17], [47, 22],
  [-14, 72], [-27, 61], [-40, 71], [-50, 60], [12, 62], [24, 73], [48, 68],
  [-16, -19], [17, -18], [33, -22], [48, -17], [-63, -8], [-65, 18], [-64, 44], [-66, 70], [-63, 94],
  [65, -6], [64, 24], [66, 47], [63, 73], [66, 97], [-45, 108], [-18, 110], [12, 108], [40, 111],
]
export const FIRES = [[-43, -26.5], [3.7, -27]]
export const LAMPS = [[-4, 17], [4, 28], [-4, 62], [4, 73], [5, -17], [-5, -26], [-24, -24], [-40, -27]]
const MIST_AREAS = [
  { x: [-26, 24], z: [13, 32], count: 14 },
  { x: [-26, 24], z: [58, 77], count: 14 },
  { x: [-55, 40], z: [-50, -15], count: 16 },
]

const plain = (color, more = {}) => new MeshStandardMaterial({ color, roughness: 0.9, ...more })

const createGround = () => {
  const group = new Group()
  const grass = new Mesh(new PlaneGeometry(GROUND_SIZE, GROUND_SIZE).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ map: lawn([53, 53]), roughness: 1 }))
  grass.position.y = -0.14
  const road = new Mesh(tiled(GROUND_SIZE, 9, 8), new MeshStandardMaterial({
    map: grain(17, {
      base: '#878d90', spots: ['rgba(30,34,38,0.05)', 'rgba(220,225,228,0.05)'], repeat: [1, 1],
    }),
    roughness: 0.95,
  }))
  road.position.set(0, -0.1, -(GATE_Z - 6))
  group.add(grass, road)
  return group
}

// Paving is laid along the outdoor links of the map, so it is always where the route goes.
const createPaths = (map) => {
  const group = new Group()
  const material = new MeshStandardMaterial({ map: paving([1, 1]), roughness: 0.9 })
  const lines = map.links.filter((l) => l.type === 'outdoor').map(({ a, b }) => walkPoints(map, [a, b]))
  const pieces = [...lines, [{ x: 0, z: -30 }, { x: 0, z: GATE_Z - 2 }]]
    .flatMap((points) => points.slice(1).map((to, i) => [points[i], to]))
  pieces.forEach(([from, to], i) => {
    const length = Math.hypot(to.x - from.x, to.z - from.z) + PATH_WIDTH * 0.9
    const strip = new Mesh(tiled(PATH_WIDTH, length, 2), material)
    strip.position.set((from.x + to.x) / 2, -0.06 + i * 0.004, -(from.z + to.z) / 2)
    strip.rotation.y = Math.atan2(to.x - from.x, -(to.z - from.z))
    group.add(strip)
  })
  return group
}

// Every branch splits into thinner ones. The last ones carry leaves.
const growBranches = (random, start, direction, length, radius, depth) => {
  const end = start.clone().addScaledVector(direction, length)
  const branch = { start, end, radius, hasLeaves: depth < 2 }
  if (depth === 0) return [branch]
  const children = Array.from({ length: depth > 2 ? 3 : 2 }, () => {
    const bend = new Vector3(random() - 0.5, random() * 0.3, random() - 0.5).multiplyScalar(1.7)
    const heading = direction.clone().add(bend).normalize()
    return growBranches(random, end, heading, length * (0.62 + random() * 0.14), radius * 0.62, depth - 1)
  })
  return [branch, ...children.flat()]
}

const createTrees = () => {
  const random = createRandom(61)
  const up = new Vector3(0, 1, 0)
  const branches = TREES.flatMap(([x, z]) =>
    growBranches(random, new Vector3(x, -0.3, -z), up, 1.7 + random() * 0.5, 0.16, 4))
  const wood = new InstancedMesh(new CylinderGeometry(0.62, 1, 1, 6), plain('#6a5441'), branches.length)
  branches.forEach(({ start, end, radius }, i) => {
    const along = end.clone().sub(start)
    const length = along.length()
    wood.setMatrixAt(i, new Matrix4().compose(
      start.clone().add(end).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(up, along.normalize()),
      new Vector3(radius, length, radius),
    ))
  })
  const twigs = branches.filter((b) => b.hasLeaves)
  const crown = new InstancedMesh(new PlaneGeometry(1.7, 1.7), new MeshStandardMaterial({
    map: leaves(), alphaTest: 0.4, side: DoubleSide, roughness: 1,
  }), twigs.length * 2)
  const helper = new Object3D()
  twigs.forEach(({ end }, i) => [0, 1].forEach((n) => {
    helper.position.copy(end).addScaledVector(up, (random() - 0.4) * 0.5)
    helper.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI)
    helper.scale.setScalar(0.8 + random() * 0.5)
    helper.updateMatrix()
    crown.setMatrixAt(i * 2 + n, helper.matrix)
  }))
  const group = new Group()
  group.add(wood, crown)
  return group
}

const board = (hindi, english, width, position) => {
  const map = signBoard(hindi, english)
  const mesh = new Mesh(new PlaneGeometry(width, width * 0.28), new MeshStandardMaterial({
    map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25, roughness: 0.8,
  }))
  mesh.position.set(...position)
  return mesh
}

const createGate = () => {
  const group = new Group()
  const block = standing(1, 1, 1)
  const wallSpots = Array.from({ length: 14 }, (_, i) => 8 + i * 6).flatMap((x) => [-x, x])
  group.add(
    copies(block, plain('#e6dcc8'), [
      ...[-4.4, 4.4].map((x) => ({ x, y: -0.2, z: GATE_Z, scale: [1, 5, 1] })),
      { x: 0, y: 4.7, z: GATE_Z, scale: [11, 0.5, 1.3] },
      ...wallSpots.map((x) => ({ x, y: -0.2, z: GATE_Z, scale: [6, 1.5, 0.3] })),
    ]),
    copies(block, plain('#9aa5a3'), wallSpots.map((x) => ({ x, y: 1.3, z: GATE_Z, scale: [6, 0.14, 0.42] }))),
    board('मुख्य द्वार', 'MAIN GATE', 6.4, [0, 6.1, -GATE_Z + 0.2]),
  )
  return group
}

// A sign on two posts on the lawn in front of each building.
const createBlockSigns = (map) => {
  const group = new Group()
  const spots = map.places.filter(({ id }) => FRONT_DOORS.includes(id))
    .map(({ block, z }) => ({ block, x: -BLOCK_SIGN.beside, z: z - BLOCK_SIGN.before }))
  group.add(
    copies(standing(0.12, BLOCK_SIGN.height, 0.12), plain('#2b3138'), spots.flatMap(({ x, z }) =>
      [-1.2, 1.2].map((side) => ({ x: x + side, y: 0, z: z + 0.1 })))),
    ...spots.map(({ block, x, z }) => board(`ब्लॉक ${block}`, `BLOCK ${block}`, 3.6, [x, BLOCK_SIGN.height, -z])),
  )
  return group
}

const createNightShelter = () => {
  const group = new Group()
  const wall = new MeshStandardMaterial({ map: facade(), roughness: 0.85 })
  const along = Array.from({ length: 5 }, (_, i) => -55 + i * 2.5)
  group.add(copies(standing(2.5, 3.2, 0.2), wall, [
    ...along.map((x) => ({ x, y: -0.1, z: -26 })),
    ...along.map((x) => ({ x, y: -0.1, z: -18.5, turn: Math.PI })),
    ...[-24.75, -22.25, -19.75].flatMap((z) => [
      { x: -56.25, y: -0.1, z, turn: -Math.PI / 2 }, { x: -43.75, y: -0.1, z, turn: Math.PI / 2 },
    ]),
  ]))
  const roof = new Mesh(new BoxGeometry(14, 0.16, 9.4), plain('#8b9297', { roughness: 0.8 }))
  roof.position.set(-50, 3.5, 22.2)
  roof.rotation.x = 0.1
  group.add(roof, board('रैन बसेरा', 'NIGHT SHELTER', 4.4, [-50, 2.5, 26.2]))
  return group
}

const createAmbulance = () => {
  const group = new Group()
  const spot = { x: -39, z: -22.5 }
  group.add(
    copies(standing(2, 1.75, 3.6), plain('#fbfbf9', { roughness: 0.4 }), [{ ...spot, y: 0.4, z: spot.z + 0.8 }]),
    copies(standing(1.95, 1.15, 1.6), plain('#fbfbf9', { roughness: 0.4 }), [{ ...spot, y: 0.4, z: spot.z - 1.7 }]),
    copies(standing(1.8, 0.55, 0.9), plain('#31444d', { roughness: 0.2 }), [{ ...spot, y: 1.3, z: spot.z - 1.25 }]),
    copies(standing(2.04, 0.28, 5.2), plain('#c62f26'), [{ ...spot, y: 0.95, z: spot.z }]),
    copies(standing(1.1, 0.16, 0.35), plain('#2c6fd1'), [{ ...spot, y: 2.15, z: spot.z - 0.7 }]),
    copies(new CylinderGeometry(0.38, 0.38, 0.26, 18).rotateZ(Math.PI / 2), plain('#22282b'),
      [-0.95, 0.95].flatMap((x) => [-1.7, 1.6].map((z) => ({ x: spot.x + x, y: 0.33, z: spot.z + z })))),
  )
  return group
}

const createLampPosts = () => {
  const group = new Group()
  const spots = LAMPS.map(([x, z]) => ({ x, z }))
  group.add(
    copies(new CylinderGeometry(0.05, 0.09, 4.6, 10).translate(0, 2.3, 0), plain('#4b5a60'), spots),
    copies(new SphereGeometry(0.24, 14, 10), plain('#fdfbf4', { roughness: 0.3 }), spots.map((s) => ({ ...s, y: 4.7 }))),
  )
  return group
}

const createFires = () => {
  const group = new Group()
  const spots = FIRES.map(([x, z]) => ({ x, z }))
  const ember = new MeshBasicMaterial({ color: '#ff7a24' })
  group.add(
    copies(new CylinderGeometry(0.6, 0.42, 0.6, 16, 1, true), plain('#3b3531', { side: DoubleSide }),
      spots.map((s) => ({ ...s, y: 0.25 }))),
    copies(new SphereGeometry(0.52, 14, 8).scale(1, 0.4, 1), ember, spots.map((s) => ({ ...s, y: 0.45 }))),
  )
  return group
}

const createMist = () => {
  const random = createRandom(71)
  const map = mist()
  const between = ([low, high]) => low + random() * (high - low)
  const clouds = MIST_AREAS.flatMap(({ x, z, count }) => Array.from({ length: count }, () => {
    const sprite = new Sprite(new SpriteMaterial({
      alphaMap: map, color: '#f1f6fa', transparent: true, opacity: 0.5 + random() * 0.3, depthWrite: false,
      rotation: random() * Math.PI,
    }))
    const home = new Vector3(between(x), 0.8 + random() * 2.2, -between(z))
    const size = 12 + random() * 12
    sprite.scale.set(size, size * 0.5, 1)
    sprite.position.copy(home)
    return { sprite, home, phase: random() * Math.PI * 2 }
  }))
  const group = new Group()
  group.add(...clouds.map(({ sprite }) => sprite))
  const drift = (time) => clouds.forEach(({ sprite, home, phase }) => {
    sprite.position.x = home.x + Math.sin(time * 0.09 + phase) * 5
    sprite.position.z = home.z + Math.cos(time * 0.07 + phase) * 3
  })
  return { group, drift }
}

/** `fog` is only worth showing at eye level. From above it would hide the map. */
export const createOutdoors = (map) => {
  const solid = new Group()
  solid.add(
    createTrees(), createGate(), createBlockSigns(map), createNightShelter(), createAmbulance(), createLampPosts(), createFires(),
  )
  solid.traverse((node) => {
    node.castShadow = true
    node.receiveShadow = true
  })
  const flat = new Group()
  flat.add(createGround(), createPaths(map))
  flat.traverse((node) => { node.receiveShadow = true })
  const fog = createMist()
  const group = new Group()
  group.add(flat, solid, fog.group)
  return { group, fog }
}
