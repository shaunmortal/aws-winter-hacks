import { linkKey } from './route.js'

// A bend smaller than this still feels like walking straight.
const STRAIGHT_LIMIT_DEGREES = 30

const TEXT = {
  en: {
    floors: ['the ground floor', 'the first floor', 'the second floor'],
    name: (place) => place.name,
    start: (name) => `Start at ${name}`,
    straight: (m) => `Walk straight ${m} m`,
    left: (m) => `Turn left and walk ${m} m`,
    right: (m) => `Turn right and walk ${m} m`,
    until: (name) => ` to ${name}`,
    outdoor: ' (open area, cold)',
    lift: (floor) => `Take the lift to ${floor}`,
    stairs: (floor) => `Take the stairs to ${floor}`,
    arrive: (name) => `You have reached ${name}`,
  },
  hi: {
    floors: ['ग्राउंड फ्लोर', 'पहली मंज़िल', 'दूसरी मंज़िल'],
    name: (place) => place.hi,
    start: (name) => `${name} से चलना शुरू करें`,
    straight: (m) => `सीधे ${m} मीटर चलें`,
    left: (m) => `बाएं मुड़ें और ${m} मीटर चलें`,
    right: (m) => `दाएं मुड़ें और ${m} मीटर चलें`,
    until: (name) => `, ${name} तक`,
    outdoor: ' (खुला हिस्सा, ठंड से बचें)',
    lift: (floor) => `लिफ्ट से ${floor} पर जाएं`,
    stairs: (floor) => `सीढ़ियों से ${floor} पर जाएं`,
    arrive: (name) => `आप ${name} पहुंच गए`,
  },
}

const turnBetween = (before, after) => {
  if (!before || !after) return 'straight'
  const cross = before.dx * after.dz - before.dz * after.dx
  const dot = before.dx * after.dx + before.dz * after.dz
  const degrees = (Math.atan2(cross, dot) * 180) / Math.PI
  if (Math.abs(degrees) < STRAIGHT_LIMIT_DEGREES) return 'straight'
  return degrees > 0 ? 'left' : 'right'
}

const makeLeg = (from, to, type, previous) => {
  const changesFloor = type === 'stairs' || type === 'lift'
  const heading = changesFloor ? null : { dx: to.x - from.x, dz: to.z - from.z }
  return {
    type,
    from,
    to,
    heading,
    metres: heading ? Math.hypot(heading.dx, heading.dz) : 0,
    turn: turnBetween(previous?.heading, heading),
  }
}

// Two floors by the same lift, or a straight walk past other rooms, is one step.
const continues = (previous, leg) =>
  previous?.type === leg.type &&
  (leg.heading === null || leg.turn === 'straight')

const describe = (leg, t) => {
  if (leg.heading === null) return t[leg.type](t.floors[leg.to.floor])
  const until = leg.to.kind === 'junction' ? '' : t.until(t.name(leg.to))
  const cold = leg.type === 'outdoor' ? t.outdoor : ''
  return t[leg.turn](Math.round(leg.metres)) + until + cold
}

/** Turns a route path into steps: [{ text, placeId, icon, floor, isCold }]. `floor` is where
 *  the step starts, `placeId` is where it ends. */
export function directions({ places, links }, path, lang = 'hi') {
  const t = TEXT[lang]
  const placeById = new Map(places.map((p) => [p.id, p]))
  const typeByLink = new Map(links.map((l) => [linkKey(l.a, l.b), l.type]))

  const legs = path.slice(1).reduce((done, id, i) => {
    const previous = done.at(-1)
    const type = typeByLink.get(linkKey(path[i], id))
    const leg = makeLeg(placeById.get(path[i]), placeById.get(id), type, previous)
    if (!continues(previous, leg)) return [...done, leg]
    const merged = {
      ...leg, from: previous.from, metres: previous.metres + leg.metres, turn: previous.turn,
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
      text: describe(leg, t), placeId: leg.to.id, icon: leg.heading ? leg.turn : leg.type,
      floor: leg.from.floor, isCold: leg.type === 'outdoor',
    })),
    { text: t.arrive(t.name(last)), placeId: last.id, icon: 'arrive', floor: last.floor, isCold: false },
  ]
}
