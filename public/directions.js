import { linkKey } from './route.js'

// A bend smaller than this still feels like walking straight.
const STRAIGHT_LIMIT_DEGREES = 30
const TURN_AROUND_DEGREES = 150
// Lifts and stairs are all north of their corridor, so people come out facing south.
const OUT_OF_SHAFT = { dx: 0, dz: -1 }

const TEXT = {
  en: {
    floors: ['the ground floor', 'the first floor', 'the second floor', 'the third floor'],
    name: (place) => place.name,
    start: (name) => `Start at ${name}`,
    straight: (m) => `Walk straight ${m} m`,
    left: (m) => `Turn left and walk ${m} m`,
    right: (m) => `Turn right and walk ${m} m`,
    around: (m) => `Turn around and walk ${m} m`,
    towards: (m, name) => `Walk ${m} m towards ${name}`,
    until: (name) => ` to ${name}`,
    outdoor: ' (open area, cold)',
    shaft: (name, floor) => `Take ${name} to ${floor}`,
    arrive: (name) => `You have reached ${name}`,
  },
  hi: {
    floors: ['ग्राउंड फ्लोर', 'पहली मंज़िल', 'दूसरी मंज़िल', 'तीसरी मंज़िल'],
    name: (place) => place.hi,
    start: (name) => `${name} से चलना शुरू करें`,
    straight: (m) => `सीधे ${m} मीटर चलें`,
    left: (m) => `बाएं मुड़ें और ${m} मीटर चलें`,
    right: (m) => `दाएं मुड़ें और ${m} मीटर चलें`,
    around: (m) => `पीछे मुड़ें और ${m} मीटर चलें`,
    towards: (m, name) => `${name} की तरफ ${m} मीटर चलें`,
    until: (name) => `, ${name} तक`,
    outdoor: ' (खुला हिस्सा, ठंड से बचें)',
    shaft: (name, floor) => `${name} से ${floor} पर जाएं`,
    arrive: (name) => `आप ${name} पहुंच गए`,
  },
}

/** `degrees` is how far to turn, to the right when positive. */
export const nameOfTurn = (degrees) => {
  if (Math.abs(degrees) < STRAIGHT_LIMIT_DEGREES) return 'straight'
  if (Math.abs(degrees) > TURN_AROUND_DEGREES) return 'around'
  return degrees > 0 ? 'right' : 'left'
}

const turnBetween = (before, after) => {
  if (!before || !after) return 'straight'
  const cross = before.dx * after.dz - before.dz * after.dx
  const dot = before.dx * after.dx + before.dz * after.dz
  return nameOfTurn((-Math.atan2(cross, dot) * 180) / Math.PI)
}

const makeLeg = (from, to, { type, shaft }, previous) => {
  const changesFloor = type === 'stairs' || type === 'lift'
  const heading = changesFloor ? null : { dx: to.x - from.x, dz: to.z - from.z }
  return {
    type,
    shaft,
    from,
    to,
    heading,
    metres: heading ? Math.hypot(heading.dx, heading.dz) : 0,
    isHeadingKnown: Boolean(previous),
    turn: turnBetween(previous?.shaft ? OUT_OF_SHAFT : previous?.heading, heading),
  }
}

// Two floors by the same lift, or a straight walk past other rooms, is one step.
const continues = (previous, leg) =>
  previous?.type === leg.type && previous.shaft === leg.shaft &&
  (leg.heading === null || leg.turn === 'straight')

const describe = (leg, t, shafts) => {
  if (leg.shaft) return t.shaft(t.name(shafts.find((s) => s.id === leg.shaft)), t.floors[leg.to.floor])
  const [metres, name] = [Math.round(leg.metres), t.name(leg.to)]
  const cold = leg.type === 'outdoor' ? t.outdoor : ''
  const isLost = leg.from.kind === 'junction' && !leg.isHeadingKnown
  return (isLost ? t.towards(metres, name) : t[leg.turn](metres) + t.until(name)) + cold
}

/** Turns a route path into steps: [{ text, placeId, icon, floor, isCold }]. `floor` is where
 *  the step starts, `placeId` is where it ends. `cameFrom` is the place before the first one, if
 *  the person was already walking. */
export function directions({ places, links, shafts }, path, lang = 'hi', cameFrom = null) {
  const t = TEXT[lang]
  const placeById = new Map(places.map((p) => [p.id, p]))
  const linkByKey = new Map(links.map((l) => [linkKey(l.a, l.b), l]))

  const legBetween = (a, b, previous) =>
    makeLeg(placeById.get(a), placeById.get(b), linkByKey.get(linkKey(a, b)), previous)
  const earlier = cameFrom ? legBetween(cameFrom, path[0]) : undefined

  const legs = path.slice(1).reduce((done, id, i) => {
    const previous = done.at(-1)
    const leg = legBetween(path[i], id, previous ?? earlier)
    if (!previous || !continues(previous, leg)) return [...done, leg]
    const merged = {
      ...leg, from: previous.from, metres: previous.metres + leg.metres, turn: previous.turn,
      isHeadingKnown: previous.isHeadingKnown,
    }
    return [...done.slice(0, -1), merged]
  }, [])

  const [first, last] = [placeById.get(path[0]), placeById.get(path.at(-1))]
  return [
    {
      text: t.start(t.name(first)), placeId: first.id, icon: 'start', floor: first.floor,
      isCold: legs[0]?.type === 'outdoor',
    },
    ...legs.map((leg) => ({
      text: describe(leg, t, shafts), placeId: leg.to.id, icon: leg.heading ? leg.turn : leg.type,
      floor: leg.from.floor, isCold: leg.type === 'outdoor',
    })),
    { text: t.arrive(t.name(last)), placeId: last.id, icon: 'arrive', floor: last.floor, isCold: false },
  ]
}
