// Walking wherever one likes, without any guidance: for the test that compares the app with the
// signs on the walls. Directions are degrees on the map, 0 is north. Every function gives a new walker.
import { turnOf } from './tracker.js'
import { createWalk, walkPoints } from './walk-path.js'

const AHEAD_DEGREES = 50
export const CORNER_METRES = 3 // this close to a corner, a turn means the corner
const NORTH = 0
const SOUTH = 180 // people come out of lifts and stairs facing south

const isAlong = (heading, bearing) => Math.abs(turnOf(bearing, heading)) <= AHEAD_DEGREES

const placesOf = new WeakMap()
const placeIn = (building, id) => {
  if (!placesOf.has(building)) placesOf.set(building, new Map(building.places.map((p) => [p.id, p])))
  return placesOf.get(building).get(id)
}

const bearingOf = (building, a, b) => {
  const [from, to] = [placeIn(building, a), placeIn(building, b)]
  return (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI
}

const waysFrom = (building, id) => building.links
  .filter((link) => !link.shaft && (link.a === id || link.b === id))
  .map((link) => (link.a === id ? link.b : link.a))
  .map((next) => ({ next, bearing: bearingOf(building, id, next) }))

// The places one after the other that somebody passes who walks straight on.
const straightOn = (building, start, heading) => {
  const path = [start]
  let bearing = heading
  for (;;) {
    const [best] = waysFrom(building, path.at(-1))
      .filter((way) => isAlong(bearing, way.bearing) && !path.includes(way.next))
      .sort((a, b) => Math.abs(turnOf(bearing, a.bearing)) - Math.abs(turnOf(bearing, b.bearing)))
    if (!best) return path
    path.push(best.next)
    bearing = best.bearing
  }
}

const onPath = (building, path, metres, heading) => ({
  building, path, metres, heading, walk: createWalk(walkPoints(building, path)), isBlocked: false, isRiding: false,
})

export const standAtPlace = (building, id, heading) => {
  const path = straightOn(building, id, heading)
  if (path.length > 1) return onPath(building, path, 0, heading)
  // Facing a wall: the walker stands on any way that starts here, and cannot go on.
  const [{ next }] = waysFrom(building, id)
  return { ...onPath(building, [id, next], 0, heading), isBlocked: true }
}

export const spotOf = ({ walk, metres }) => walk.at(metres)

// The place behind and the one ahead on the path, and the metres from the first one.
const edgeOf = ({ path, walk, metres }) => {
  const node = Math.min(walk.at(metres).node, path.length - 2)
  const start = walk.metresToNode(node)
  return { behind: path[node], ahead: path[node + 1], gone: metres - start, left: walk.metresToNode(node + 1) - metres }
}

/** Turns on the spot: 90 to the right, -90 to the left. */
export const turnBy = (me, degrees) => {
  if (me.isRiding) return me
  const { building } = me
  const heading = (((me.heading + degrees) % 360) + 360) % 360
  const { behind, ahead, gone, left } = edgeOf(me)
  const along = bearingOf(building, behind, ahead)
  const [corner, away] = gone <= left ? [behind, gone] : [ahead, left]
  if (away <= CORNER_METRES) {
    const path = straightOn(building, corner, heading)
    const keepsWalking = isAlong(heading, along) || isAlong(heading, along + 180)
    if (path.length > 1 && (!keepsWalking || away < 0.01)) return onPath(building, path, 0, heading)
  }
  if (isAlong(heading, along)) return { ...me, heading, isBlocked: left < 0.01 }
  if (isAlong(heading, along + 180) && gone > 0.01) {
    return onPath(building, [ahead, ...straightOn(building, behind, heading)], left, heading)
  }
  return { ...me, heading, isBlocked: true }
}

/** So many metres straight on, or through the lift or the stairs somebody is in. */
export const walkOn = (me, metres) => {
  if (me.isBlocked) return me
  const gone = Math.min(me.metres + metres, me.walk.length)
  if (!me.isRiding || gone < me.walk.length - 0.01) return { ...me, metres: gone }
  return standAtPlace(me.building, me.path.at(-1), SOUTH)
}

// The same lift or stairs on all floors, lowest first, or null.
const shaftStops = (me) => {
  if (me.isRiding || !isAlong(me.heading, NORTH)) return null
  const { behind, ahead, gone, left } = edgeOf(me)
  const [near, away] = gone <= left ? [behind, gone] : [ahead, left]
  const { shaft } = placeIn(me.building, near)
  if (!shaft || away > CORNER_METRES) return null
  return { near, stops: me.building.places.filter((p) => p.shaft === shaft).toSorted((a, b) => a.floor - b.floor) }
}

/** The floors to choose from when somebody stands in front of a lift or stairs and looks at it. */
export const floorsAt = (me) => shaftStops(me)?.stops.map(({ floor }) => floor) ?? null

export const ride = (me, floor) => {
  const { near, stops } = shaftStops(me)
  const here = stops.findIndex(({ id }) => id === near)
  const there = stops.findIndex((stop) => stop.floor === floor)
  if (there === here) return me
  const path = (there > here ? stops.slice(here, there + 1) : stops.slice(there, here + 1).toReversed()).map(({ id }) => id)
  return { ...onPath(me.building, path, 0, NORTH), isRiding: true }
}
