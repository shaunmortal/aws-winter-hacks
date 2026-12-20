// The landing page. Scrolling walks along a real way at eye level, with the same guidance the app
// gives, so the page shows what the app does instead of telling it.
import { $, create } from './panels.js'
import { createTour } from './tour.js'
import { bearingAt, createLine, guideFor, standAt, turnOf } from './tracker.js'

const CATCH_UP = 4.5 // how fast the walk follows the scroll bar, per second
const SWAY = { x: 0.07, y: 0.035 } // how far the head follows the pointer, in radians
const LOOKS_AWAY = 1 // degrees
// Far enough in front of the gate that its board is in the first picture.
const START = { wide: -13, tall: -22 }

/**
 * onFrame(view): like the one of live.js. onMode(mode): the camera has to walk, or to show the map.
 */
export const createLanding = (building, { onFrame, onMode }) => {
  const chapters = [...document.querySelectorAll('[data-chapter]')]
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  let line = null
  let tour = null
  let progress = 0
  let previous = 0
  let bearing = 0
  let pointer = { x: 0, y: 0 }
  let sway = { x: 0, y: 0 }

  const scrolled = () => {
    const room = $('landing').offsetHeight - innerHeight
    return room > 0 ? Math.min(1, Math.max(0, scrollY / room)) : 0
  }

  const drawRail = () => {
    const { path, walk } = line
    const metres = path.map((_, node) => walk.metresToNode(node))
    $('rail-way').replaceChildren(...metres.slice(1).map((end, i) => {
      const part = create('i', { className: walk.at((metres[i] + end) / 2).type === 'outdoor' ? 'is-cold' : '' })
      part.style.flexGrow = end - metres[i]
      return part
    }))
  }

  const showChapter = (chapter, isOver) => {
    chapters.forEach((element) => {
      const isOn = element.dataset.chapter === chapter
      if (element.classList.contains('is-on') === isOn) return
      element.classList.toggle('is-on', isOn)
      element.inert = !isOn
    })
    document.body.classList.toggle('is-tour-over', isOver || chapter === 'hero')
  }

  const frame = (ms) => {
    if (!line) return
    requestAnimationFrame(frame)
    const seconds = Math.min(0.1, Math.max(0, (ms - previous) / 1000))
    previous = ms
    const follow = 1 - Math.exp(-CATCH_UP * seconds)
    progress += (scrolled() - progress) * (calm ? 1 : follow)
    const { metres, turn, chapter, isOver } = tour.at(progress)
    const me = standAt(line, metres)
    const heading = Math.abs(turn) > LOOKS_AWAY ? bearingAt(me) + turn : null
    bearing += turnOf(bearing, heading ?? bearingAt(me)) * follow
    sway = { x: sway.x + (pointer.x - sway.x) * follow, y: sway.y + (pointer.y - sway.y) * follow }
    showChapter(chapter, isOver)
    $('rail-me').style.left = `${(Math.max(0, metres) / line.arrive.at) * 100}%`
    onMode(isOver ? '3d' : 'walk')
    onFrame({
      spot: line.walk.at(metres), guide: guideFor(me, heading), metres, heading, bearing, sway, path: line.path,
      kind: 'tour', isFacing: true, isWaiting: false,
    })
  }

  addEventListener('pointermove', ({ clientX, clientY, pointerType }) => {
    if (calm || pointerType !== 'mouse') return
    pointer = { x: (clientX / innerWidth - 0.5) * SWAY.x * 2, y: (clientY / innerHeight - 0.5) * SWAY.y * 2 }
  })

  return {
    start: (path) => {
      line = createLine(building, path)
      tour = createTour(line, innerWidth > innerHeight ? START.wide : START.tall)
      progress = scrolled()
      previous = performance.now()
      drawRail()
      requestAnimationFrame(frame)
    },
    stop: () => {
      line = null
      document.body.classList.remove('is-tour-over')
    },
    isRunning: () => line !== null,
  }
}

/** The two ways of the chapter about the cold, drawn to scale. */
export const renderColdBars = ({ warm, short }, t) => {
  const longest = Math.max(warm.metres, short.metres)
  const bar = (name, { metres, outdoorMetres }) => {
    const [cold, inside] = [create('i', { className: 'is-cold' }), create('i')]
    cold.style.width = `${(outdoorMetres / longest) * 100}%`
    inside.style.width = `${((metres - outdoorMetres) / longest) * 100}%`
    return create('div', {}, create('b', { textContent: name }),
      create('p', {}, cold, inside), create('small', { textContent: t.landingWay(metres, outdoorMetres) }))
  }
  $('cold-bars').replaceChildren(bar(t.shortWay, short), bar(t.warmWay, warm))
}
