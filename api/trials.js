// The test with real people: everybody looks for one room with the signs alone and for another one
// with the app, in the same 3D hospital. Only what is needed for the comparison is kept.
import { LOST_ANSWERS, MAX_SECONDS, TRIAL_PLACES } from '../public/trial-rules.js'

export const FEWEST_PEOPLE = 5 // fewer say nothing
const MODES = ['signs', 'app']
const FEWEST = { seconds: 25, metres: 95 } // the shorter way is 110 m at 4 m a second
const FASTEST = 4.4 // metres per second, a little more than the walk allows
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const isBetween = (value, min, max) => Number.isFinite(value) && value >= min && value <= max

const isWalk = ({ mode, to, seconds, metres, isFound } = {}) =>
  MODES.includes(mode) && TRIAL_PLACES.includes(to) && typeof isFound === 'boolean' &&
  isBetween(seconds, isFound ? FEWEST.seconds : 0, MAX_SECONDS) &&
  isBetween(metres, isFound ? FEWEST.metres : 0, seconds * FASTEST + 10)

/** The trial without anything that does not belong in it, or null. */
export const readTrial = ({ id, lang, device, lost, walks } = {}) => {
  const isComplete = UUID.test(id) && ['hi', 'en'].includes(lang) && ['keys', 'touch'].includes(device) &&
    LOST_ANSWERS.includes(lost) && Array.isArray(walks) && walks.length === 2 && walks.every(isWalk) &&
    walks[0].mode !== walks[1].mode && walks[0].to !== walks[1].to
  if (!isComplete) return null
  return {
    id, lang, device, lost,
    walks: walks.map(({ mode, to, seconds, metres, isFound }) =>
      ({ mode, to, seconds: Math.round(seconds), metres: Math.round(metres), isFound })),
  }
}

const median = (numbers) => {
  const sorted = numbers.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

const walkOf = ({ walks }, mode) => walks.find((walk) => walk.mode === mode)
// Somebody who gave up has needed at least the whole time.
const secondsOf = ({ isFound, seconds }) => (isFound ? seconds : MAX_SECONDS)

const summaryOf = (walks) => ({
  medianSeconds: median(walks.map(secondsOf)),
  medianMetres: median(walks.map(({ metres }) => metres)),
  found: walks.filter(({ isFound }) => isFound).length,
})

export const summarize = (trials) => {
  if (trials.length < FEWEST_PEOPLE) return { people: trials.length, walks: null, lost: null }
  const [signs, app] = MODES.map((mode) => trials.map((trial) => walkOf(trial, mode)))
  return {
    people: trials.length,
    walks: {
      signs: summaryOf(signs), app: summaryOf(app),
      fasterWithApp: signs.filter((walk, i) => secondsOf(app[i]) < secondsOf(walk)).length,
    },
    lost: Object.fromEntries(LOST_ANSWERS.map((answer) => [answer, trials.filter(({ lost }) => lost === answer).length])),
  }
}
