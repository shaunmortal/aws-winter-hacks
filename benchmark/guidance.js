// How well does the guidance hold up with the sensors of a cheap phone? People with different
// strides walk from the gate to every named place, and the real code of the app (live.js,
// tracker.js) gets only what their phone would feel: steps, some of them missed or counted twice,
// and a direction that shakes and drifts. SIMULATED sensors, real code. Run: npm run benchmark
import { BUILDING } from '../public/building.js'
import { createLive } from '../public/live.js'
import { makePlan, wayFrom } from '../public/plan.js'
import { createLine } from '../public/tracker.js'
import { mean, median, noiseFrom, percent, percentile, randomFrom } from './stats.js'

const OPTIONS = { warm: false, stepFree: false, closed: new Set(), lang: 'en' }
const ARRIVED_METRES = 5 // the app ends this close to the right door, on the right floor
const APP_STRIDE = 0.7 // what the app takes every step for
const PEOPLE = 20
const STEP_MS = 550
const FRAME_MS = 50
const MAX_STEPS = 2000
const WRONG_METRES = 20 // how far somebody walks into a wrong corridor before they give up
/** What a phone gets wrong. The numbers are guesses on the bad side, see benchmark/README.md. */
export const SENSORS = {
  strideSpread: 0.1, // people's strides differ by this share (one standard deviation)
  stepSpread: 0.05, // and every step by this much
  missed: 0.03, doubled: 0.01, // steps not counted, or counted twice
  shakeDegrees: 8, driftDegreesPerStep: 0.5,
}

// live.js runs in a browser. Here the clock and the pictures are made by hand.
let clock = 0
let pictures = []
const setUpBrowser = () => {
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
  Object.assign(globalThis, {
    document: { addEventListener: () => {}, hidden: false },
    requestAnimationFrame: (draw) => { pictures = [...pictures, draw] },
  })
  performance.now = () => clock
}
const passTime = (ms) => {
  for (let gone = 0; gone < ms; gone += FRAME_MS) {
    clock += FRAME_MS
    const now = pictures
    pictures = []
    now.forEach((draw) => draw(clock))
  }
}

const headingAt = (line, metres) => {
  const stretch = line.stretches.find((s) => metres < s.end - 0.01) ?? line.stretches.at(-1)
  return { bearing: stretch.bearing, end: stretch.end }
}

/** A phone: turns what really happens into what the app gets to know. */
const createPhone = (random) => {
  const noise = noiseFrom(random)
  const offset = random() * 360 // where the phone thinks north is
  let drift = 0
  let heading = 0
  return {
    sensors: { heading: () => heading, close: () => {} },
    stepsFelt: () => {
      const luck = random()
      return luck < SENSORS.missed ? 0 : luck > 1 - SENSORS.doubled ? 2 : 1
    },
    point: (real) => {
      drift += noise(SENSORS.driftDegreesPerStep)
      heading = real + offset + drift + noise(SENSORS.shakeDegrees)
    },
  }
}

/** The app plans a new way when it thinks that somebody has left it, as in app.js. */
const planAgain = (live, to, edge) =>
  live.follow(makePlan(BUILDING, { ...OPTIONS, ...wayFrom(BUILDING, edge, { ...OPTIONS, to }), to }).path)

const metresBetween = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** One person walks the whole way correctly, whatever the app says. */
const walkOnce = (path, random) => {
  const line = createLine(BUILDING, path)
  const noise = noiseFrom(random)
  const stride = APP_STRIDE * (1 + noise(SENSORS.strideSpread))
  const phone = createPhone(random)
  const seen = { view: null, wrong: 0, exits: 0, errors: [] }
  const live = createLive(BUILDING, {
    isReady: () => true, onNode: () => {}, onSay: (part) => { if (part === 'wrong') seen.wrong += 1 },
    onExit: (edge) => { seen.exits += 1; planAgain(live, path.at(-1), edge) }, onFrame: (view) => { seen.view = view },
  })
  phone.point(headingAt(line, 0).bearing)
  live.start({ kind: 'real', sensors: phone.sensors, path, node: 0 })
  live.face()
  passTime(STEP_MS)
  let metres = 0
  let steps = 0
  while (metres < line.arrive.at - 0.01 && steps < MAX_STEPS) {
    const { bearing, end } = headingAt(line, metres)
    if (bearing === null) { // in front of a lift: the person rides it, and taps the button
      phone.point(0)
      passTime(STEP_MS)
      for (let tries = 0; !seen.view.isWaiting && tries < 4; tries += 1) { live.steps(1); passTime(STEP_MS) }
      if (!seen.view.isWaiting) break
      live.changeFloor()
      phone.point(180)
      passTime(30_000)
      metres = end
      continue
    }
    phone.point(bearing)
    metres = Math.min(end, metres + stride * (1 + noise(SENSORS.stepSpread)))
    live.steps(phone.stepsFelt())
    passTime(STEP_MS)
    steps += 1
    seen.errors.push(metresBetween(seen.view.spot, line.walk.at(metres)))
  }
  const door = line.walk.at(line.arrive.at)
  const { spot } = seen.view
  live.stop()
  pictures = []
  return {
    metres, errors: seen.errors, errorAtDoor: metresBetween(spot, door), falseAlarms: seen.wrong,
    hasArrived: metres >= line.arrive.at - 0.01 && spot.level === door.level && metresBetween(spot, door) <= ARRIVED_METRES,
  }
}

/** Somebody walks past the turn into a wrong corridor: how far until the app says so? */
const missTurn = (path, turn, random) => {
  const line = createLine(BUILDING, path)
  const phone = createPhone(random)
  const last = line.stretches.find(({ end }) => end > turn.at - 0.01)
  const cameByLift = last.bearing === null
  const before = last.bearing ?? 180 // people come out of lifts facing south
  const first = cameByLift ? last.node : Math.max(0, line.walk.at(turn.at).node - 1)
  let toldAt = null
  let wrongMetres = 0
  const live = createLive(BUILDING, {
    isReady: () => true, onNode: () => {}, onFrame: () => {}, onExit: () => { toldAt ??= wrongMetres },
    onSay: (part) => { if (part === 'wrong') toldAt ??= wrongMetres },
  })
  phone.point(cameByLift ? 0 : before)
  live.start({ kind: 'real', sensors: phone.sensors, path, node: first })
  live.face()
  passTime(STEP_MS)
  if (cameByLift) {
    live.changeFloor()
    phone.point(before)
    passTime(30_000)
  }
  const start = cameByLift ? turn.at : line.walk.metresToNode(first)
  for (let gone = start; gone < turn.at - APP_STRIDE / 2; gone += APP_STRIDE) {
    phone.point(before)
    live.steps(1)
    passTime(STEP_MS)
  }
  toldAt = null
  const wrongWay = before + (turn.kind === 'left' ? 90 : -90) // the opposite side
  while (toldAt === null && wrongMetres < WRONG_METRES) {
    phone.point(wrongWay)
    wrongMetres += APP_STRIDE
    live.steps(phone.stepsFelt())
    passTime(STEP_MS)
  }
  live.stop()
  pictures = []
  return toldAt
}

export const guidanceBenchmark = () => {
  setUpBrowser()
  const random = randomFrom(20261220)
  const goals = BUILDING.places.filter((p) => !['junction', 'room', 'gate'].includes(p.kind)).map((p) => p.id)
  const paths = goals.map((to) => makePlan(BUILDING, { ...OPTIONS, from: 'main-gate', to }).path)
  const walks = paths.flatMap((path) => Array.from({ length: PEOPLE }, () => walkOnce(path, random)))
  const errors = walks.flatMap((walk) => walk.errors)
  const kilometres = walks.reduce((sum, { metres }) => sum + metres, 0) / 1000
  const turns = paths.flatMap((path) => createLine(BUILDING, path).turns
    .filter(({ kind }) => kind === 'left' || kind === 'right')
    .map((turn) => missTurn(path, turn, random)))
  const told = turns.filter((metres) => metres !== null)
  return {
    walks: walks.length, kilometres: Math.round(kilometres),
    arrivedPercent: percent(walks.filter((walk) => walk.hasArrived).length, walks.length),
    errorMetres: {
      median: Math.round(median(errors) * 10) / 10, mean: Math.round(mean(errors) * 10) / 10,
      worstTwentieth: Math.round(percentile(errors, 0.95) * 10) / 10,
      atDoorMedian: Math.round(median(walks.map((w) => w.errorAtDoor)) * 10) / 10,
    },
    falseAlarmsPerKilometre: Math.round((walks.reduce((sum, w) => sum + w.falseAlarms, 0) / kilometres) * 100) / 100,
    wrongTurns: {
      tried: turns.length, noticedPercent: percent(told.length, turns.length),
      medianMetres: Math.round(median(told) * 10) / 10, mostMetres: Math.round(Math.max(...told) * 10) / 10,
    },
  }
}

if (import.meta.main) console.log(JSON.stringify(guidanceBenchmark(), null, 2))
