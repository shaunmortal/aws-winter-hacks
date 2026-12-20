// What live guidance shows on the picture and says: the next turn, how far it is, and wrong ways.
import { $ } from './panels.js'
import { minutesFor } from './plan.js'

const NOW_METRES = 2.5
const toFive = (metres) => Math.max(5, Math.round(metres / 5) * 5)

const actionFor = ({ kind, level, place, side }, { t, shaftAt }) => (kind === 'lift' || kind === 'stairs'
  ? t.live.takeShaft(shaftAt(place), t.floors[level], side)
  : t.live.actions[kind])

/** The text on the picture. `goal` is the name of the destination, shaftAt(place) names the
 *  lift or stairs at a place. */
export const instructionFor = (guide, names) => {
  const { t, goal } = names
  const metres = Math.round(guide.metres)
  if (guide.wrong) return t.live.wrong[guide.wrong]
  if (guide.kind === 'arrive') return guide.metres === 0 ? t.live.arrived(goal, guide.side) : t.live.arriveIn(metres, goal)
  const action = actionFor(guide, names)
  if (guide.metres === 0 && guide.level !== undefined) return t.live.atShaft(action)
  return guide.metres <= NOW_METRES ? t.live.now(action) : t.live.inMetres(metres, action)
}

/** The same for the ear: round numbers, and a long way ahead is said as a whole. */
export const sayingFor = (part, guide, names) => {
  const { t, goal } = names
  if (part !== 'far' && part !== 'soon') return instructionFor(guide, names)
  const metres = toFive(guide.metres)
  if (guide.kind === 'arrive') return t.live.arriveIn(metres, goal)
  return (part === 'far' ? t.live.straightThen : t.live.inMetres)(metres, actionFor(guide, names))
}

/** Sentences that come up on every way, to have their sound ready. */
export const commonSayings = (t) => [
  ...Object.values(t.live.wrong),
  ...['left', 'right'].flatMap((side) => [
    t.live.now(t.live.actions[side]), t.live.inMetres(10, t.live.actions[side]),
  ]),
]

const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text }

export const renderLive = ({ guide, kind, isFacing, isWaiting }, names) => {
  const { t } = names
  const isLost = guide.wrong !== null
  const needsFacing = kind === 'real' && !isFacing
  const icon = needsFacing ? 'start' : guide.wrong ?? guide.kind
  if ($('live-icon').getAttribute('href') !== `icons.svg#${icon}`) $('live-icon').setAttribute('href', `icons.svg#${icon}`)
  $('live-banner').classList.toggle('is-wrong', isLost)
  setText('live-text', needsFacing ? t.live.face : instructionFor(guide, names))
  const hasArrived = guide.kind === 'arrive' && guide.metres === 0
  $('live-banner').classList.toggle('is-there', hasArrived && !needsFacing)
  setText('live-rest', hasArrived ? '' : t.live.rest(Math.round(guide.rest), minutesFor(guide.rest)))
  const isDone = hasArrived && (kind === 'real' || kind === 'pad')
  $('live-go').hidden = !needsFacing && !isWaiting && !isDone
  const goText = isDone ? t.live.whereNext : t.live.onFloor(t.floors[guide.level] ?? '')
  setText('live-go', needsFacing ? t.live.ready : goText)
  $('pad').hidden = kind !== 'pad' || isWaiting || isDone
}
