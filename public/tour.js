// The walk on the landing page. How far the page is scrolled, from 0 to 1, becomes a place on a
// real way through the hospital, where somebody looks, and what is being explained there.
const WRONG_TURN = 90

const CHAPTERS = [
  { id: 'hero', from: 0, to: 0.07 },
  { id: 'steps', from: 0.1, to: 0.2 },
  { id: 'wrong', from: 0.24, to: 0.36 },
  { id: 'cold', from: 0.42, to: 0.55 },
  { id: 'slip', from: 0.6, to: 0.7 },
  { id: 'lift', from: 0.725, to: 0.84 },
  { id: 'end', from: 0.95, to: 1 },
]
const IS_OVER = 0.94 // from here on the camera leaves the building

const firstCorridor = ({ path, walk }) =>
  walk.metresToNode(path.findIndex((_, node) => walk.at(walk.metresToNode(node)).type === 'corridor'))

// [progress, metres, turn away from the way in degrees]
const beatsFor = (line, start) => {
  const crossing = firstCorridor(line)
  const corner = line.turns[0].at
  const shaft = line.turns.find(({ level }) => level !== undefined)
  const upstairs = line.stretches.find(({ start }) => start === shaft.at).end
  return [
    [0, start, 0], [0.03, start, 0],
    [0.21, crossing, 0], [0.25, crossing, WRONG_TURN], [0.32, crossing, WRONG_TURN], [0.36, crossing, 0],
    [0.57, corner, 0], [0.61, shaft.at, 0], [0.7, shaft.at, 0],
    [0.83, upstairs, 0], [0.93, line.arrive.at, 0], [1, line.arrive.at, 0],
  ]
}

/** `start` is in metres along the way. Below 0 it is in front of the gate. */
export const createTour = (line, start) => {
  const beats = beatsFor(line, start)
  const at = (wanted) => {
    const progress = Math.min(1, Math.max(0, wanted))
    const next = Math.max(1, beats.findIndex(([from]) => from >= progress))
    const [[from, metres, turn], [to, nextMetres, nextTurn]] = [beats[next - 1], beats[next]]
    const part = (progress - from) / (to - from)
    return {
      metres: metres + (nextMetres - metres) * part,
      turn: turn + (nextTurn - turn) * part,
      chapter: CHAPTERS.find((c) => progress >= c.from && progress <= c.to)?.id ?? null,
      isOver: progress >= IS_OVER,
    }
  }
  const middleOf = (id) => {
    const { from, to } = CHAPTERS.find((c) => c.id === id)
    return (from + to) / 2
  }
  return { at, middleOf }
}
