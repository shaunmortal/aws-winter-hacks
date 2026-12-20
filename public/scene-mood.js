// The light of a foggy winter dawn: blue and cold outside, with lamps, lit windows, a fire and the
// breath of the person who walks. `amount` goes from 0, a bright day, to 1.
import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Points,
  ShaderMaterial, Sprite, SpriteMaterial, Vector3,
} from './vendor/three.js'
import { createRandom, glow, mist } from './scene-textures.js'

const DAY = { sky: '#dfe5e6', sun: '#fff1de', sunPower: 2.1, air: '#eef3f6', airPower: 1.55, shine: 0.45 }
const DAWN = { sky: '#56708c', sun: '#9fb9dc', sunPower: 0.5, air: '#8fb0d6', airPower: 0.75, shine: 0.14 }
const LAMP = '#ffc46b'
const FIRE = '#ff7a2a'
const BOX = new Vector3(26, 9, 26) // drops of fog are only drawn around the camera
const DROPS = 700
const EMBERS = 26
const BREATH_SECONDS = 4.2
const DOOR_GLOW = { near: 3, far: 14 } // metres, it is gone before somebody walks through it

const light = (color, size, x, y, z, map) => {
  const sprite = new Sprite(new SpriteMaterial({
    map, color, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false,
  }))
  sprite.scale.set(size, size, 1)
  sprite.position.set(x, y, z)
  return sprite
}

const points = (count, seed, place, material) => {
  const random = createRandom(seed)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(
    Array.from({ length: count }, () => place(random)).flat(), 3))
  geometry.setAttribute('phase', new Float32BufferAttribute(Array.from({ length: count }, random), 1))
  const mesh = new Points(geometry, material)
  mesh.frustumCulled = false
  return mesh
}

const softPoint = `
  float edge = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));`

const createDrops = () => new ShaderMaterial({
  uniforms: { time: { value: 0 }, amount: { value: 0 }, eye: { value: new Vector3() }, box: { value: BOX } },
  vertexShader: `
    uniform float time; uniform vec3 eye, box;
    attribute float phase; varying float fade;
    void main() {
      vec3 drift = vec3(time * 0.35 + sin(time * 0.4 + phase * 40.0), -time * (0.12 + phase * 0.2), time * 0.1);
      vec3 spot = mod(position + drift - eye, box) - box * 0.5;
      vec4 seen = viewMatrix * vec4(spot + eye, 1.0);
      fade = smoothstep(12.0, 5.0, -seen.z) * smoothstep(0.6, 2.0, -seen.z) * (0.35 + phase * 0.65);
      gl_PointSize = (14.0 + phase * 26.0) / max(0.5, -seen.z);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    uniform float amount; varying float fade;
    void main() { ${softPoint}
      gl_FragColor = vec4(0.88, 0.94, 1.0, edge * fade * amount * 0.55); }`,
  transparent: true, depthWrite: false,
})

const createEmbers = (fire) => new ShaderMaterial({
  uniforms: { time: { value: 0 }, amount: { value: 0 }, fire: { value: fire } },
  vertexShader: `
    uniform float time; uniform vec3 fire;
    attribute float phase; varying float age;
    void main() {
      age = fract(time * (0.18 + phase * 0.2) + phase);
      vec3 spot = fire + vec3(position.x * 0.5 + sin(time * 2.0 + phase * 30.0) * age * 0.5, age * 3.2, position.z * 0.5);
      vec4 seen = viewMatrix * vec4(spot, 1.0);
      gl_PointSize = 46.0 * (1.0 - age) / max(0.5, -seen.z);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    uniform float amount; varying float age;
    void main() { ${softPoint}
      gl_FragColor = vec4(1.0, 0.55, 0.16, edge * (1.0 - age) * amount); }`,
  transparent: true, depthWrite: false, blending: AdditiveBlending,
})

const createBreath = () => {
  const sprite = new Sprite(new SpriteMaterial({
    alphaMap: mist(), color: '#eef6ff', transparent: true, depthWrite: false, depthTest: false, fog: false,
  }))
  const [ahead, down] = [new Vector3(), new Vector3()]
  const place = (time, amount, camera) => {
    const age = (time % BREATH_SECONDS) / BREATH_SECONDS
    camera.getWorldDirection(ahead)
    down.set(0, -1, 0).applyQuaternion(camera.quaternion)
    sprite.position.copy(camera.position).addScaledVector(ahead, 0.9 + age * 1.3).addScaledVector(down, 0.5 - age * 0.16)
    const size = 0.35 + age * 1.5
    sprite.scale.set(size, size * 0.7, 1)
    sprite.material.opacity = amount * 0.4 * Math.sin(Math.min(1, age * 1.35) * Math.PI)
  }
  return { sprite, place }
}

/**
 * lamps and fires are [x, z] on the map, doors are [x, y, z]. `windows` is the material of the lit
 * windows. Returns set({ amount, sunshine, time, camera }), to be called on every frame.
 */
export const createMood = ({ scene, sun, sky, windows, lamps, fires, doors }) => {
  const map = glow()
  const group = new Group()
  const steady = lamps.flatMap(([x, z]) =>
    [light(LAMP, 5.5, x, 4.7, -z, map), light('#fff1d6', 1.1, x, 4.7, -z, map)])
  const entrances = doors.map(([x, y, z]) => light('#ffb45e', 13, x, y, -z, map))
  const flames = fires.map(([x, z]) => light(FIRE, 5, x, 0.9, -z, map))
  const drops = points(DROPS, 91, (r) => [r() * BOX.x, r() * BOX.y, r() * BOX.z], createDrops())
  const embers = fires.map(([x, z], i) =>
    points(EMBERS, 17 + i, (r) => [r() - 0.5, 0, r() - 0.5], createEmbers(new Vector3(x, 0.6, -z))))
  const breath = createBreath()
  group.add(...steady, ...entrances, ...flames, drops, ...embers, breath.sprite)
  scene.add(group)

  const [day, dawn] = [DAY, DAWN].map(({ sky: s, sun: d, air: a }) => [s, d, a].map((c) => new Color(c)))
  const set = ({ amount, sunshine, time, camera }) => {
    const between = (key) => MathUtils.lerp(DAY[key], DAWN[key], amount)
    scene.background.lerpColors(day[0], dawn[0], amount)
    scene.fog.color.copy(scene.background)
    scene.environmentIntensity = between('shine')
    sun.color.lerpColors(day[1], dawn[1], amount)
    sun.intensity = between('sunPower') * sunshine
    sky.color.lerpColors(day[2], dawn[2], amount)
    sky.intensity = between('airPower')
    group.visible = amount > 0.01
    windows.visible = group.visible
    windows.opacity = amount
    if (!group.visible) return
    steady.forEach(({ material }) => { material.opacity = amount * 0.8 })
    entrances.forEach(({ material, position }) => { // all of them are entered from the south
      material.opacity = amount * 0.8 * MathUtils.smoothstep(camera.position.z - position.z, DOOR_GLOW.near, DOOR_GLOW.far)
    })
    flames.forEach(({ material }, i) => {
      material.opacity = amount * (0.7 + 0.16 * Math.sin(time * 11 + i) + 0.14 * Math.sin(time * 23.7 + i * 2))
    })
    ;[drops, ...embers].forEach(({ material: { uniforms } }) => {
      uniforms.time.value = time
      uniforms.amount.value = amount
    })
    drops.material.uniforms.eye.value.copy(camera.position)
    breath.place(time, amount, camera)
  }
  return { set }
}
