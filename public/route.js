// One outdoor metre on a cold night counts as this many indoor metres on a warm route.
const OUTDOOR_COLD_FACTOR = 5
// Walking distance that one floor change is worth.
const FLOOR_CHANGE_METRES = { stairs: 15, lift: 20 }

export const linkKey = (a, b) => [a, b].sort().join('|')

const linkMetres = ({ a, b, type }, placeById) => {
  const [from, to] = [placeById.get(a), placeById.get(b)]
  return FLOOR_CHANGE_METRES[type] ?? Math.hypot(from.x - to.x, from.z - to.z)
}

const extend = (here, next, link, placeById, warm) => {
  const metres = linkMetres(link, placeById)
  const outdoor = link.type === 'outdoor'
  return {
    cost: here.cost + metres * (warm && outdoor ? OUTDOOR_COLD_FACTOR : 1),
    metres: here.metres + metres,
    outdoorMetres: here.outdoorMetres + (outdoor ? metres : 0),
    path: [...here.path, next],
  }
}

const otherEnd = (link, id) =>
  link.a === id ? link.b : link.b === id ? link.a : null

/** Dijkstra. Returns { path, metres, outdoorMetres }, or null when there is no way. */
export function findRoute({ places, links }, from, to, options = {}) {
  const { stepFree = false, warm = false, blocked = new Set() } = options
  const placeById = new Map(places.map((p) => [p.id, p]))
  for (const id of [from, to]) {
    if (!placeById.has(id)) throw new Error(`Unknown place: ${id}`)
  }

  const usable = links.filter((l) =>
    !blocked.has(linkKey(l.a, l.b)) && !(stepFree && l.type === 'stairs'))
  const best = new Map([[from, { cost: 0, metres: 0, outdoorMetres: 0, path: [from] }]])
  const done = new Set()

  // ponytail: linear scan for the nearest place, use a heap past a few thousand places
  while (true) {
    const open = [...best].filter(([id]) => !done.has(id))
    if (open.length === 0) return null
    const [id, here] = open.reduce((min, entry) => (entry[1].cost < min[1].cost ? entry : min))
    if (id === to) {
      return {
        path: here.path,
        metres: Math.round(here.metres),
        outdoorMetres: Math.round(here.outdoorMetres),
      }
    }
    done.add(id)
    for (const link of usable) {
      const next = otherEnd(link, id)
      if (!next || done.has(next)) continue
      const candidate = extend(here, next, link, placeById, warm)
      if (candidate.cost < (best.get(next)?.cost ?? Infinity)) best.set(next, candidate)
    }
  }
}
