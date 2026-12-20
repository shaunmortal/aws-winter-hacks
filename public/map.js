import { linkKey } from './route.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const FLOOR_HEIGHT = 76
const SLAB_THICKNESS = 3
const VIEW_BOX = '-84 -190 178 226'

// Floor plates as [x, z] corners, drawn back to front.
const BLOCK_A = [[-36, -14], [36, -14], [36, 31], [-36, 31]]
const BLOCK_B = [[-36, 44], [36, 44], [36, 63], [-36, 63]]
const COVERED_CORRIDOR = [[25, 31], [36, 31], [36, 44], [25, 44]]
const SLABS = [
  { floor: 0, corners: BLOCK_B },
  { floor: 0, corners: COVERED_CORRIDOR },
  { floor: 0, corners: BLOCK_A },
  { floor: 1, corners: BLOCK_B },
  { floor: 1, corners: BLOCK_A },
  { floor: 2, corners: BLOCK_A },
]

const project = ({ x, z, floor }) => [
  (x + z) * 0.866,
  (x - z) * 0.5 - floor * FLOOR_HEIGHT,
]

const svg = (name, attributes, ...children) => {
  const element = document.createElementNS(SVG_NS, name)
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value))
  element.append(...children)
  return element
}

const drawSlab = ({ floor, corners }) => {
  const points = corners.map(([x, z]) => project({ x, z, floor }))
  const polygon = (className, drop) =>
    svg('polygon', { class: className, points: points.map(([x, y]) => `${x},${y + drop}`).join(' ') })
  return svg('g', {}, polygon('slab-side', SLAB_THICKNESS), polygon('slab', 0))
}

const drawLine = (from, to, className) => {
  const [[x1, y1], [x2, y2]] = [project(from), project(to)]
  return svg('line', { x1, y1, x2, y2, class: className })
}

const drawLabel = (place, name, className) => {
  const [x, y] = project(place)
  // Labels near the right edge grow to the left so they stay inside the picture.
  const anchor = x > 30 ? 'end' : x < -30 ? 'start' : 'middle'
  return svg('g', { class: className },
    svg('circle', { cx: x, cy: y, r: 3.2 }),
    svg('text', { x, y: y - 6, 'text-anchor': anchor }, name))
}

/** Draws the building and the route. `nameOf` gives a place name in the chosen language. */
export function drawMap(container, { places, links }, { path, from, to, here, nameOf, label }) {
  const placeById = new Map(places.map((p) => [p.id, p]))
  const typeByLink = new Map(links.map((l) => [linkKey(l.a, l.b), l.type]))
  const ends = (a, b) => [placeById.get(a), placeById.get(b)]

  const ways = links.map(({ a, b, type }) => drawLine(...ends(a, b), `way way-${type}`))
  const dots = places
    .filter((p) => p.kind !== 'junction')
    .map((p) => {
      const [cx, cy] = project(p)
      return svg('circle', { cx, cy, r: 1.8, class: `dot dot-${p.kind}` })
    })
  const route = path.slice(1).map((id, i) =>
    drawLine(...ends(path[i], id), `route route-${typeByLink.get(linkKey(path[i], id))}`))

  const marks = [
    drawLabel(placeById.get(from), nameOf(placeById.get(from)), 'mark mark-from'),
    ...(to ? [drawLabel(placeById.get(to), nameOf(placeById.get(to)), 'mark mark-to')] : []),
  ]
  const [hereX, hereY] = project(placeById.get(here))
  const walker = svg('circle', { cx: hereX, cy: hereY, r: 5, class: 'walker' })

  container.replaceChildren(
    svg('svg', { viewBox: VIEW_BOX, role: 'img', 'aria-label': label },
      ...SLABS.map(drawSlab), ...ways, ...dots, ...route, walker, ...marks))
}
