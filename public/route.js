// One outdoor metre on a cold night counts as this many indoor metres on a warm route.
const OUTDOOR_COLD_FACTOR = 5
// Of two equally short ways, the one through the building.
const OUTDOOR_FACTOR = 1.0001
// Walking distance that one floor is worth.
const FLOOR_CHANGE_METRES = { stairs: 15, lift: 12 }

export const linkKey = (a, b) => [a, b].sort().join('|')

const makeGraph = ({ places, links }) => {
  const placeById = new Map(places.map((p) => [p.id, p]))
  const ways = new Map(places.map((p) => [p.id, []]))
  links.forEach(({ a, b, type, shaft }) => {
    const [from, to] = [placeById.get(a), placeById.get(b)]
    const metres = FLOOR_CHANGE_METRES[type] ?? Math.hypot(from.x - to.x, from.z - to.z)
    const way = { type, metres, shaft, key: linkKey(a, b) }
    ways.get(a).push({ ...way, next: b })
    ways.get(b).push({ ...way, next: a })
  })
  return ways
}

const graphs = new WeakMap()
const graphOf = (building) => {
  if (!graphs.has(building)) graphs.set(building, makeGraph(building))
  return graphs.get(building)
}

const isUsable = ({ type, shaft, key }, { stepFree, closed }) =>
  !(stepFree && type === 'stairs') && !closed?.has(key) && !closed?.has(shaft)

const extend = (here, id, { metres, type }, warm) => {
  const outdoor = type === 'outdoor'
  return {
    cost: here.cost + metres * (outdoor ? (warm ? OUTDOOR_COLD_FACTOR : OUTDOOR_FACTOR) : 1),
    metres: here.metres + metres,
    outdoorMetres: here.outdoorMetres + (outdoor ? metres : 0),
    previous: id,
  }
}

/**
 * Dijkstra from one place to all others: Map of id to { cost, metres, outdoorMetres, previous }.
 * `closed` is a set of link keys and lift or stairs ids.
 */
export function explore(building, from, options = {}) {
  const ways = graphOf(building)
  if (!ways.has(from)) throw new Error(`Unknown place: ${from}`)
  const done = new Map()
  // ponytail: linear scan of the open places. Corridors keep them few, use a heap for a city map.
  const open = new Map([[from, { cost: 0, metres: 0, outdoorMetres: 0, previous: null }]])
  while (open.size > 0) {
    let id = null
    for (const [other, { cost }] of open) if (id === null || cost < open.get(id).cost) id = other
    const here = open.get(id)
    open.delete(id)
    done.set(id, here)
    for (const way of ways.get(id)) {
      if (done.has(way.next) || !isUsable(way, options)) continue
      const candidate = extend(here, id, way, options.warm)
      if (candidate.cost < (open.get(way.next)?.cost ?? Infinity)) open.set(way.next, candidate)
    }
  }
  return done
}

/** The best way as { path, metres, outdoorMetres }, or null when there is none. */
export function findRoute(building, from, to, options = {}) {
  if (!graphOf(building).has(to)) throw new Error(`Unknown place: ${to}`)
  const reached = explore(building, from, options)
  const end = reached.get(to)
  if (!end) return null
  const path = []
  for (let id = to; id !== null; id = reached.get(id).previous) path.unshift(id)
  return { path, metres: Math.round(end.metres), outdoorMetres: Math.round(end.outdoorMetres) }
}

/** Ids of the lifts, stairs and links that a path uses, in walking order. */
export const closuresOn = (building, path) => {
  const ways = graphOf(building)
  return path.slice(1).map((id, i) => {
    const { shaft, key } = ways.get(path[i]).find((way) => way.next === id)
    return shaft ?? key
  }).filter((id, i, all) => all.indexOf(id) === i)
}
