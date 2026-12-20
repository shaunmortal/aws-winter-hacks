// Live guidance: keeps track of the person, tells the 3D view and the map where that is, and says
// what to do. The person is moved by the steps and turns of the phone ('real'), by buttons and
// arrow keys on a device without sensors ('pad'), or all by itself to show the way ('demo').
import {
  bearingAt, cornerAhead, createLine, edgeOf, endOfShaft, findExit, guideFor, isAtShaft, learnStride, moveTo, putAt,
  standAt, takeStep, turnOf,
} from './tracker.js'

const STEP_METRES = 0.7 // until the first corner shows how long somebody's steps are
export const SPEED = { demo: 6.5, pad: 4, shaft: 2.4 } // metres per second
const QUARTER = 90
const DRIFT_PER_STEP = 0.12 // how fast the heading is pulled straight along a corridor
const WRONG_AFTER_MS = 900 // a short look to the side is not a wrong turn
const REPEAT_WRONG_MS = 6000
const MOST_WARNINGS = 3 // for somebody who does not move, they may be sitting in a waiting area
const SETTLE_MS = 1500 // facing the right way this long ends a warning
const SOON_METRES = 10
const NOW_METRES = 2.5
const NOTHING_SAID = { id: '', ms: 0, times: 0 }
const VIBRATE = { wrong: [220, 90, 220], now: 90, arrive: [50, 80, 50, 80, 130] } // one signal for each part that is said

/** What has to be said now, as { id, part }. The same id is not said twice. */
export const announcementFor = ({ kind, at, metres, wrong }) => {
  if (wrong) return { id: 'wrong', part: 'wrong' }
  if (kind === 'arrive' && metres === 0) return { id: 'arrive', part: 'arrive' }
  const part = metres <= NOW_METRES && kind !== 'arrive' ? 'now' : metres <= SOON_METRES ? 'soon' : 'far'
  return { id: `${part}-${kind}-${at}`, part }
}

/**
 * onFrame(view): called for every picture. onNode(node): a place of the path has been reached.
 * onExit(edge): the person has left the way. onSay(part, guide): something has to be said.
 * isReady(): false while the camera is still flying to the start. `snap`: see turnsEarly in tracker.js.
 */
export const createLive = (building, { onFrame, onNode, onExit, onSay, isReady, snap }) => {
  const lineOf = (path) => ({ ...createLine(building, path), snap })
  let me = null
  let drive = null
  let node = 0
  let said = NOTHING_SAID
  let wrongSince = null
  let rightSince = null
  let stepMetres = STEP_METRES
  let previous = 0
  let screenLock = null

  const headingNow = () => {
    if (drive.kind === 'demo' || !drive.isFacing) return null
    return (drive.kind === 'real' ? drive.sensors.heading() : 0) + drive.offset
  }

  const walk = (stride) => {
    const heading = headingNow()
    if (heading === null || drive.rideTo !== null || hasArrived()) return
    said = { ...said, times: 0 }
    const stepped = takeStep(me, heading, stride)
    const exit = findExit(building, stepped)
    me = exit ? stepped : cornerAhead(stepped) ?? stepped
    if (drive.kind === 'real') stepMetres = learnStride(stepMetres, me.lesson)
    const off = turnOf(heading, bearingAt(me))
    if (isAtShaft(me) && drive.kind === 'pad') {
      drive.offset = bearingAt(me) // turns to the lift
      drive.isWalking = false // the button goes away under the finger, so it cannot be let go
    }
    if (!isAtShaft(me) && Math.abs(off) < 45) drive.offset += off * DRIFT_PER_STEP * (stride / STEP_METRES)
    if (!exit) return
    me = { ...me, exit }
    onExit(exit)
  }

  const hasArrived = () => {
    const { kind, metres } = guideFor(me)
    return kind === 'arrive' && metres === 0
  }

  const ride = (seconds) => {
    me = standAt(me.line, Math.min(drive.rideTo, me.metres + SPEED.shaft * seconds))
    if (me.metres >= drive.rideTo - 0.01) drive.rideTo = null
  }

  const move = (seconds) => {
    if (drive.rideTo !== null) return ride(seconds)
    if (drive.kind === 'pad' && drive.isWalking) return walk(SPEED.pad * seconds)
    if (drive.kind !== 'demo' || !isReady() || hasArrived()) return
    if (isAtShaft(me)) drive.rideTo = endOfShaft(me)
    else me = standAt(me.line, Math.min(me.line.arrive.at, me.metres + SPEED.demo * seconds))
  }

  const speak = (guide, ms) => {
    const { id, part } = announcementFor(guide)
    const isRepeat = part === 'wrong' && ms - said.ms > REPEAT_WRONG_MS && said.times < MOST_WARNINGS
    if (id === said.id && !isRepeat) return
    if (said.id === 'wrong' && part !== 'wrong' && (rightSince === null || ms - rightSince < SETTLE_MS)) return
    said = { id, ms, times: id === said.id ? said.times + 1 : 1 }
    if (VIBRATE[part]) navigator.vibrate?.(VIBRATE[part])
    onSay(part, guide)
  }

  const frame = (ms) => {
    if (!me) return
    requestAnimationFrame(frame)
    const seconds = Math.min(0.1, Math.max(0, (ms - previous) / 1000))
    previous = ms
    move(seconds)
    if (!me) return // the way has ended meanwhile
    const seen = guideFor(me, headingNow())
    wrongSince = seen.wrong ? wrongSince ?? ms : null
    rightSince = seen.wrong ? null : rightSince ?? ms
    const guide = { ...seen, wrong: wrongSince !== null && ms - wrongSince > WRONG_AFTER_MS ? seen.wrong : null }
    const spot = me.line.walk.at(me.metres)
    const nodeNow = guide.kind === 'arrive' && guide.metres === 0 ? me.line.path.length - 1 : spot.node
    if (nodeNow !== node) {
      if (hasArrived()) letScreenSleep()
      node = nodeNow
      onNode(node)
    }
    if (drive.isFacing || drive.kind === 'demo') speak(guide, ms)
    onFrame({
      spot, guide, metres: me.metres, path: me.line.path, kind: drive.kind, isFacing: drive.isFacing,
      heading: drive.rideTo === null ? headingNow() : null, bearing: headingNow() ?? bearingAt(me),
      isRiding: drive.rideTo !== null, isWaiting: drive.kind !== 'demo' && isAtShaft(me) && drive.rideTo === null,
    })
  }

  const face = () => {
    const now = drive.kind === 'real' ? drive.sensors.heading() : 0
    drive = { ...drive, isFacing: true, offset: bearingAt(me) - now }
  }

  const letScreenSleep = () => {
    screenLock?.release()
    screenLock = null
  }

  // The browser drops the lock whenever the page is hidden, so it is asked for again.
  const keepScreenOn = async () => {
    if (!me || document.hidden || hasArrived()) return
    try {
      letScreenSleep()
      screenLock = await navigator.wakeLock?.request('screen') ?? null
      if (!me) letScreenSleep()
    } catch (error) {
      console.warn('The screen may go dark:', error.message)
    }
  }
  document.addEventListener('visibilitychange', keepScreenOn)

  const stop = () => {
    drive?.sensors?.close()
    letScreenSleep()
    me = null
    drive = null
  }

  const jumpTo = (wanted) => {
    me = standAt(me.line, me.line.walk.metresToNode(wanted))
    drive.rideTo = null
    if (drive.kind === 'pad') face()
  }

  return {
    start: ({ kind, sensors = null, path, node: first }) => {
      stop()
      const line = lineOf(path)
      me = standAt(line, line.walk.metresToNode(first))
      drive = { kind, sensors, offset: 0, isFacing: false, isWalking: false, rideTo: null }
      if (kind === 'pad') face()
      node = first
      said = NOTHING_SAID
      wrongSince = null
      rightSince = null
      previous = performance.now()
      keepScreenOn()
      requestAnimationFrame(frame)
    },
    stop,
    /** The person looks along the way now, so from here on the phone knows every direction. */
    face,
    /** The person has taken the lift or the stairs to the floor the guide named. */
    changeFloor: () => {
      if (!isAtShaft(me)) return // a second tap
      // On a phone the person is upstairs already when they tap, and walks on at once.
      if (drive.kind === 'real') me = standAt(me.line, endOfShaft(me))
      else drive.rideTo = endOfShaft(me)
      if (drive.kind === 'pad') drive.offset = 180 // people come out of lifts facing south
    },
    /** The person has read on a door where they are. False: it is not on the way, plan a new one. */
    putAt: (id) => {
      me = putAt(me, id)
      if (drive.kind === 'real') stepMetres = learnStride(stepMetres, me.lesson)
      drive.rideTo = null
      if (drive.kind === 'pad' && !me.exit) face()
      said = NOTHING_SAID
      keepScreenOn()
      return !me.exit
    },
    spot: () => (me ? me.line.walk.at(me.metres) : null),
    steps: (count) => { if (me) walk(count * stepMetres) },
    setWalking: (isWalking) => { if (drive) drive.isWalking = isWalking },
    turn: (side) => { if (drive) drive.offset += side === 'left' ? -QUARTER : QUARTER },
    jumpTo,
    isFacing: () => drive.isFacing,
    hasArrived: () => me !== null && hasArrived(),
    edge: () => (me ? me.exit ?? edgeOf(me) : null),
    /** The way has changed, the person stands where they stood. */
    follow: (path) => {
      if (!me || path.join() === me.line.path.join()) return
      me = moveTo(lineOf(path), me.exit ?? edgeOf(me))
      drive.rideTo = null
      node = me.line.walk.at(me.metres).node
      said = NOTHING_SAID
    },
  }
}
