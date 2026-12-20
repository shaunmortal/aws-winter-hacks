// The route as a line of light: amber indoors, ice blue where it is cold.
import {
  AdditiveBlending, Color, CylinderGeometry, DoubleSide, Group, Mesh, RingGeometry, ShaderMaterial,
  SphereGeometry, Sprite, SpriteMaterial, Vector3,
} from './vendor/three.js'
import { nameTag } from './scene-textures.js'

const WARM = '#ff8a2b'
const COLD = '#3fb4ff'
const FLOOR_OFFSET = 0.12
const UP = new Vector3(0, 1, 0)

const tube = new CylinderGeometry(0.5, 0.5, 1, 12, 1, true)
const joint = new SphereGeometry(0.5, 14, 10)

const lightMaterial = (color, time, seeThrough) => new ShaderMaterial({
  uniforms: {
    color: { value: new Color(color) }, time, span: { value: 1 }, offset: { value: 0 },
    opacity: { value: seeThrough ? 0.28 : 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 color;
    uniform float time, span, offset, opacity;
    varying vec2 vUv;
    void main() {
      float wave = fract((offset + vUv.y * span - time * 9.0) / 14.0);
      float pulse = pow(wave, 6.0);
      vec3 light = color * (1.15 + pulse * 1.9);
      gl_FragColor = vec4(light, opacity);
    }`,
  transparent: true,
  depthWrite: false,
  depthTest: !seeThrough,
  ...(seeThrough && { blending: AdditiveBlending }),
})

const tag = (text, accent) => {
  const sprite = new Sprite(new SpriteMaterial({
    map: nameTag(text, accent), transparent: true, depthTest: false, sizeAttenuation: false, fog: false,
    color: '#c4c4c4',
  }))
  sprite.center.set(0.5, 0)
  sprite.renderOrder = 30
  return sprite
}

const createBeacon = (time) => {
  const beam = new Mesh(
    new CylinderGeometry(0.9, 0.9, 9, 32, 1, true).translate(0, 4.5, 0),
    new ShaderMaterial({
      uniforms: { color: { value: new Color(WARM) }, time, strength: { value: 1 } },
      vertexShader: `
        varying float vHeight;
        void main() {
          vHeight = uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 color;
        uniform float time, strength;
        varying float vHeight;
        void main() {
          float fade = pow(clamp(1.0 - vHeight, 0.0, 1.0), 2.2);
          gl_FragColor = vec4(color * 1.6, fade * strength * (0.5 + 0.12 * sin(time * 3.0)));
        }`,
      transparent: true, depthWrite: false, depthTest: false, side: DoubleSide, blending: AdditiveBlending,
    }),
  )
  const ring = new Mesh(new RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: { color: { value: new Color(WARM) }, time },
    vertexShader: `
      uniform float time;
      varying float vAge;
      void main() {
        vAge = fract(time * 0.5);
        vec3 grown = position * (1.0 + vAge * 2.6);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(grown, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 color;
      varying float vAge;
      void main() { gl_FragColor = vec4(color * 2.0, 1.0 - vAge); }`,
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
  }))
  const group = new Group()
  group.add(beam, ring)
  group.userData.strength = beam.material.uniforms.strength
  return group
}

/** Call show() with new points, then place() on every frame: floors can move apart. */
export const createRouteLight = () => {
  const group = new Group()
  const time = { value: 0 }
  const beacon = createBeacon(time)
  let pieces = []
  let tags = []

  const clear = () => {
    pieces.flatMap((p) => p.meshes).forEach((mesh) => mesh.material.dispose())
    tags.forEach(({ sprite }) => {
      sprite.material.map.dispose()
      sprite.material.dispose()
    })
    group.clear()
    pieces = []
    tags = []
  }

  const addPiece = (geometry, color, data) => {
    const meshes = [false, true].map((seeThrough) => {
      const mesh = new Mesh(geometry, lightMaterial(color, time, seeThrough))
      mesh.renderOrder = seeThrough ? 20 : 10
      return mesh
    })
    group.add(...meshes)
    return { ...data, meshes }
  }

  const show = (points, names) => {
    clear()
    const colorOf = (type) => (type === 'outdoor' ? COLD : WARM)
    pieces = points.slice(1).flatMap((to, i) => [
      addPiece(tube, colorOf(to.type), { from: points[i], to }),
      addPiece(joint, colorOf(to.type), { from: to, to }),
    ])
    const [start, end] = [points[0], points.at(-1)]
    tags = [{ at: start, sprite: tag(names.from, '#ffffff') }]
    if (names.to) {
      tags = [...tags, { at: end, sprite: tag(names.to, WARM) }]
      beacon.userData.at = end
      group.add(beacon)
    }
    group.add(...tags.map(({ sprite }) => sprite))
  }

  const [a, b, along] = [new Vector3(), new Vector3(), new Vector3()]
  const place = ({ now, storey, width, tagSize, isOverview }) => {
    time.value = now
    const set = (target, { x, z, level }) => target.set(x, level * storey + FLOOR_OFFSET, -z)
    let travelled = 0
    pieces.forEach(({ from, to, meshes }) => {
      set(a, from)
      set(b, to)
      const length = along.subVectors(b, a).length()
      meshes[1].visible = isOverview // seen through walls from above, never while walking
      meshes.forEach((mesh) => {
        mesh.position.addVectors(a, b).multiplyScalar(0.5)
        if (length > 0) mesh.quaternion.setFromUnitVectors(UP, along.clone().normalize())
        mesh.scale.set(width, length || width, width)
        mesh.material.uniforms.span.value = length
        mesh.material.uniforms.offset.value = travelled
      })
      travelled += length
    })
    tags.forEach(({ at, sprite }) => {
      set(sprite.position, at)
      sprite.position.y += 1.6
      sprite.scale.set(tagSize * 4, tagSize, 1)
      sprite.visible = isOverview
    })
    if (beacon.parent) set(beacon.position, beacon.userData.at)
    beacon.userData.strength.value = isOverview ? 1 : 0.3
  }

  return { group, show, clear, place }
}
