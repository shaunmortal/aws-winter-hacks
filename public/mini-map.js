// The small round map next to the 3D view. The person is always in the middle and looks up, so left
// on the map is left in the corridor.
import { drawMap } from './map.js'

const PIXELS_PER_METRE = 3

export const createMiniMap = (container, building) => {
  let drawn = ''
  let svg = null
  let box = null

  const draw = ({ floor, path, to, nameOf, texts }) => {
    const wanted = `${floor} ${to} ${path.join()}`
    if (wanted === drawn) return
    drawn = wanted
    drawMap(container, building, { floor, path, to, here: null, nameOf, texts })
    svg = container.firstChild
    box = svg.viewBox.baseVal
    svg.style.width = `${box.width * PIXELS_PER_METRE}px`
    svg.style.height = `${box.height * PIXELS_PER_METRE}px`
  }

  /** x and z are the spot, bearing is where the person looks, in degrees. */
  const place = ({ x, z, bearing }) => {
    if (!svg) return
    const middle = container.clientWidth / 2
    const [left, top] = [(x - box.x) * PIXELS_PER_METRE, (-z - box.y) * PIXELS_PER_METRE]
    svg.style.transform =
      `translate(${middle}px, ${middle}px) rotate(${-bearing}deg) translate(${-left}px, ${-top}px)`
  }

  return { draw, place }
}
