// One timed walk of the test: with the signs alone, or with the guidance of the app. Both use the
// same hospital, buttons and speed, and end at the same spot in front of the door.
import { BUILDING } from './building.js'
import { CORNER_METRES, floorsAt, ride, spotOf, standAtPlace, turnBy, walkOn } from './free-walk.js'
import { createLive, SPEED } from './live.js'
import { makePlan, wayFrom } from './plan.js'

const START = 'main-gate'
const AT_DOOR_METRES = 1.5
const LONGEST_FRAME_METRES = 8 // more than this is a jump, not a walk
const LONGEST_FRAME_SECONDS = 0.1 // nobody is moved further in one picture, see live.js
const OPTIONS = { warm: false, stepFree: false, closed: new Set() }

const isInShaft = ({ type }) => type === 'lift' || type === 'stairs'

/** The spot in the corridor in front of a room. */
const doorOf = (id) => {
  const link = BUILDING.links.find(({ a, b }) => a === id || b === id)
  return BUILDING.places.find((p) => p.id === (link.a === id ? link.b : link.a))
}

/** Walks without any help. onFrame(view) as in live.js, with `floors` to choose from at a lift. */
export const createSignsWalk = ({ onFrame }) => {
  let me = standAtPlace(BUILDING, START, 0)
  let isWalking = false
  let isOn = true
  let previous = performance.now()
  const frame = (ms) => {
    if (!isOn) return
    requestAnimationFrame(frame)
    const seconds = Math.min(0.1, Math.max(0, (ms - previous) / 1000))
    previous = ms
    if (me.isRiding) me = walkOn(me, SPEED.shaft * seconds)
    else if (isWalking) me = walkOn(me, SPEED.pad * seconds)
    onFrame({
      spot: spotOf(me), metres: me.metres, path: me.path, bearing: me.heading,
      heading: me.isRiding ? null : me.heading, isRiding: me.isRiding, floors: floorsAt(me),
    })
  }
  requestAnimationFrame(frame)
  return {
    stop: () => { isOn = false },
    setWalking: (wanted) => { isWalking = wanted },
    turn: (side) => { me = turnBy(me, side === 'left' ? -90 : 90) },
    goToFloor: (floor) => {
      isWalking = false
      if (floorsAt(me)) me = ride(me, floor)
    },
  }
}

/** Walks with the app. onWay(path) when there is a new way. */
export const createAppWalk = ({ to, lang, onFrame, onWay }) => {
  const pathOf = (way) => makePlan(BUILDING, { ...OPTIONS, ...way, to, lang }).path
  const live = createLive(BUILDING, {
    isReady: () => true,
    snap: CORNER_METRES, // turns are as exact as in the other walk, so neither can cut a corner
    onNode: () => {},
    onSay: () => {},
    onExit: (edge) => {
      const path = pathOf(wayFrom(BUILDING, edge, { ...OPTIONS, to }))
      onWay(path)
      live.follow(path)
    },
    onFrame,
  })
  const path = pathOf({ from: START })
  onWay(path)
  live.start({ kind: 'pad', path, node: 0 })
  return {
    stop: live.stop, setWalking: live.setWalking, turn: live.turn, goToFloor: live.changeFloor,
  }
}

/**
 * Measures a walk: call it with every view. Gives { seconds, metres, isThere }. A slow device moves
 * people less far, so the clock waits for it in the same way and the two walks stay comparable.
 */
export const createMeter = (to) => {
  const door = doorOf(to)
  let last = null
  let metres = 0
  let seconds = 0
  let hasBegun = false
  let previous = performance.now()
  return {
    /** The clock starts with the first step or turn. */
    begin: () => { hasBegun = true },
    read: ({ spot }) => {
      const gone = last ? Math.hypot(spot.x - last.x, spot.z - last.z) : 0
      if (!isInShaft(spot) && gone < LONGEST_FRAME_METRES) metres += gone
      last = spot
      const now = performance.now()
      if (hasBegun) seconds += Math.min(LONGEST_FRAME_SECONDS, (now - previous) / 1000)
      previous = now
      const isThere = Math.hypot(spot.x - door.x, spot.z - door.z) <= AT_DOOR_METRES && spot.level === door.floor
      return { metres, isThere, seconds }
    },
  }
}
