// The flat map for browsers without WebGL: one floor from above, drawn from the floor plan.
import { BLOCKS } from './building.js'
import { spacesOn } from './floor-plan.js'
import { walkPoints } from './walk-path.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const MARGIN = 6
const GATE_Z = -33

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

const drawMark = ({ x, z }, name, kind) => svg('g', { class: `mark mark-${kind}` },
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
  const names = map.places.filter((p) => p.floor === floor && !['junction', 'room'].includes(p.kind) && p.id !== to)
    .map((p) => drawMark(p, nameOf(p), p.kind))
  const marks = [[placeById.get(to), nameOf, 'to'], [placeById.get(here), () => texts.here, 'here']]
    .filter(([place]) => place?.floor === floor)
    .map(([place, textOf, kind]) => drawMark(place, textOf(place), kind))
  container.replaceChildren(svg('svg', { viewBox: viewBox(), role: 'img', 'aria-label': texts.map },
    ...spacesOn(floor).map(drawSpace(kinds, to)), ...names, ...route, ...marks))
}
