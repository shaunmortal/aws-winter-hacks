// Works out everything about the chosen trip: both ways, the steps and what was avoided.
import { directions } from './directions.js'
import { closuresOn, explore, findRoute } from './route.js'

const WALKING_METRES_PER_MINUTE = 50
export const minutesFor = (metres) => Math.max(1, Math.ceil(metres / WALKING_METRES_PER_MINUTE))

const NO_PLAN = { ways: null, path: [], steps: [], avoided: [], extraMetres: 0 }

/** `closed` is a set of ids of lifts, stairs and links. */
export const makePlan = (building, { from, cameFrom = null, to, warm, stepFree, closed, lang }) => {
  if (!to) return NO_PLAN
  const options = { stepFree, closed }
  const usual = findRoute(building, from, to, { stepFree, warm })
  const avoided = usual ? closuresOn(building, usual.path).filter((id) => closed.has(id)) : []
  const [warmWay, shortWay] = [true, false].map((isWarm) => findRoute(building, from, to, { ...options, warm: isWarm }))
  if (!shortWay) return { ...NO_PLAN, avoided }
  const chosen = warm ? warmWay : shortWay
  return {
    ways: { warm: warmWay, short: shortWay }, path: chosen.path,
    steps: directions(building, chosen.path, lang, cameFrom),
    avoided, extraMetres: chosen.metres - usual.metres,
  }
}

/** Walking distance from one place to every other one, as a function of the place id. */
export const distancesFrom = (building, { from, stepFree, closed }) => {
  const reached = explore(building, from, { stepFree, closed })
  return (id) => Math.round(reached.get(id)?.metres ?? Infinity)
}

/** Where in the path the walk to the given step begins. */
export const nodeBeforeStep = ({ path, steps }, step) => (step === steps.length - 1
  ? path.length - 1
  : Math.max(0, path.indexOf(steps[step - 1]?.placeId)))
