// The flat map for browsers without WebGL: one floor from above, drawn from the floor plan.
import { BLOCKS } from './building.js'
import { spacesOn } from './floor-plan.js'
import { walkPoints } from './walk-path.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const MARGIN = 6
const GATE_Z = -33
const LETTER = { width: 2, height: 8 } // metres on the map that keep two names apart

const svg = (name, attributes, ...children) => {
  const element = document.createElementNS(SVG_NS, name)
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value))
  element.append(...children)
  return element
}

const viewBox = () => {
  const [x0, x1] = [Math.min(...BLOCKS.map((b) => b.x0)) - MARGIN, Math.max(...BLOCKS.map((b) => b.x1)) + MARGIN]
  const top = Math.max(...BLOCKS.map((b) => b.z1)) + MARGIN
  return `${x0} ${-top} ${x1 - x0} ${top - GATE_Z + MARGIN}`
}

const drawSpace = (kinds, to) => ({ type, place, x0, x1, z0, z1 }) => svg('rect', {
  x: x0, y: -z1, width: x1 - x0, height: z1 - z0,
  class: `space space-${place ? kinds.get(place) : type} ${place && place === to ? 'space-to' : ''}`,
})

// Earlier names win when two would lie over each other.
const withoutOverlap = (marks) => marks.reduce((kept, mark) => {
  const isTaken = kept.some(({ place, name }) => Math.abs(place.z - mark.place.z) < LETTER.height &&
    Math.abs(place.x - mark.place.x) < ((name.length + mark.name.length) / 2) * LETTER.width)
  return isTaken ? kept : [...kept, mark]
}, [])

const drawMark = ({ place: { x, z }, name, kind }) => svg('g', { class: `mark mark-${kind}` },
  svg('circle', { cx: x, cy: -z, r: 2 }), svg('text', { x, y: -z - 3.5, 'text-anchor': 'middle' }, name))

/** Draws one floor and the part of the route that is on it. */
export function drawMap(container, map, { floor, path, to, here, nameOf, texts }) {
  const placeById = new Map(map.places.map((p) => [p.id, p]))
  const kinds = new Map(map.places.map((p) => [p.id, p.kind]))
  const points = path.length > 1 ? walkPoints(map, path) : []
  const route = points.slice(1).flatMap((point, i) => (point.level === floor && points[i].level === floor
    ? [svg('line', {
      x1: points[i].x, y1: -points[i].z, x2: point.x, y2: -point.z,
      class: `route route-${point.type}`,
    })] : []))
  const ends = [[to, 'to'], [here, 'here']].filter(([id]) => placeById.get(id)?.floor === floor)
    .map(([id, kind]) => {
      const place = placeById.get(id)
      return { place, kind, name: kind === 'here' ? texts.here : nameOf(place) }
    })
  const names = map.places.filter((p) => p.floor === floor && !['junction', 'room'].includes(p.kind))
    .map((place) => ({ place, kind: place.kind, name: nameOf(place) }))
  const marks = withoutOverlap([...ends, ...names]).map(drawMark)
  container.replaceChildren(svg('svg', { viewBox: viewBox(), role: 'img', 'aria-label': texts.map },
    ...spacesOn(floor).map(drawSpace(kinds, to)), ...route, ...marks))
}
