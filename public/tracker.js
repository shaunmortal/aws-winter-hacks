// Follows a person along the way from what a phone can feel: steps, and where it points. Map
// matching keeps the small errors small: people walk in corridors and turn where corridors meet.
// Directions are degrees on the map: 0 is north, 90 is east. Turns are positive to the right.
import { nameOfTurn } from './directions.js'
import { createWalk, walkPoints } from './walk-path.js'

const AHEAD_DEGREES = 50 // still counts as walking that way
const SNAP_METRES = 6 // how far the counted steps may be off when somebody turns
const STRIDE_ERROR = 0.2 // and after a long straight way, this share of it
const MOST_STRIDE_ERROR = 0.4 // more than this is not a matter of somebody's stride
const STRIDE_LIMITS = { min: 0.5, max: 0.95 } // metres
const LEARN_METRES = 15 // a shorter way says little about somebody's stride
const STRAY_METRES = 4 // this far the wrong way, and the person has left the way
const ARRIVE_METRES = 1.5
const DOOR_METRES = 5.5 // a last stretch this short leads from the corridor into the room
// Lifts and stairs are north of their corridor.
const INTO_SHAFT = 0
const OUT_OF_SHAFT = 180
const NO_STRAY = { heading: 0, metres: 0 }

/** From one direction to another, -180 to 180. */
export const turnOf = (from, to) => ((((to - from + 180) % 360) + 360) % 360) - 180
const bearingOf = (from, to) => (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI
const isShaft = (type) => type === 'lift' || type === 'stairs'
const isAlong = (heading, bearing) => Math.abs(turnOf(bearing, heading)) <= AHEAD_DEGREES

// Straight parts of the way. The bearing is null in a lift or on stairs.
const stretchesOf = (points, reached) => points.slice(1).reduce((done, to, i) => {
  const [start, end] = [reached[i], reached[i + 1]]
  if (end - start < 0.01) return done
  const bearing = isShaft(to.type) ? null : bearingOf(points[i], to)
  const previous = done.at(-1)
  const goesOn = previous && (bearing === null || previous.bearing === null
    ? previous.type === to.type
    : Math.abs(turnOf(previous.bearing, bearing)) < 1)
  const stretch = { start, end, bearing, type: to.type, level: to.level, node: points[i].node }
  return goesOn
    ? [...done.slice(0, -1), { ...previous, end, level: to.level }]
    : [...done, stretch]
}, [])

const turnsOf = (stretches, path) => stretches.flatMap((next, i) => {
  const before = stretches[i - 1]
  if (next.bearing === null) {
    const side = before ? nameOfTurn(turnOf(before.bearing, INTO_SHAFT)) : null
    return [{ at: next.start, kind: next.type, level: next.level, place: path[next.node], side }]
  }
  if (!before) return []
  const kind = nameOfTurn(turnOf(before.bearing ?? OUT_OF_SHAFT, next.bearing))
  return kind === 'straight' ? [] : [{ at: next.start, kind }]
})

/** Everything about a way that does not change while somebody walks it. */
export const createLine = (building, path) => {
  const points = walkPoints(building, path)
  const walk = createWalk(points)
  const stretches = stretchesOf(points, walk.reached)
  const turns = turnsOf(stretches, path)
  const last = stretches.at(-1)
  const goal = building.places.find((p) => p.id === path.at(-1))
  // At a room people have arrived when they stand at its door.
  const isDoor = Boolean(goal.number) && last.bearing !== null && last.end - last.start < DOOR_METRES
  const door = isDoor && turns.find((turn) => turn.at === last.start)
  return {
    path, walk, stretches,
    turns: door ? turns.filter((turn) => turn !== door) : turns,
    arrive: { at: isDoor ? last.start : walk.length, kind: 'arrive', side: door ? door.kind : null },
  }
}

/** Where somebody is: so many metres along a line. `counted` are the metres of their steps since
 *  `from`, the last spot that was certain. */
export const standAt = (line, wanted) => {
  const metres = Math.min(Math.max(wanted, 0), line.walk.length)
  return { line, metres, stray: NO_STRAY, from: metres, counted: 0 }
}

const stepTo = (me, metres, counted) =>
  ({ ...standAt(me.line, metres), from: me.from, counted: me.counted + counted })

/** A better guess of somebody's stride from a `lesson`: the real and the counted metres between
 *  two certain spots. */
export const learnStride = (stride, lesson) => {
  if (!lesson || lesson.real < LEARN_METRES || lesson.counted < LEARN_METRES) return stride
  const better = Math.round(((stride * lesson.real) / lesson.counted) * 100) / 100
  return Math.min(STRIDE_LIMITS.max, Math.max(STRIDE_LIMITS.min, better))
}

const aroundHere = ({ line: { stretches }, metres }) => {
  const found = stretches.findIndex((s) => metres < s.end - 0.01)
  const index = found === -1 ? stretches.length - 1 : found
  return { before: stretches[index - 1], here: stretches[index], next: stretches[index + 1] }
}

/** The way somebody should look now. */
export const bearingAt = (me) => aroundHere(me).here.bearing ?? INTO_SHAFT
export const isAtShaft = (me) => aroundHere(me).here.bearing === null
export const endOfShaft = (me) => aroundHere(me).here.end

/** Still walking the old way at a corner: they have missed it, or their strides are short. */
const walksPastCorner = (me, heading) => {
  const { before, here } = aroundHere(me)
  return Boolean(before) && before.bearing !== null && me.metres - here.start < 0.01 && isAlong(heading, before.bearing)
}
// Nobody can tell the two apart at once, so after a long way this gives people some metres.
const strayLimit = (me, heading) =>
  (walksPastCorner(me, heading) ? Math.max(STRAY_METRES, me.counted * STRIDE_ERROR) : STRAY_METRES)

// A line with a `snap` of its own is for somebody whose steps are exact, so nothing is forgiven beyond it.
const turnsEarly = (me, { here, next }, heading) => Boolean(next) && !walksPastCorner(me, heading) &&
  here.end - me.metres <= (me.line.snap ?? Math.max(SNAP_METRES, (me.metres - me.from) * STRIDE_ERROR)) &&
  isAlong(heading, next.bearing ?? INTO_SHAFT)

/** One step of `stride` metres. In front of a lift or stairs steps do not count. */
export const takeStep = (was, heading, stride) => {
  const me = { ...was, lesson: undefined } // a lesson is learned once
  const { line, metres } = me
  const around = aroundHere(me)
  const { before, here, next } = around
  if (here.bearing === null) return me
  if (isAlong(heading, here.bearing)) return stepTo(me, Math.min(metres + stride, here.end), stride)
  if (turnsEarly(me, around, heading)) {
    const corner = standAt(line, here.end + (next.bearing === null ? 0 : stride))
    return { ...corner, lesson: { real: here.end - me.from, counted: me.counted } }
  }
  if (isAlong(heading, here.bearing + 180) && metres > here.start) {
    return stepTo(me, Math.max(metres - stride, here.start), -stride)
  }
  const goesBackRoundTheCorner = before && before.bearing !== null &&
    metres - here.start <= (line.snap ?? SNAP_METRES) && isAlong(heading, before.bearing + 180)
  if (goesBackRoundTheCorner) return standAt(line, here.start - stride)
  const isSameWay = isAlong(heading, me.stray.heading)
  return { ...me, stray: { heading, metres: (isSameWay ? me.stray.metres : 0) + stride } }
}

/** Somebody who walks the way the next stretch goes, where no corridor is, has longer strides than
 *  we thought and is round the corner already. Gives where they are, or null. */
export const cornerAhead = (me) => {
  const { line, metres, stray, from, counted } = me
  if (line.snap !== undefined) return null
  const { here, next } = aroundHere(me)
  const isThere = stray.metres >= STRAY_METRES && next && !walksPastCorner(me, stray.heading) &&
    isAlong(stray.heading, next.bearing ?? INTO_SHAFT) &&
    here.end - metres <= Math.max(SNAP_METRES + stray.metres, counted * MOST_STRIDE_ERROR)
  if (!isThere) return null
  const corner = standAt(line, here.end + (next.bearing === null ? 0 : Math.min(stray.metres, next.end - next.start)))
  return { ...corner, lesson: { real: here.end - from, counted } }
}

/** When somebody has walked into another corridor: { at, next, metres } from `at` towards `next`. */
export const findExit = (building, me) => {
  const { line, metres, stray } = me
  if (stray.metres < strayLimit(me, stray.heading)) return null
  const placeById = new Map(building.places.map((p) => [p.id, p]))
  const nearby = line.path
    .map((id, node) => ({ id, node, away: Math.abs(line.walk.metresToNode(node) - metres) }))
    .filter(({ away }) => away <= (line.snap ?? SNAP_METRES)).sort((a, b) => a.away - b.away)
  for (const { id, node } of nearby) {
    const next = building.links
      .filter((link) => !link.shaft && (link.a === id || link.b === id))
      .map((link) => (link.a === id ? link.b : link.a))
      .filter((other) => !placeById.get(other).number &&
        other !== line.path[node - 1] && other !== line.path[node + 1])
      .find((other) => isAlong(stray.heading, createLine(building, [id, other]).stretches[0].bearing))
    if (next) return { at: id, next, metres: stray.metres }
  }
  return null
}

/** The two places somebody is between, and how far from the first one. */
export const edgeOf = ({ line: { path, walk }, metres }) => {
  const { node } = walk.at(metres)
  const isThere = metres - walk.metresToNode(node) < 0.01
  const cameByShaft = node > 0 && isShaft(walk.at(walk.metresToNode(node) - 0.1).type)
  const usesEarlier = node === path.length - 1 || (isThere && node > 0 && !cameByShaft)
  const first = usesEarlier ? node - 1 : node
  return { at: path[first], next: path[first + 1], metres: metres - walk.metresToNode(first) }
}

/** Somebody has said where they stand, `id` is the spot in the corridor. If it is not on their way,
 *  they have an `exit` there, and need a new way. */
export const putAt = (me, id) => {
  const { line, from, counted } = me
  const node = line.path.indexOf(id)
  if (node === -1) return { ...me, exit: { at: id, next: null, metres: 0 } }
  const there = standAt(line, line.walk.metresToNode(node))
  return { ...there, lesson: { real: there.metres - from, counted } }
}

/** The same spot on a new line. */
export const moveTo = (line, { at, next, metres }) => {
  const [a, b] = line.path
  if (a === at && b === next) return standAt(line, Math.min(metres, line.walk.metresToNode(1)))
  return standAt(line, a === next && b === at ? line.walk.metresToNode(1) - metres : 0)
}

/**
 * What somebody has to know now: { kind, metres, rest, wrong, ... }. `kind` is the next thing to do,
 * `metres` from here. `wrong` says where to turn to when they face the wrong way: 'left', 'right',
 * 'around' or null. Without a heading, the person is taken to look ahead.
 */
export const guideFor = (me, heading = null) => {
  const { line, metres, stray } = me
  const around = aroundHere(me)
  const { before, here } = around
  const rest = line.walk.length - metres
  if (metres >= line.arrive.at - ARRIVE_METRES) return { ...line.arrive, metres: 0, rest, wrong: null }
  const isRight = heading === null || here.bearing === null || isAlong(heading, here.bearing)
  // At the corner, still looking along the corridor or out of the lift they came through.
  const isAtCorner = !isRight && Boolean(before) && metres - here.start < 0.01 &&
    isAlong(heading, before.bearing ?? OUT_OF_SHAFT) && stray.metres < strayLimit(me, heading)
  const turn = line.turns.find(({ at, kind }) =>
    at > metres + 0.01 || (isShaft(kind) && at === here.start) || (isAtCorner && at > metres - 0.01)) ?? line.arrive
  const isWrong = !isRight && !isAtCorner && !turnsEarly(me, around, heading)
  return {
    ...turn, metres: Math.max(0, turn.at - metres), rest,
    wrong: isWrong ? nameOfTurn(turnOf(heading, here.bearing)) : null,
  }
}
