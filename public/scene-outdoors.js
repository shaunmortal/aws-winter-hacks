// A foggy December night around the hospital.
import {
  AdditiveBlending, BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion,
  ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector3,
} from './vendor/three.js'
import { copies } from './scene-building.js'
import { createRandom, facadePanel, glow, grain, mist, signBoard } from './scene-textures.js'

const LAMP_HEIGHT = 5
const LAMPS = [[-5, 18], [5, 25], [-5, 32], [5, 38], [5, -20], [-5, -27], [-24, -21], [-40, -27]]
// Real lights cost a lot on a phone, so only these lamps light up the ground around them.
const REAL_LIGHTS = [[5, 25], [-5, 32], [5, -20], [-24, -21]]
const FIRES = [[-44.5, -31.5], [6, -33]]
const TREES = [[-18, 22], [16, 31], [-20, 35], [-16, -24], [22, -24], [34, -30], [-62, -18], [46, 8]]
const MIST_AREAS = [
  { x: [-24, 24], z: [15, 39], count: 16 },
  { x: [-62, 45], z: [-52, -17], count: 22 },
  { x: [-75, 75], z: [62, 80], count: 8 },
]
const SODIUM = '#ffb066'
const EMBER = '#ff6a1f'

const createGround = () => {
  const ground = new Mesh(new PlaneGeometry(420, 420).rotateX(-Math.PI / 2), new MeshStandardMaterial({
    map: grain(17, {
      base: '#181c1f', spots: ['rgba(0,0,0,0.07)', 'rgba(90,96,100,0.03)'], repeat: [9, 9], isColor: true,
    }),
    // Dark spots are puddles: smooth, so they catch the lamp light.
    roughnessMap: grain(19, {
      base: '#8a8a8a', spots: ['rgba(0,0,0,0.5)', 'rgba(255,255,255,0.12)'],
      repeat: [7, 7], isColor: false,
    }),
    roughness: 0.95,
    metalness: 0.15,
  }))
  ground.position.set(0, -0.32, 0)
  return ground
}

const createPaths = () => {
  const paving = new MeshStandardMaterial({
    map: grain(29, {
      base: '#54524d', spots: ['rgba(0,0,0,0.16)', 'rgba(160,155,145,0.1)'], repeat: [1, 5], isColor: true,
    }),
    roughness: 0.5,
  })
  return copies(new BoxGeometry(1, 0.1, 1), paving, [
    { x: 0, y: -0.06, z: 27, scale: [5, 1, 26] },
    { x: 0, y: -0.06, z: -23, scale: [6, 1, 18] },
    { x: -24, y: -0.07, z: -30, scale: [56, 1, 4] },
    { x: -30, y: -0.065, z: -22, scale: [5, 1, 14] },
  ])
}

const createLightCone = () => new Mesh(
  new CylinderGeometry(0.15, 3.1, LAMP_HEIGHT, 28, 1, true).translate(0, LAMP_HEIGHT / 2, 0),
  new ShaderMaterial({
    uniforms: { color: { value: new Color(SODIUM) } },
    vertexShader: `
      varying float vHeight;
      varying float vFacing;
      void main() {
        vHeight = uv.y;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 color;
      varying float vHeight;
      varying float vFacing;
      void main() {
        // Clamped: edge smoothing can go below 0, and pow() of that blacks out the whole view.
        float beam = pow(clamp(vHeight, 0.0, 1.0), 1.8) * pow(clamp(vFacing, 0.0, 1.0), 1.6);
        gl_FragColor = vec4(color, beam * 0.3);
      }`,
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
  }),
)

const glowSprite = (map, color, size, opacity) => {
  const sprite = new Sprite(new SpriteMaterial({
    map, color, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending,
  }))
  sprite.scale.setScalar(size)
  return sprite
}

const createLamps = (glowMap) => {
  const group = new Group()
  const metal = new MeshStandardMaterial({ color: '#1c2123', metalness: 0.7, roughness: 0.5 })
  const bulb = new MeshBasicMaterial()
  bulb.color.setRGB(5, 3.1, 1.4)
  const spots = LAMPS.map(([x, z]) => ({ x, z }))
  group.add(
    copies(new CylinderGeometry(0.06, 0.1, LAMP_HEIGHT, 10).translate(0, LAMP_HEIGHT / 2, 0), metal, spots),
    copies(new CylinderGeometry(0.1, 0.42, 0.28, 16), metal, spots.map((s) => ({ ...s, y: LAMP_HEIGHT + 0.1 }))),
    copies(new SphereGeometry(0.17, 12, 8), bulb, spots.map((s) => ({ ...s, y: LAMP_HEIGHT - 0.06 }))),
  )
  const cone = createLightCone()
  LAMPS.forEach(([x, z]) => {
    const beam = cone.clone()
    beam.position.set(x, 0, -z)
    const halo = glowSprite(glowMap, SODIUM, 4.6, 0.5)
    halo.position.set(x, LAMP_HEIGHT, -z)
    group.add(beam, halo)
  })
  REAL_LIGHTS.forEach(([x, z]) => {
    const light = new PointLight(SODIUM, 90, 34, 2)
    light.position.set(x, LAMP_HEIGHT - 0.4, -z)
    group.add(light)
  })
  return group
}

// Bare winter trees: every branch splits into thinner ones.
const growBranches = (random, start, direction, length, radius, depth) => {
  const end = start.clone().addScaledVector(direction, length)
  const branch = { start, end, radius }
  if (depth === 0) return [branch]
  const children = Array.from({ length: depth > 3 ? 3 : 2 }, () => {
    const bend = new Vector3(random() - 0.5, random() * 0.35, random() - 0.5).multiplyScalar(1.5)
    const heading = direction.clone().add(bend).normalize()
    return growBranches(random, end, heading, length * (0.66 + random() * 0.16), radius * 0.62, depth - 1)
  })
  return [branch, ...children.flat()]
}

const createTrees = () => {
  const random = createRandom(61)
  const up = new Vector3(0, 1, 0)
  const branches = TREES.flatMap(([x, z]) =>
    growBranches(random, new Vector3(x, -0.3, -z), up, 1.9 + random() * 0.8, 0.17, 5))
  const mesh = new InstancedMesh(
    new CylinderGeometry(0.62, 1, 1, 6),
    new MeshStandardMaterial({ color: '#2a2420', roughness: 1 }),
    branches.length,
  )
  branches.forEach(({ start, end, radius }, i) => {
    const along = end.clone().sub(start)
    const length = along.length()
    mesh.setMatrixAt(i, new Matrix4().compose(
      start.clone().add(end).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(up, along.normalize()),
      new Vector3(radius, length, radius),
    ))
  })
  return mesh
}

const board = (hindi, english, width, position, background) => {
  const map = signBoard(hindi, english, background)
  const mesh = new Mesh(
    new PlaneGeometry(width, width * 0.28),
    new MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.5, color: '#999999' }),
  )
  mesh.position.set(...position)
  return mesh
}

const createGate = () => {
  const group = new Group()
  const stone = new MeshStandardMaterial({
    map: grain(37, { base: '#6d675e', spots: ['rgba(20,18,15,0.2)'], isColor: true }), roughness: 0.9,
  })
  const block = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  group.add(copies(block, stone, [
    { x: -4, y: -0.3, z: -36, scale: [0.9, 5, 0.9] },
    { x: 4, y: -0.3, z: -36, scale: [0.9, 5, 0.9] },
    { x: 0, y: 4.5, z: -36, scale: [10, 0.4, 1.2] },
    ...Array.from({ length: 26 }, (_, i) => 6 + i * 3).flatMap((x) => [-x, x]).map((x) =>
      ({ x, y: -0.3, z: -36, scale: [3, 2.1, 0.3] })),
  ]), board('मुख्य द्वार', 'MAIN GATE', 6, [0, 5.75, 36.2]))
  return group
}

const createNightShelter = () => {
  const group = new Group()
  const { map, light } = facadePanel(53, true)
  const wall = new MeshStandardMaterial({
    map, roughness: 0.9, emissive: '#ffffff', emissiveMap: light, emissiveIntensity: 1.7,
  })
  const tin = new MeshStandardMaterial({ color: '#4a5358', metalness: 0.6, roughness: 0.55 })
  group.add(copies(new BoxGeometry(4, 3.2, 0.2).translate(0, 1.6, 0), wall, [
    { x: -54, y: -0.2, z: -24 }, { x: -50, y: -0.2, z: -24 }, { x: -46, y: -0.2, z: -24 },
    { x: -56, y: -0.2, z: -22, turn: Math.PI / 2 }, { x: -44, y: -0.2, z: -22, turn: Math.PI / 2 },
  ]))
  const roof = new Mesh(new BoxGeometry(13.4, 0.12, 6.6), tin)
  roof.position.set(-50, 3.3, 22.4)
  roof.rotation.x = 0.13
  group.add(roof, board('रैन बसेरा', 'NIGHT SHELTER', 4.6, [-50, 4.3, 25.3], '#7a3a0c'))
  return group
}

const createFires = (glowMap) => {
  const group = new Group()
  const ember = new MeshBasicMaterial()
  ember.color.setRGB(5, 1.5, 0.3)
  const iron = new MeshStandardMaterial({ color: '#15120f', metalness: 0.5, roughness: 0.8 })
  const spots = FIRES.map(([x, z]) => ({ x, z }))
  group.add(
    copies(new CylinderGeometry(0.5, 0.34, 0.55, 14, 1, true), iron, spots),
    copies(new SphereGeometry(0.42, 12, 6).scale(1, 0.35, 1), ember, spots.map((s) => ({ ...s, y: 0.2 }))),
  )
  const flames = FIRES.map(([x, z]) => {
    const halo = glowSprite(glowMap, EMBER, 4, 0.7)
    halo.position.set(x, 0.7, -z)
    const light = new PointLight(EMBER, 40, 16, 2)
    light.position.set(x, 1, -z)
    group.add(halo, light)
    return { halo, light }
  })
  const flicker = (time) => flames.forEach(({ halo, light }, i) => {
    const strength = 0.82 + 0.12 * Math.sin(time * 9 + i * 4) + 0.08 * Math.sin(time * 23 + i)
    light.intensity = 40 * strength
    halo.material.opacity = 0.7 * strength
  })
  return { group, flicker }
}

const createMist = () => {
  const random = createRandom(71)
  const map = mist()
  const between = ([low, high]) => low + random() * (high - low)
  const clouds = MIST_AREAS.flatMap(({ x, z, count }) => Array.from({ length: count }, () => {
    const sprite = new Sprite(new SpriteMaterial({
      map, color: '#9fb4c4', transparent: true, opacity: 0.13 + random() * 0.14, depthWrite: false,
      rotation: random() * Math.PI,
    }))
    const home = new Vector3(between(x), 1 + random() * 3, -between(z))
    const size = 15 + random() * 17
    sprite.scale.set(size, size * 0.6, 1)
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

export const createOutdoors = () => {
  const glowMap = glow()
  const fires = createFires(glowMap)
  const clouds = createMist()
  const roofSign = board('अस्पताल', 'HOSPITAL', 13, [0, 16.4, 14.3], '#7d1010')
  const group = new Group()
  group.add(
    createGround(), createPaths(), createLamps(glowMap), createTrees(), createGate(),
    createNightShelter(), fires.group, clouds.group, roofSign,
  )
  return {
    group,
    roofSign,
    animate: (time) => {
      fires.flicker(time)
      clouds.drift(time)
    },
  }
}
