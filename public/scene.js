// The 3D view. One floor at a time, opened from above, or a walk along the route at eye level.
import {
  Color, DirectionalLight, FogExp2, HemisphereLight, MathUtils, NeutralToneMapping, OrbitControls,
  PerspectiveCamera, PMREMGenerator, RoomEnvironment, Scene, Vector3, WebGLRenderer,
} from './vendor/three.js'
import { BLOCKS, FLOORS, SLOT } from './building.js'
import { CELL, roomOf, spacesOn } from './floor-plan.js'
import { linkKey } from './route.js'
import { createBuilding, createLiftCabin, LOW_WALL } from './scene-building.js'
import { createLabels } from './scene-labels.js'
import { createMood } from './scene-mood.js'
import { createOutdoors, FIRES, LAMPS } from './scene-outdoors.js'
import { createRoute } from './scene-route.js'
import { createWalk, LIFT_DEPTH, STOREY, walkPoints } from './walk-path.js'

const EYE_HEIGHT = 1.65
const LOOK_AHEAD = 5
const WALL_METRES = 1.5 // how near somebody without a route comes to a wall
const STOP_BEFORE_END = 5 // so the sign and the pin at the destination stay in view
const PREVIEW_STEP_BACK = 4.5
const PREVIEW_WIDTH = 640
const MAX_PIXEL_RATIO = 2
const SLOW_FRAME_SECONDS = 1 / 32
const FRAMES_PER_CHECK = 50
const LIFT_OFF = 70 // how far upper floors fly up when a lower floor is opened

const CAMERA_FROM = { '2d': new Vector3(0, 1, 0.01), '3d': new Vector3(-0.07, 1, 0.78).normalize() }
// In the lift people turn round to the door. Slightly sideways, so the turn has a direction.
const LIFT_DOOR = new Vector3(0.12, 0, 1).normalize()
const FOV = { map: 32, walk: 68 }
const FOG = { map: 0.0014, indoors: 0.004, outdoors: 0.03, dawn: 0.033 }
// How blue and dark the dawn of the landing page is. Inside it is warm and bright.
const DAWN = { outdoors: 1, indoors: 0.4, map: 0 }
const SUN_INDOORS = 0.2 // little of it comes in, and it draws ragged edges on inner walls
const SEES_OUTSIDE = 9 // metres before a door, where the eyes are used to the dark outside again
const INTRO_START = { x: 0, z: -74 } // the landing page begins on the road and comes closer
const LINE_BEFORE_GATE = 26 // on the landing page the line starts at the feet
const DOOR_LIGHTS = [[0, 2, -9], [0, 2, 9.5], [0, 2, 35.5]]
const ROUTE_WIDTH = { map: 1.15, walk: 0.5 }
const FULL_SIZE_DISTANCE = 110 // from further away the route, the pin and the dot grow
// The part of the picture that tabs and buttons do not cover: a share of the width, and pixels
// at the top and the bottom. On a very low map a part of it is used in any case.
const FREE_AREA = { x: 0.86, top: 90, bottom: 40, least: 0.6 }
const PADDING = { step: 11, route: 4, floor: 1, tour: 15 }
const NEAREST_FRAME = 48 // close enough to read the door numbers, with some rooms around
const ZOOM_LIMITS = { min: 14, max: 340 }
const OUTDOOR_LABEL_HEIGHT = { 'main-gate': 6.8, 'rain-basera': 4.6 }
const LABEL_RANK = { to: 0, here: 1, closed: 2, emergency: 3, shaft: 4, clinic: 5, service: 5, warmth: 5, gate: 6, room: 7 }

const createRenderer = (container) => {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false // nothing moves most of the time
  container.append(renderer.domElement)
  return renderer
}

const createWorld = (renderer, map) => {
  const scene = new Scene()
  scene.background = new Color()
  scene.fog = new FogExp2('#ffffff', FOG.map)
  const generator = new PMREMGenerator(renderer)
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture
  generator.dispose()

  const sun = new DirectionalLight()
  sun.position.set(-55, 85, 8)
  sun.target.position.set(0, 0, -42)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  Object.assign(sun.shadow.camera, { left: -105, right: 105, top: 95, bottom: -95, near: 5, far: 260 })
  sun.shadow.normalBias = 0.06
  const sky = new HemisphereLight('#ffffff', '#b5ad98')
  scene.add(sky, sun, sun.target)

  const building = createBuilding(map)
  const outdoors = createOutdoors(map)
  const route = createRoute()
  const cabin = createLiftCabin(building.materials)
  cabin.visible = false
  scene.add(...building.floors.map((f) => f.group), outdoors.group, route.group, cabin)
  const mood = createMood({
    scene, sun, sky, windows: building.materials.litWindow, lamps: LAMPS, fires: FIRES, doors: DOOR_LIGHTS,
  })
  return { scene, building, outdoors, route, cabin, mood }
}

const labelsFor = (map, { floor, to, nameOf, texts, closed }, here) => {
  const base = floor * STOREY
  const placeById = new Map(map.places.map((p) => [p.id, p]))
  const places = map.places.filter((p) => p.floor === floor && (p.kind !== 'junction' || p.id === to)).map((p) => {
    const room = roomOf(p.id)
    const isEnd = p.id === to
    const spot = room && !isEnd ? { x: (room.x0 + room.x1) / 2, z: (room.z0 + room.z1) / 2 } : p
    const isSmall = p.kind === 'room' && !isEnd
    return {
      id: p.id, text: isSmall ? p.number : nameOf(p), kind: isEnd ? 'to' : p.kind, x: spot.x, z: spot.z,
      y: base + (isEnd && room ? 4.4 : OUTDOOR_LABEL_HEIGHT[p.id] ?? LOW_WALL + 0.5),
      rank: isEnd ? LABEL_RANK.to : LABEL_RANK[p.kind], roomWidth: isSmall ? SLOT : undefined,
    }
  })
  const closedLabel = (text) => ({ text: texts.closed(text), kind: 'closed', rank: LABEL_RANK.closed })
  const shafts = map.shafts.map((shaft) => {
    const { x0, x1, z0, z1 } = spacesOn(floor).find((s) => s.shaft === shaft.id)
    return {
      id: shaft.id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: base + LOW_WALL,
      ...(closed.has(shaft.id) ? closedLabel(nameOf(shaft))
        : { text: nameOf(shaft), kind: 'shaft', rank: LABEL_RANK.shaft }),
    }
  })
  const ways = map.links.filter((l) => !l.shaft && closed.has(linkKey(l.a, l.b)))
    .map((l) => [placeById.get(l.a), placeById.get(l.b)]).filter(([a]) => a.floor === floor)
    .map(([a, b]) => ({ ...closedLabel(''), x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: base + 0.3 }))
  const you = here?.level === floor
    ? [{ text: texts.here, kind: 'here', rank: LABEL_RANK.here, x: here.x, z: here.z, y: base + 1.3 }] : []
  return [...places, ...shafts, ...ways, ...you]
}

/**
 * Throws when the browser has no WebGL, so the caller can fall back to the flat map.
 * onPick(id): the name of a room, a lift or stairs was tapped.
 * covers: page elements that lie over the map. leftCover(): how many pixels on the left are under
 * the panel, so the middle of the picture is the middle of what can be seen.
 */
export const createScene = (container, map, { onPick, covers, leftCover }) => {
  const renderer = createRenderer(container)
  const { scene, building, outdoors, route, cabin, mood } = createWorld(renderer, map)
  const labels = createLabels(container, { onPick, covers })
  const camera = new PerspectiveCamera(FOV.map, 1, 0.1, 700)
  mood.set({ amount: 0, sunshine: 1, time: 0, camera }) // a preview may be drawn before the first frame
  const controls = new OrbitControls(camera, renderer.domElement)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  Object.assign(controls, {
    enableDamping: true, screenSpacePanning: false, maxPolarAngle: 1.25,
    minDistance: ZOOM_LIMITS.min, maxDistance: ZOOM_LIMITS.max,
    // As on any other map: one finger or the left button moves it, two fingers turn and zoom.
    mouseButtons: { LEFT: 2, MIDDLE: 1, RIGHT: 0 }, touches: { ONE: 1, TWO: 3 },
  })

  // Animation state changes on every frame, so unlike the rest of the app it is updated in place.
  const now = {
    time: 0, fov: FOV.map, fog: FOG.map, bearing: 0, isSettled: false, dawn: 0, shift: 0, sun: 1,
    away: FLOORS.map(() => 0), open: FLOORS.map(() => 0),
  }
  const heading = new Vector3(0, 0, -1)
  let shown = { mode: '3d', floor: 0, path: [], to: null, from: null, node: 0, nextNode: 0, closed: new Set() }
  let points = []
  let walk = null
  let here = null
  let person = null // { metres, heading } while somebody is guided
  let flight = null
  let preview = null
  let isOnScreen = true
  let pixelRatio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO)
  let slow = { frames: 0, seconds: 0 }

  const resize = () => {
    const { clientWidth, clientHeight } = container
    if (!clientWidth || !clientHeight) return
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(clientWidth, clientHeight)
    camera.aspect = clientWidth / clientHeight
    lens(camera, now.shift)
  }

  // Moves the middle of the picture to the right, by half of what the panel covers.
  const lens = (eye, shift) => {
    const { clientWidth: width, clientHeight: height } = container
    eye.setViewOffset(width, height, -shift / 2, 0, width, height) // updates the projection too
  }

  // Map positions that have to be in the picture: the current step, the route on this floor, or
  // the whole floor.
  const focusPoints = (isWide) => {
    const { floor, node, nextNode } = shown
    const route = points.filter((p) => p.level === floor)
    const step = node === 0 || isWide ? [] : route.filter((p) => p.node >= node && p.node <= nextNode)
    const onFloor = step.length > 0 ? step : route
    const spots = onFloor.length > 0 ? onFloor : BLOCKS.filter((b) => floor < b.floors)
      .flatMap(({ x0, x1, z0, z1 }) => [{ x: x0, z: z0 }, { x: x1, z: z1 }])
      .concat(floor === 0 ? [{ x: 0, z: -33 }] : [])
    const pad = PADDING[shown.isTour ? 'tour' : step.length > 0 ? 'step' : route.length > 0 ? 'route' : 'floor']
    const [xs, zs] = [spots.map((p) => p.x), spots.map((p) => p.z)]
    const [x0, x1] = [Math.min(...xs) - pad, Math.max(...xs) + pad]
    const [z0, z1] = [Math.min(...zs) - pad, Math.max(...zs) + pad]
    return [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => new Vector3(x, floor * STOREY, -z))
  }

  // Moves the camera back until everything in focus fits between the tabs and the buttons.
  const frameFloor = ({ isWide = false } = {}) => {
    if (container.clientHeight === 0) return // no map while somebody types on a phone
    const corners = focusPoints(isWide)
    const lookAt = corners[0].clone().add(corners[3]).multiplyScalar(0.5)
    const from = CAMERA_FROM[shown.mode]
    const probe = new PerspectiveCamera(FOV.map, camera.aspect, 0.1, 700)
    const covered = leftCover() / container.clientWidth
    lens(probe, leftCover())
    const edge = (pixels) => Math.max(FREE_AREA.least, 1 - (2 * pixels) / container.clientHeight)
    const fits = (distance) => {
      probe.position.copy(lookAt).addScaledVector(from, distance)
      probe.lookAt(lookAt)
      probe.updateMatrixWorld()
      return corners.every((corner) => {
        const { x, y } = corner.clone().project(probe)
        return Math.abs(x - covered) < FREE_AREA.x * (1 - covered) && y < edge(FREE_AREA.top) && y > -edge(FREE_AREA.bottom)
      })
    }
    let distance = NEAREST_FRAME
    while (distance < ZOOM_LIMITS.max && !fits(distance)) distance *= 1.04
    flight = { position: lookAt.clone().addScaledVector(from, distance), lookAt }
    if (!calm) return
    camera.position.copy(flight.position)
    controls.target.copy(lookAt)
  }

  const zoom = (factor) => {
    const target = flight?.lookAt ?? controls.target.clone()
    const offset = (flight?.position ?? camera.position).clone().sub(target)
    offset.setLength(MathUtils.clamp(offset.length() * factor, ZOOM_LIMITS.min, ZOOM_LIMITS.max))
    flight = { position: target.clone().add(offset), lookAt: target }
  }

  const moveFlight = (seconds) => {
    if (!flight) return
    const ease = 1 - Math.exp(-3.4 * seconds)
    camera.position.lerp(flight.position, ease)
    controls.target.lerp(flight.lookAt, ease)
    if (camera.position.distanceTo(flight.position) > 0.02) return
    camera.position.copy(flight.position)
    controls.target.copy(flight.lookAt)
    flight = null
  }

  const rideLift = (spot) => {
    const shaft = spot.type === 'lift' && spacesOn(0).find((s) => s.type === 'lift' &&
      spot.x > s.x0 && spot.x < s.x1 && Math.abs(spot.z - s.z0) < 6)
    cabin.visible = Boolean(shaft)
    if (shaft) cabin.position.set(spot.x, spot.level * STOREY, -(shaft.z0 - CELL + LIFT_DEPTH))
  }

  const moveWalk = (seconds) => {
    const lastMetre = Math.max(0, walk.length - (shown.isFree ? WALL_METRES : STOP_BEFORE_END))
    const metres = Math.min(lastMetre, person?.metres ?? 0)
    const spot = walk.at(metres)
    const ahead = walk.at(Math.max(0, metres) + LOOK_AHEAD)
    const wanted = new Vector3(ahead.x - spot.x, (ahead.level - spot.level) * STOREY * 0.35, spot.z - ahead.z)
    const isMovingAhead = Math.hypot(wanted.x, wanted.z) > 0.8
    if (person?.heading != null) {
      // The real direction of the phone, the short way round.
      const turn = ((((person.heading - now.bearing + 180) % 360) + 360) % 360) - 180
      now.bearing += turn * (1 - Math.exp(-9 * seconds))
      heading.set(Math.sin(now.bearing * MathUtils.DEG2RAD), 0, -Math.cos(now.bearing * MathUtils.DEG2RAD))
    } else if (isMovingAhead || spot.type === 'lift') {
      const direction = isMovingAhead ? wanted.normalize() : LIFT_DOOR
      heading.lerp(direction, 1 - Math.exp(-3.2 * seconds)).normalize()
      now.bearing = Math.atan2(heading.x, -heading.z) * MathUtils.RAD2DEG
    }
    const before = Math.min(0, person?.metres ?? 0) // the landing page starts in front of the way
    const eye = new Vector3(spot.x, spot.level * STOREY + EYE_HEIGHT, -spot.z - before)
    // The camera first flies down to the start. Walking begins when it gets there.
    now.isSettled = camera.position.distanceTo(eye) < 3
    if (now.isSettled && !calm) eye.y += Math.sin(metres * 1.9) * 0.025
    camera.position.lerp(eye, 1 - Math.exp(-(now.isSettled ? 6 : 2.8) * seconds))
    camera.lookAt(camera.position.clone().add(heading))
    if (person?.sway) camera.rotateY(-person.sway.x).rotateX(-person.sway.y)
    rideLift(spot)
    return spot
  }

  const poseFloor = (index, { away, open, hasDetail }) => {
    const { group, full, low, detail, lids } = building.floors[index]
    group.visible = away < 0.98
    group.position.y = index * STOREY + away * away * LIFT_OFF
    full.visible = open < 0.97
    full.scale.y = MathUtils.lerp(1, LOW_WALL / STOREY, open)
    low.visible = !full.visible
    detail.visible = hasDetail
    lids.visible = open < 0.5
  }

  // The whole building, closed, as it looks from the inside.
  const closeBuilding = (level) => FLOORS.forEach((i) =>
    poseFloor(i, { away: 0, open: 0, hasDetail: Math.abs(i - level) <= 1 }))

  const poseBuilding = (seconds, level) => {
    const isWalk = shown.mode === 'walk'
    const ease = (list, i, to) => {
      const next = calm ? to : MathUtils.damp(list[i], to, 4, seconds)
      const value = Math.abs(next - to) < 0.004 ? to : next
      if (value !== list[i]) renderer.shadowMap.needsUpdate = true
      list[i] = value
    }
    FLOORS.forEach((i) => {
      ease(now.away, i, !isWalk && i > shown.floor ? 1 : 0)
      ease(now.open, i, !isWalk && i === shown.floor ? 1 : 0)
      poseFloor(i, {
        away: now.away[i], open: now.open[i], hasDetail: isWalk && now.open[i] < 0.1 && Math.abs(i - level) <= 1,
      })
    })
  }

  const setAir = (fog, fov, shift) => {
    scene.fog.density = fog
    if (Math.abs(camera.fov - fov) < 0.01 && Math.abs(now.shift - shift) < 0.2) return
    camera.fov = fov
    now.shift = shift
    lens(camera, shift)
  }

  // A small picture of the next turn. It is drawn in a corner of the big canvas and copied out
  // before the browser shows anything.
  const drawPreview = ({ canvas, node }) => {
    const metres = walk.metresToNode(node) ?? 0
    const comesFrom = walk.at(metres - 1).type
    const isAtShaft = metres > 0 && (comesFrom === 'lift' || comesFrom === 'stairs')
    const isEnd = metres > walk.length - STOP_BEFORE_END - 0.1
    const stand = walk.at(isEnd ? walk.length - STOP_BEFORE_END : metres - (isAtShaft ? 0 : PREVIEW_STEP_BACK))
    const look = walk.at(isEnd ? walk.length : metres + 5)
    const width = Math.min(PREVIEW_WIDTH, renderer.domElement.width)
    const height = Math.min(Math.round((width * 9) / 16), renderer.domElement.height)

    closeBuilding(stand.level)
    cabin.visible = false
    outdoors.fog.group.visible = stand.type === 'outdoor'
    route.place({ now: now.time, floor: null, here: null, width: ROUTE_WIDTH.walk, cut: 1 })
    scene.fog.density = stand.type === 'outdoor' ? FOG.outdoors / 2 : FOG.indoors
    const eye = new PerspectiveCamera(FOV.walk, width / height, 0.1, 300)
    eye.position.set(stand.x, stand.level * STOREY + EYE_HEIGHT, -stand.z)
    eye.lookAt(look.x, look.level * STOREY + 1.1, -look.z)

    renderer.shadowMap.needsUpdate = true
    renderer.setScissorTest(true)
    renderer.setScissor(0, 0, width / pixelRatio, height / pixelRatio)
    renderer.setViewport(0, 0, width / pixelRatio, height / pixelRatio)
    renderer.render(scene, eye)
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(renderer.domElement,
      0, renderer.domElement.height - height, width, height, 0, 0, width, height)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, container.clientWidth, container.clientHeight)
    renderer.shadowMap.needsUpdate = true
  }

  // Phones that cannot keep up get fewer pixels.
  const watchSpeed = (seconds) => {
    slow = { frames: slow.frames + 1, seconds: slow.seconds + seconds }
    if (slow.frames < FRAMES_PER_CHECK) return
    const isSlow = slow.seconds / slow.frames > SLOW_FRAME_SECONDS
    slow = { frames: 0, seconds: 0 }
    if (!isSlow || pixelRatio <= 1) return
    pixelRatio = Math.max(1, pixelRatio - 0.5)
    resize()
  }

  let previous = performance.now()
  const frame = (timestamp) => {
    const seconds = Math.min(0.1, Math.max(0, (timestamp - previous) / 1000))
    previous = timestamp
    if (!isOnScreen || document.hidden) return
    if (preview && walk) drawPreview(preview)
    preview = null

    now.time += seconds
    const isWalk = shown.mode === 'walk' && walk !== null
    const spot = isWalk ? moveWalk(seconds) : null
    const isOutdoors = spot?.type === 'outdoor'
    if (!isWalk) {
      moveFlight(seconds)
      controls.update(seconds)
    }
    now.fov = calm ? (isWalk ? FOV.walk : FOV.map) : MathUtils.damp(now.fov, isWalk ? FOV.walk : FOV.map, 3, seconds)
    const { isTour } = shown
    const air = !isOutdoors ? FOG.indoors : isTour ? FOG.dawn : FOG.outdoors
    now.fog = MathUtils.damp(now.fog, isWalk ? air : FOG.map, 1.8, seconds)
    const seesOutside = isWalk && isTour && (isOutdoors || walk.at(person.metres + SEES_OUTSIDE).type === 'outdoor')
    const dawn = seesOutside ? DAWN.outdoors : isWalk ? DAWN.indoors : DAWN.map
    now.dawn = MathUtils.damp(now.dawn, isTour ? dawn : 0, 2.2, seconds)
    setAir(now.fog, now.fov, calm ? leftCover() : MathUtils.damp(now.shift, leftCover(), 4, seconds))
    now.sun = MathUtils.damp(now.sun, isWalk && !isOutdoors ? SUN_INDOORS : 1, 2.2, seconds)
    mood.set({ amount: now.dawn < 0.005 ? 0 : now.dawn, sunshine: now.sun, time: now.time, camera })
    poseBuilding(seconds, spot?.level ?? shown.floor)
    outdoors.fog.group.visible = isOutdoors
    if (isOutdoors) outdoors.fog.drift(now.time)
    const size = Math.max(1, camera.position.distanceTo(controls.target) / FULL_SIZE_DISTANCE)
    route.place({
      now: now.time, floor: isWalk ? null : shown.floor, here: isWalk ? null : here, size, bearing: person?.bearing,
      width: isWalk ? ROUTE_WIDTH.walk : ROUTE_WIDTH.map * size, cut: LOW_WALL / STOREY,
    })
    renderer.render(scene, camera)
    labels.place(camera, !isWalk && now.open[shown.floor] > 0.9)
    watchSpeed(seconds)
  }

  const setRoute = ({ path, to, isTour, isFree }) => {
    building.highlight(to)
    if (path.length < 2) {
      points = []
      walk = null
      route.clear()
      return
    }
    points = walkPoints(map, path)
    walk = createWalk(points)
    if (isFree) return route.clear()
    const [first, ...rest] = points
    route.show(isTour ? [{ ...first, z: first.z - LINE_BEFORE_GATE }, { ...first, type: 'outdoor' }, ...rest] : points)
  }

  const pointOf = ({ path, from, node }) => {
    if (path.length > 1) return points.find((p) => p.node === node) ?? points[0]
    const place = map.places.find((p) => p.id === from)
    return { x: place.x, z: place.z, level: place.floor }
  }

  /**
   * Shows the state of the app: { mode: '2d' | '3d' | 'walk', floor, path, from, to, node, nextNode,
   * lang, nameOf, texts, closed, isTour, isFree }. `closed` is a set of lift, stairs and link ids,
   * `isTour` is the landing page, `isFree` hides the line on the floor. The current step goes from `node` to `nextNode` of the path. Only what
   * changed since the last call is worked on.
   */
  const show = (next) => {
    const before = shown
    shown = next
    const isNewRoute = next.path.join() !== before.path.join() || next.to !== before.to
    const hasMoved = isNewRoute || next.mode !== before.mode || next.floor !== before.floor
    if (isNewRoute) setRoute(next)
    if (hasMoved || ['node', 'lang', 'from', 'closed'].some((key) => next[key] !== before[key])) {
      if (!person) here = pointOf(next)
      labels.show(labelsFor(map, next, person ? null : here)) // a moving dot has an arrow, no name
    }
    if (next.isTour && !before.isTour && next.mode === 'walk') {
      camera.position.set(INTRO_START.x, EYE_HEIGHT, -INTRO_START.z)
      Object.assign(now, { dawn: DAWN.outdoors, fog: FOG.dawn, fov: FOV.walk, bearing: 0 })
      heading.set(0, 0, -1)
    }
    if (before.mode === 'walk' && next.mode !== 'walk') {
      cabin.visible = false
      now.isSettled = false
      controls.target.copy(camera.position).addScaledVector(heading, 6)
    }
    controls.enabled = next.mode !== 'walk'
    controls.enableRotate = next.mode === '3d'
    if ((hasMoved || next.node !== before.node) && next.mode !== 'walk') frameFloor()
  }

  /** Where the guided person is: { metres, heading, bearing } along the path, or null when the
   *  guidance ends. Without a heading the camera looks along the way. `sway` { x, y } turns the
   *  head a little, in radians. */
  const setPerson = (next) => {
    const hasChanged = Boolean(next) !== Boolean(person)
    person = next
    if (next && walk) here = walk.at(next.metres)
    if (!hasChanged) return
    if (!next) here = pointOf(shown)
    labels.show(labelsFor(map, shown, next ? null : here))
    flight = shown.mode === 'walk' ? null : flight
  }

  controls.addEventListener('start', () => { flight = null })
  new ResizeObserver(() => {
    resize()
    if (shown.mode !== 'walk') frameFloor()
  }).observe(container)
  new IntersectionObserver(([entry]) => { isOnScreen = entry.isIntersecting }).observe(container)
  resize()
  frameFloor()
  camera.position.copy(flight.position).multiplyScalar(1.25)
  controls.target.copy(flight.lookAt)
  renderer.shadowMap.needsUpdate = true
  renderer.setAnimationLoop(frame)

  return {
    show, setPerson, isSettled: () => now.isSettled, zoom, showAll: () => frameFloor({ isWide: true }),
    drawPreview: (canvas, node) => { preview = { canvas, node } },
  }
}
