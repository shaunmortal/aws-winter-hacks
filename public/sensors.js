// What the phone feels: every step, and where it points.
const RADIANS = Math.PI / 180
const FAST_SECONDS = 0.06 // smooths the shaking of the hand
const SLOW_SECONDS = 0.6 // what is left is gravity
// How hard a step shakes the phone, in m/s2, measured against gravity.
// Phones and people differ: lower UP when steps are missed, raise it when standing still counts.
const UP = 0.7
const DOWN = -0.4
const STEP_MS = { min: 300, max: 1200 }
const FIRST_SIGNAL_MS = 1500

/** Degrees clockwise, for a phone that lies flat, stands upright or anything between. */
export const headingOf = ({ alpha, beta, gamma }) => {
  const [a, b, c] = [alpha, beta, gamma].map((degrees) => degrees * RADIANS)
  // The top edge of the phone plus the way its camera looks: together they always point ahead.
  const east = -Math.sin(a) * Math.cos(b) - Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c)
  const north = Math.cos(a) * Math.cos(b) - Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c)
  return (Math.atan2(east, north) / RADIANS + 360) % 360
}

/**
 * Returns a function that takes the strength of every movement (m/s2, with gravity) and its time,
 * and gives the number of new steps. One shake alone is no step: the first one counts when a
 * second one follows.
 */
export const createStepCounter = () => {
  let fast = null
  let slow = null
  let last = { sample: 0, peak: -Infinity }
  let isLow = false
  let isWalking = false
  return (strength, ms) => {
    const seconds = Math.min(0.1, (ms - last.sample) / 1000)
    last = { ...last, sample: ms }
    fast = fast === null ? strength : fast + (strength - fast) * (1 - Math.exp(-seconds / FAST_SECONDS))
    slow = slow === null ? strength : slow + (strength - slow) * (1 - Math.exp(-seconds / SLOW_SECONDS))
    const shake = fast - slow
    if (shake < DOWN) isLow = true
    const since = ms - last.peak
    if (since > STEP_MS.max) isWalking = false
    if (!isLow || shake < UP || since < STEP_MS.min) return 0
    isLow = false
    last = { ...last, peak: ms }
    if (since > STEP_MS.max) return 0
    const steps = isWalking ? 1 : 2
    isWalking = true
    return steps
  }
}

/**
 * Call it from a tap: iPhones ask for permission. Gives { heading(), close() }, or null when the
 * device has no such sensors or they were refused.
 */
export const openSensors = async (onSteps) => {
  const kinds = [globalThis.DeviceMotionEvent, globalThis.DeviceOrientationEvent]
  if (kinds.some((kind) => !kind)) return null
  const answers = await Promise.all(kinds.map((kind) => kind.requestPermission?.() ?? 'granted'))
  if (answers.some((answer) => answer !== 'granted')) return null

  const countSteps = createStepCounter()
  let heading = null
  let hasMoved = false
  const onMotion = ({ accelerationIncludingGravity: pull }) => {
    if (pull?.x == null) return
    hasMoved = true
    const steps = countSteps(Math.hypot(pull.x, pull.y, pull.z), performance.now())
    if (steps > 0) onSteps(steps)
  }
  const onTurn = (event) => { if (event.alpha !== null) heading = headingOf(event) }
  addEventListener('devicemotion', onMotion)
  addEventListener('deviceorientation', onTurn)
  const close = () => {
    removeEventListener('devicemotion', onMotion)
    removeEventListener('deviceorientation', onTurn)
  }
  const giveUpAt = performance.now() + FIRST_SIGNAL_MS
  while (heading === null || !hasMoved) {
    if (performance.now() > giveUpAt) {
      close()
      return null
    }
    await new Promise((resolve) => { setTimeout(resolve, 50) })
  }
  return { heading: () => heading, close }
}
