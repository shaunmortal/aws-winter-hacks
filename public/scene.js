// The 3D view. Three ways of looking: the whole hospital, the floors opened up with the route,
// and walking the route at eye level.
import {
  ACESFilmicToneMapping, Color, DirectionalLight, EffectComposer, FogExp2, HalfFloatType,
  HemisphereLight, MathUtils, OrbitControls, OutputPass, PerspectiveCamera, PMREMGenerator,
  PointLight, RenderPass, RoomEnvironment, Scene, UnrealBloomPass, Vector2, Vector3, WebGLRenderer,
  WebGLRenderTarget,
} from './vendor/three.js'
import { createBuilding, createLiftCabin } from './scene-building.js'
import { createOutdoors } from './scene-outdoors.js'
import { createRouteLight } from './scene-route.js'
import { createWalk, STOREY, walkPoints } from './walk-path.js'

const EYE_HEIGHT = 1.65
const WALK_SPEED = 6.5
const LIFT_SPEED = 2.4
const LOOK_AHEAD = 5
const STOP_BEFORE_END = 5 // so the sign and the light at the destination stay in view
const MAX_PIXEL_RATIO = 1.5
const SLOW_FRAME_SECONDS = 1 / 32
const FRAMES_PER_CHECK = 50
const NIGHT = '#15212d'

// storey: height between floors. open: 0 is a closed building, 1 has its roofs off and walls cut.
const VIEWS = {
  outside: { storey: STOREY, open: 0, fog: 0.0085, fov: 40, width: 0.5 },
  opened: { storey: 12, open: 1, fog: 0.0034, fov: 36, width: 0.95 },
  walk: { storey: STOREY, open: 0, fog: 0.011, fov: 68, width: 0.08 },
}
const OUTDOOR_WALK_FOG = 0.034
const CUT_WALL_HEIGHT = 0.26

const createRenderer = (container) => {
  const renderer = new WebGLRenderer({ powerPreference: 'high-performance' })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  container.append(renderer.domElement)
  return renderer
}

const createWorld = (renderer, map) => {
  const scene = new Scene()
  scene.background = new Color(NIGHT)
  scene.fog = new FogExp2(NIGHT, VIEWS.outside.fog)
  const generator = new PMREMGenerator(renderer)
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.3
  generator.dispose()

  const moon = new DirectionalLight('#9dbbe0', 0.75)
  moon.position.set(-60, 80, 30)
  const torch = new PointLight('#ffd2a0', 0, 18, 1.6)
  scene.add(new HemisphereLight('#7f9ab8', '#2c2016', 0.55), moon, torch)

  const building = createBuilding(map)
  const outdoors = createOutdoors()
  const route = createRouteLight()
  const cabin = createLiftCabin(building.materials)
  cabin.visible = false
  scene.add(...building.floors.map((f) => f.group), outdoors.group, route.group, cabin)
  return { scene, building, outdoors, route, cabin, torch }
}

/** Throws when the browser has no WebGL, so the caller can fall back to the flat map. */
export const createScene = (container, map, { onNode }) => {
  const renderer = createRenderer(container)
  const world = createWorld(renderer, map)
  const { scene, building, outdoors, route, cabin, torch } = world
  const camera = new PerspectiveCamera(VIEWS.outside.fov, 1, 0.1, 500)
  const controls = new OrbitControls(camera, renderer.domElement)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  Object.assign(controls, {
    enableDamping: true, enablePan: false, maxPolarAngle: 1.5, minDistance: 25, maxDistance: 260,
    autoRotate: !calm, autoRotateSpeed: 0.35,
  })

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.42, 0.7, 0.92)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  // Animation state changes on every frame, so unlike the rest of the app it is updated in place.
  const now = { ...VIEWS.outside, view: 'outside', time: 0, metres: 0, node: 0 }
  const heading = new Vector3(0, 0, -1)
  let walk = null
  let shownRoute = ''
  let topFloor = 2
  let flight = null
  let isOnScreen = true
  let pixelRatio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO)
  let slow = { frames: 0, seconds: 0 }

  const resize = () => {
    const { clientWidth, clientHeight } = container
    if (!clientWidth || !clientHeight) return
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(clientWidth, clientHeight)
    composer.setPixelRatio(pixelRatio)
    composer.setSize(clientWidth, clientHeight)
    camera.aspect = clientWidth / clientHeight
    camera.updateProjectionMatrix()
  }

  // A tall phone screen sees less from side to side, so the camera moves back.
  const roomFor = (distance) => distance * Math.max(1, 1.25 / camera.aspect)
  const flyTo = (position, lookAt) => { flight = { position, lookAt } }
  const flyOutside = () => {
    const lookAt = new Vector3(-6, 5, 4)
    flyTo(new Vector3(-0.5, 0.2, 0.84).normalize().multiplyScalar(roomFor(92)).add(lookAt), lookAt)
  }
  const flyOpened = () => {
    const lookAt = new Vector3(-4, (topFloor * VIEWS.opened.storey) / 2, -14)
    flyTo(new Vector3(-0.62, 0.66, 0.78).normalize().multiplyScalar(roomFor(128)).add(lookAt), lookAt)
  }

  const setView = (view) => {
    now.view = view
    controls.enabled = view !== 'walk'
    cabin.visible = false
    if (view === 'outside') flyOutside()
    if (view === 'opened') flyOpened()
    if (view === 'walk') flight = null
  }

  const moveFlight = (seconds) => {
    if (!flight) return
    const ease = 1 - Math.exp(-2.1 * seconds)
    camera.position.lerp(flight.position, ease)
    controls.target.lerp(flight.lookAt, ease)
    if (camera.position.distanceTo(flight.position) < 0.4) flight = null
  }

  const moveWalk = (seconds) => {
    const lastMetre = Math.max(0, walk.length - STOP_BEFORE_END)
    const here = walk.at(now.metres)
    const ahead = walk.at(now.metres + LOOK_AHEAD)
    const inLift = here.type === 'lift'

    const wanted = new Vector3(ahead.x - here.x, (ahead.level - here.level) * STOREY * 0.35, here.z - ahead.z)
    if (Math.hypot(wanted.x, wanted.z) > 0.8) {
      heading.lerp(wanted.normalize(), 1 - Math.exp(-3.2 * seconds)).normalize()
    }
    // The camera first flies down to the start. Walking begins when it gets there.
    const isSettled = camera.position.distanceTo(new Vector3(here.x, here.level * now.storey + EYE_HEIGHT, -here.z)) < 3
    if (isSettled) {
      now.metres = Math.min(lastMetre, now.metres + seconds * (inLift ? LIFT_SPEED : WALK_SPEED))
    }
    const sway = calm ? 0 : Math.sin(now.metres * 1.9) * 0.025
    const eye = new Vector3(here.x, here.level * now.storey + EYE_HEIGHT + sway, -here.z)
    camera.position.lerp(eye, 1 - Math.exp(-(isSettled ? 6 : 2.6) * seconds))
    camera.lookAt(camera.position.clone().add(heading))
    torch.position.copy(camera.position).addScaledVector(heading, 1.5)

    cabin.visible = inLift
    if (inLift) {
      const shaft = walk.at(now.metres)
      const centre = map.places.find((p) => p.x === Math.round(shaft.x) && p.floor === Math.round(shaft.level) &&
        p.id.includes('lift') && Math.abs(p.z - shaft.z) < 6)
      if (centre) cabin.position.set(centre.x, here.level * now.storey, -(centre.z + 3.8))
    }
    const node = now.metres >= lastMetre ? walk.at(walk.length).node : here.node
    if (node !== now.node) {
      now.node = node
      onNode(node)
    }
    return here.type === 'outdoor'
  }

  const applyView = (seconds, isOutdoors) => {
    const goal = VIEWS[now.view]
    const fog = now.view === 'walk' && isOutdoors ? OUTDOOR_WALK_FOG : goal.fog
    const ease = (key, to, speed = 2.4) => { now[key] = MathUtils.damp(now[key], to, speed, seconds) }
    ease('storey', goal.storey)
    ease('open', goal.open)
    ease('width', goal.width)
    ease('fov', goal.fov)
    ease('fog', fog, 1.6)
    scene.fog.density = now.fog
    torch.intensity = MathUtils.damp(torch.intensity, now.view === 'walk' && !isOutdoors ? 4 : 0, 3, seconds)
    if (Math.abs(camera.fov - now.fov) > 0.01) {
      camera.fov = now.fov
      camera.updateProjectionMatrix()
    }
    outdoors.roofSign.visible = now.open < 0.3
    building.materials.roof.opacity = 1 - now.open
    building.materials.concrete.opacity = 1 - now.open * 0.45
    building.floors.forEach(({ group, cut, detail, lids, beds }, floor) => {
      group.position.y = floor * now.storey
      group.visible = now.view !== 'opened' || floor <= topFloor || now.open < 0.5
      cut.scale.y = MathUtils.lerp(1, CUT_WALL_HEIGHT, now.open)
      detail.visible = now.open < 0.35
      lids.visible = now.open < 0.97
      beds.visible = now.view !== 'walk'
    })
  }

  // Phones that cannot keep up get fewer pixels first, then no glow.
  const watchSpeed = (seconds) => {
    slow = { frames: slow.frames + 1, seconds: slow.seconds + seconds }
    if (slow.frames < FRAMES_PER_CHECK) return
    const isSlow = slow.seconds / slow.frames > SLOW_FRAME_SECONDS
    slow = { frames: 0, seconds: 0 }
    if (!isSlow) return
    if (pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.5)
      resize()
    } else {
      bloom.enabled = false
    }
  }

  let previous = performance.now()
  const frame = (timestamp) => {
    const seconds = Math.min(0.1, Math.max(0, (timestamp - previous) / 1000))
    previous = timestamp
    if (!isOnScreen || document.hidden) return
    now.time += seconds
    const isOutdoors = now.view === 'walk' && walk ? moveWalk(seconds) : false
    if (now.view !== 'walk') {
      moveFlight(seconds)
      controls.update(seconds)
    }
    applyView(seconds, isOutdoors)
    outdoors.animate(now.time)
    route.place({
      now: now.time, storey: now.storey, width: now.width, tagSize: camera.aspect < 1 ? 0.034 : 0.03,
      isOverview: now.view !== 'walk',
    })
    composer.render(seconds)
    watchSpeed(seconds)
  }

  controls.addEventListener('start', () => {
    flight = null
    controls.autoRotate = false
  })
  new ResizeObserver(resize).observe(container)
  new IntersectionObserver(([entry]) => { isOnScreen = entry.isIntersecting }).observe(container)
  resize()
  flyOutside()
  camera.position.copy(flight.position).multiplyScalar(1.35)
  controls.target.copy(flight.lookAt)
  renderer.setAnimationLoop(frame)

  /** Shows a route. `names` are the labels for both ends. An empty path closes the building.
   *  Returns true when the view changed. */
  const setRoute = (path, names) => {
    const key = JSON.stringify([path, names])
    if (key === shownRoute) return false
    shownRoute = key
    if (path.length < 2) {
      walk = null
      route.clear()
      setView('outside')
      return true
    }
    const points = walkPoints(map, path)
    walk = createWalk(points)
    topFloor = Math.max(...points.map((p) => Math.ceil(p.level)))
    route.show(points, names)
    setView('opened')
    return true
  }

  /** Walks the route from the given place in the path. */
  const startWalk = (node = 0) => {
    if (!walk) return
    now.metres = walk.metresToNode(node) ?? 0
    now.node = node
    setView('walk')
  }

  return { setRoute, startWalk, showMap: () => setView(walk ? 'opened' : 'outside') }
}
