// The route: a ribbon on the floor with arrows that run the way you walk. Orange indoors, blue
// where it is cold. A dot marks where you are, a pin marks where you are going.
import {
  CircleGeometry, Color, ConeGeometry, Group, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, RingGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from './vendor/three.js'
import { STOREY } from './walk-path.js'

export const WARM = '#e8590c'
export const COLD = '#1c7ed6'
const HERE = '#15171a'
const FLOOR_OFFSET = 0.07

const ribbon = new PlaneGeometry(1, 1)
const joint = new CircleGeometry(0.5, 24)

// `isGhost` pieces are drawn faintly through walls, so the line never disappears on the map.
const ribbonMaterial = (color, time, isGhost) => new ShaderMaterial({
  uniforms: {
    color: { value: new Color(color) }, time, span: { value: 1 }, offset: { value: 0 },
    width: { value: 1 }, opacity: { value: isGhost ? 0.35 : 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 color;
    uniform float time, span, offset, width, opacity;
    varying vec2 vUv;
    void main() {
      float side = abs(vUv.x - 0.5);
      float along = (offset + vUv.y * span) / width - time * 1.8 + side * 1.2;
      float arrow = smoothstep(0.84, 0.86, fract(along / 4.0)) * (1.0 - smoothstep(0.3, 0.33, side));
      float edge = smoothstep(0.42, 0.45, side);
      vec3 paint = mix(color, vec3(1.0), max(arrow * 0.95, edge * 0.9));
      gl_FragColor = vec4(paint, opacity);
      #include <colorspace_fragment>
    }`,
  transparent: true,
  depthWrite: false,
  depthTest: !isGhost,
})

const createPin = () => {
  const paint = new MeshStandardMaterial({ color: WARM, roughness: 0.35 })
  const pin = new Group()
  const head = new Mesh(new SphereGeometry(0.62, 28, 20).translate(0, 2.2, 0), paint)
  const point = new Mesh(new ConeGeometry(0.52, 1.75, 28).rotateX(Math.PI).translate(0, 1.05, 0), paint)
  const hole = new Mesh(new SphereGeometry(0.3, 20, 14).translate(0, 2.2, 0.42),
    new MeshBasicMaterial({ color: '#ffffff' }))
  pin.add(head, point, hole)
  return pin
}

const createDot = () => {
  const flat = (geometry, color, opacity, order) => {
    const mesh = new Mesh(geometry.rotateX(-Math.PI / 2), new MeshBasicMaterial({
      color, transparent: true, opacity, depthTest: false, depthWrite: false,
    }))
    mesh.renderOrder = order
    return mesh
  }
  const pulse = flat(new RingGeometry(0.75, 1, 40), HERE, 0.5, 24)
  const arrow = flat(new CircleGeometry(0.85, 3, Math.PI / 2).translate(0, 1.25, 0), HERE, 1, 25)
  const dot = new Group()
  dot.add(pulse, arrow, flat(new CircleGeometry(1, 40), '#ffffff', 1, 25), flat(new CircleGeometry(0.72, 40), HERE, 1, 26))
  return { dot, pulse, arrow }
}

const UP = new Vector3(0, 1, 0)
const EAST = new Vector3(1, 0, 0)

/** Call show() with new points, then place() on every frame. */
export const createRoute = () => {
  const group = new Group()
  const time = { value: 0 }
  const pin = createPin()
  const { dot, pulse, arrow } = createDot()
  let pieces = []
  let end = null

  const clear = () => {
    pieces.flatMap((p) => p.meshes).forEach((mesh) => mesh.material.dispose())
    group.clear()
    pieces = []
    end = null
  }

  const addPiece = (geometry, color, data) => {
    const meshes = [false, true].map((isGhost) => {
      const mesh = new Mesh(geometry, ribbonMaterial(color, time, isGhost))
      mesh.renderOrder = isGhost ? 20 : 10
      mesh.matrixAutoUpdate = false
      return mesh
    })
    group.add(...meshes)
    return { ...data, meshes }
  }

  const show = (points) => {
    clear()
    end = points.at(-1)
    const colorOf = (type) => (type === 'outdoor' ? COLD : WARM)
    pieces = points.slice(1).flatMap((to, i) => [
      addPiece(joint, colorOf(to.type), { from: points[i], to, isJoint: true }),
      addPiece(ribbon, colorOf(to.type), { from: points[i], to }),
    ])
    group.add(pin)
  }

  const [a, b, along, side, normal] = Array.from({ length: 5 }, () => new Vector3())
  const basis = new Matrix4()

  const lay = ({ from, to, isJoint, meshes }, { heightOf, width, travelled }) => {
    a.set(from.x, heightOf(from.level), -from.z)
    b.set(to.x, heightOf(to.level), -to.z)
    const length = along.subVectors(b, a).length()
    along.normalize()
    side.crossVectors(along, UP)
    if (side.lengthSq() < 0.01) side.copy(EAST) // straight up, in a lift
    side.normalize()
    normal.crossVectors(side, along)
    basis.makeBasis(side, along, normal)
    const size = isJoint ? [width, width, 1] : [width, Math.max(length, 0.001), 1]
    const centre = isJoint ? a : a.clone().add(b).multiplyScalar(0.5)
    meshes.forEach((mesh) => {
      mesh.matrix.copy(basis).scale(side.set(...size)).setPosition(centre)
      const { uniforms } = mesh.material
      uniforms.span.value = isJoint ? 0 : length
      uniforms.offset.value = travelled
      uniforms.width.value = width
    })
    return isJoint ? 0 : length
  }

  /**
   * floor: only this floor is shown, or every floor when null. here: the point of "you are here",
   * cut: how high stairs are drawn on an open floor, as a part of their real height.
   * size: how big the pin and the dot are on the map. bearing: where the person looks, in degrees,
   * if that is known.
   */
  const place = ({ now, floor, here, width, cut, size = 1, bearing = null }) => {
    time.value = now
    const heightOf = (level) => FLOOR_OFFSET +
      (floor === null ? level * STOREY : floor * STOREY + (level - floor) * STOREY * cut)
    let travelled = 0
    pieces.forEach((piece) => {
      // A lift or stairs belong to the floor they start from, counted from below.
      const isShown = floor === null || Math.floor(Math.min(piece.from.level, piece.to.level)) === floor
      travelled += lay(piece, { heightOf, width, travelled })
      piece.meshes[0].visible = isShown
      piece.meshes[1].visible = isShown && floor !== null
    })
    if (end) {
      pin.visible = floor === null || end.level === floor
      pin.position.set(end.x, heightOf(end.level) + 0.15 + Math.abs(Math.sin(now * 2.2)) * 0.35, -end.z)
      pin.scale.setScalar(floor === null ? 0.45 : 1.15 * size)
    }
    dot.visible = floor !== null && here !== null && Math.round(here.level) === floor
    arrow.visible = bearing !== null
    dot.rotation.y = (-(bearing ?? 0) * Math.PI) / 180
    if (!dot.visible) return
    dot.position.set(here.x, heightOf(here.level) + 0.02, -here.z)
    dot.scale.setScalar(size)
    const age = (now * 0.6) % 1
    pulse.scale.setScalar(1 + age * 1.5)
    pulse.material.opacity = 0.6 * (1 - age)
  }

  const root = new Group()
  root.add(group, dot)
  return { group: root, show, clear, place }
}
