// What does it change to know about a closed lift before you start, and to know the warm way?
// Every trip between two named places is worked out, nothing is sampled. Run: npm run benchmark
//
// The person without the app is taken to be better than any real visitor: they know the whole
// hospital by heart and always walk the shortest way. The only thing they do not know is that the
// lift is closed. So these numbers are the least that the app saves.
import { BUILDING } from '../public/building.js'
import { WALKING_METRES_PER_MINUTE } from '../public/plan.js'
import { closuresOn, findRoute } from '../public/route.js'
import { mean, median, percent, percentile } from './stats.js'

const places = BUILDING.places.filter((p) => !['junction', 'room'].includes(p.kind)).map((p) => p.id)
const trips = places.flatMap((from) => places.filter((to) => to !== from).map((to) => ({ from, to })))
const atShaft = new Map(BUILDING.places.filter((p) => p.shaft).map((p) => [p.id, p.shaft]))

const summary = (metres) => ({
  trips: metres.length, median: median(metres), mean: Math.round(mean(metres)),
  worstTenth: percentile(metres, 0.9), most: Math.max(...metres),
})

/** One lift or stairs is closed: the walk of somebody who finds out at its door, and with the app. */
const closedTrips = ({ stepFree }) => BUILDING.shafts
  .filter(({ type, id }) => !stepFree || (type ?? id).startsWith('lift'))
  .flatMap((shaft) => trips.flatMap(({ from, to }) => {
    const usual = findRoute(BUILDING, from, to, { stepFree })
    if (!closuresOn(BUILDING, usual.path).includes(shaft.id)) return []
    const door = usual.path.find((id) => atShaft.get(id) === shaft.id)
    const closed = new Set([shaft.id])
    const informed = findRoute(BUILDING, from, to, { stepFree, closed })
    const onward = findRoute(BUILDING, door, to, { stepFree, closed })
    if (!informed || !onward) return [{ isCutOff: true }]
    return [{
      informed: informed.metres,
      surprised: findRoute(BUILDING, from, door, { stepFree }).metres + onward.metres,
    }]
  }))

const closures = (options) => {
  const all = closedTrips(options)
  const open = all.filter((trip) => !trip.isCutOff)
  const saved = open.map(({ surprised, informed }) => surprised - informed)
  const helped = saved.filter((metres) => metres > 0)
  return {
    cases: all.length, cutOff: all.length - open.length,
    helpedPercent: percent(helped.length, open.length), savedMetres: summary(helped),
    savedMinutesMost: Math.round((Math.max(...helped) / WALKING_METRES_PER_MINUTE) * 10) / 10,
  }
}

const cold = () => {
  const through = trips
    .map(({ from, to }) => [findRoute(BUILDING, from, to), findRoute(BUILDING, from, to, { warm: true })])
    .filter(([short]) => short.outdoorMetres > 0)
  const better = through.filter(([short, warm]) => warm.outdoorMetres < short.outdoorMetres)
  const share = better.map(([short, warm]) => percent(short.outdoorMetres - warm.outdoorMetres, short.outdoorMetres))
  return {
    trips: trips.length, throughTheColdPercent: percent(through.length, trips.length),
    warmerWayPercent: percent(better.length, through.length),
    coldMetresShortWay: median(better.map(([short]) => short.outdoorMetres)),
    coldMetresWarmWay: median(better.map(([, warm]) => warm.outdoorMetres)),
    lessColdPercent: median(share),
    extraMetres: median(better.map(([short, warm]) => warm.metres - short.metres)),
  }
}

export const routeBenchmark = () => ({
  closedLiftOrStairs: closures({ stepFree: false }),
  closedLiftStepFree: closures({ stepFree: true }),
  cold: cold(),
})

if (import.meta.main) console.log(JSON.stringify(routeBenchmark(), null, 2))
