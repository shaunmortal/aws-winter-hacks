// Names on the map. They are ordinary page elements, so they stay sharp at every zoom, and a tap
// on a room opens the way to it. `roomWidth` in metres keeps a name off until its room is that big.
import { Vector3 } from './vendor/three.js'

const GAP = 4 // pixels kept free around every name

const overlaps = (a, b) =>
  a.left < b.right + GAP && a.right > b.left - GAP && a.top < b.bottom + GAP && a.bottom > b.top - GAP

/** `covers` are the buttons that lie over the map. Names stay out from under them. */
export const createLabels = (container, { onPick, covers }) => {
  const layer = document.createElement('div')
  layer.className = 'labels'
  // The same places are in the menu, so screen readers and keyboards skip this layer.
  layer.setAttribute('aria-hidden', 'true')
  container.append(layer)
  let labels = []
  const point = new Vector3()

  /** items: { id, text, kind, x, y, z, rank }. A lower rank wins when two names collide. */
  const show = (items) => {
    labels = items.toSorted((a, b) => a.rank - b.rank).map((item) => {
      const element = document.createElement(item.id ? 'button' : 'span')
      element.className = `tag tag-${item.kind}`
      element.textContent = item.text
      if (item.id) {
        element.type = 'button'
        element.tabIndex = -1
        element.onclick = () => onPick(item.id)
      }
      return { ...item, element }
    })
    layer.replaceChildren(...labels.map(({ element }) => element))
    layer.hidden = false // a hidden name has no size to measure
    labels = labels.map((label) => ({
      ...label, width: label.element.offsetWidth, height: label.element.offsetHeight,
    }))
  }

  const place = (camera, isVisible) => {
    layer.hidden = !isVisible
    if (!isVisible) return
    const { clientWidth, clientHeight } = container
    const frame = container.getBoundingClientRect()
    const taken = covers.map((cover) => {
      const { left, top, right, bottom } = cover.getBoundingClientRect()
      return {
        left: left - frame.left, top: top - frame.top, right: right - frame.left, bottom: bottom - frame.top,
      }
    })
    const pixelsAtOneMetre = clientHeight / (2 * Math.tan((camera.fov * Math.PI) / 360))
    labels.forEach(({ element, x, y, z, width, height, roomWidth = Infinity }) => {
      const isRoomBigEnough = (roomWidth * pixelsAtOneMetre) / camera.position.distanceTo(point.set(x, y, -z)) > width
      point.project(camera)
      const middle = ((point.x + 1) / 2) * clientWidth
      const isOnScreen = middle > 0 && middle < clientWidth && point.z < 1
      // Near the edge a name slides in, so it can still be read.
      const left = Math.max(GAP, Math.min(clientWidth - width - GAP, middle - width / 2))
      const top = ((1 - point.y) / 2) * clientHeight - height
      const box = { left, top, right: left + width, bottom: top + height }
      const isFree = isOnScreen && isRoomBigEnough && !taken.some((other) => overlaps(box, other))
      if (isFree) taken.push(box)
      element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`
      element.classList.toggle('is-off', !isFree)
    })
  }

  return { show, place }
}
