// Works out everything about the chosen trip: both ways, the steps and what was avoided.
import { directions } from './directions.js'
import { closuresOn, explore, findRoute } from './route.js'

export const WALKING_METRES_PER_MINUTE = 50
export const minutesFor = (metres) => Math.max(1, Math.ceil(metres / WALKING_METRES_PER_MINUTE))

const NO_PLAN = { ways: null, path: [], steps: [], avoided: [], extraMetres: 0 }

/** `closed` is a set of ids of lifts, stairs and links. `through` is the place that somebody who
 *  has just left `from` is walking to, so every way goes on from there. */
export const makePlan = (building, { from, through = null, cameFrom = null, to, warm, stepFree, closed, lang }) => {
  if (!to) return NO_PLAN
  const start = through ?? from
  const options = { stepFree, closed }
  const usual = findRoute(building, start, to, { stepFree, warm })
  const avoided = usual ? closuresOn(building, usual.path).filter((id) => closed.has(id)) : []
  const [warmWay, shortWay] = [true, false].map((isWarm) => findRoute(building, start, to, { ...options, warm: isWarm }))
  if (!shortWay) {
    // Reports can be wrong or a joke, so people still see the usual way, with a warning.
    return usual
      ? { ...makePlan(building, { from, through, cameFrom, to, warm, stepFree, closed: new Set(), lang }), avoided, isBlocked: true }
      : NO_PLAN
  }
  const chosen = warm ? warmWay : shortWay
  const path = through ? [from, ...chosen.path] : chosen.path
  return {
    ways: { warm: warmWay, short: shortWay }, path,
    steps: directions(building, path, lang, cameFrom),
    avoided, extraMetres: chosen.metres - usual.metres,
  }
}

/** Walking distance from one place to every other one, as a function of the place id. */
export const distancesFrom = (building, { from, stepFree, closed }) => {
  const reached = explore(building, from, { stepFree, closed })
  return (id) => Math.round(reached.get(id)?.metres ?? Infinity)
}

/** Where a way begins for somebody between two places: at the one ahead when the best way turns
 *  round there, else at the one behind. */
export const wayFrom = (building, { at, next }, { to, warm, stepFree, closed }) => {
  const route = findRoute(building, next, to, { warm, stepFree, closed })
  return route && route.path[1] !== at
    ? { from: at, through: next, cameFrom: null }
    : { from: next, through: null, cameFrom: at }
}

/** Where in the path the walk to the given step begins. */
export const nodeBeforeStep = ({ path, steps }, step) => (step === steps.length - 1
  ? path.length - 1
  : Math.max(0, path.indexOf(steps[step - 1]?.placeId)))
