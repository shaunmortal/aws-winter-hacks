// Turns a route into the points a person really walks through: into the lift, over the stair
// landing, round to the emergency door. `level` is the floor number, 0.5 is a stair landing.
import { linkKey } from './route.js'

export const STOREY = 4.5
export const LIFT_DEPTH = 3.8
export const STAIRS = { near: 3, far: 8, side: 1.1 }
// The way to this door bends, so the walk goes past a point in front of it.
const DOOR_APPROACH = { 'door-emergency': { x: -30, z: -15 } }

const bendsFor = (type, from, to) => {
  if (type === 'lift') {
    const z = from.z + LIFT_DEPTH
    return [{ x: from.x, z, level: from.floor }, { x: to.x, z, level: to.floor }]
  }
  if (type === 'stairs') {
    const side = to.floor > from.floor ? -STAIRS.side : STAIRS.side
    const landing = (from.floor + to.floor) / 2
    return [
      { x: from.x + side, z: from.z + STAIRS.near, level: from.floor },
      { x: from.x + side, z: from.z + STAIRS.far, level: landing },
      { x: from.x - side, z: from.z + STAIRS.far, level: landing },
      { x: from.x - side, z: from.z + STAIRS.near, level: to.floor },
    ]
  }
  const approach = type === 'outdoor' && (DOOR_APPROACH[from.id] ?? DOOR_APPROACH[to.id])
  return approach ? [{ ...approach, level: 0 }] : []
}

/** Points along the route. `node` is the index in `path` that has been reached by then. */
export const walkPoints = ({ places, links }, path) => {
  const placeById = new Map(places.map((p) => [p.id, p]))
  const typeByLink = new Map(links.map((l) => [linkKey(l.a, l.b), l.type]))
  const start = placeById.get(path[0])
  return [
    { x: start.x, z: start.z, level: start.floor, type: null, node: 0 },
    ...path.slice(1).flatMap((id, i) => {
      const [from, to] = [placeById.get(path[i]), placeById.get(id)]
      const type = typeByLink.get(linkKey(path[i], id))
      // Going up two floors, the middle stop is passed inside the lift.
      const staysInLift = type === 'lift' && typeByLink.get(linkKey(id, path[i + 2])) === 'lift'
      const z = to.z + (staysInLift ? LIFT_DEPTH : 0)
      return [
        ...bendsFor(type, from, to).map((point) => ({ ...point, type, node: i })),
        { x: to.x, z, level: to.floor, type, node: i + 1 },
      ]
    }),
  ]
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, (a.level - b.level) * STOREY)

/** Answers "where am I after this many metres?". `reached` is the metres at every point. */
export const createWalk = (points) => {
  const reached = points.reduce((sums, point, i) =>
    (i === 0 ? [0] : [...sums, sums[i - 1] + distance(points[i - 1], point)]), [])
  const length = reached.at(-1)
  const at = (metres) => {
    const wanted = Math.min(Math.max(metres, 0), length)
    const next = Math.max(1, reached.findIndex((sum) => sum >= wanted))
    const [a, b] = [points[next - 1], points[next] ?? points[next - 1]]
    const span = (reached[next] ?? 0) - reached[next - 1]
    const part = span > 0 ? (wanted - reached[next - 1]) / span : 1
    const between = (key) => a[key] + (b[key] - a[key]) * part
    return {
      x: between('x'), z: between('z'), level: between('level'),
      type: b.type, node: part === 1 ? b.node : a.node,
    }
  }
  return { length, reached, at, metresToNode: (node) => reached[points.findIndex((p) => p.node === node)] }
}
