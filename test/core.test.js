import test from 'node:test'
import assert from 'node:assert/strict'
import { closuresOn, findRoute, linkKey } from '../public/route.js'
import { BUILDING, closureName } from '../public/building.js'
import { distancesFrom, makePlan, nodeBeforeStep } from '../public/plan.js'

// Small map: the short way from gate to opd is outdoors, the long way is indoors.
const MAP = {
  places: [
    { id: 'gate', floor: 0, x: 0, z: 0 },
    { id: 'opd', floor: 0, x: 20, z: 0 },
    { id: 'hallA', floor: 0, x: 0, z: 10 },
    { id: 'hallB', floor: 0, x: 20, z: 10 },
    { id: 'ward', floor: 1, x: 20, z: 0 },
    { id: 'liftTop', floor: 1, x: 20, z: 10 },
  ],
  links: [
    { a: 'gate', b: 'opd', type: 'outdoor' },
    { a: 'gate', b: 'hallA', type: 'corridor' },
    { a: 'hallA', b: 'hallB', type: 'corridor' },
    { a: 'hallB', b: 'opd', type: 'corridor' },
    { a: 'opd', b: 'ward', type: 'stairs' },
    { a: 'hallB', b: 'liftTop', type: 'lift' },
    { a: 'liftTop', b: 'ward', type: 'corridor' },
  ],
}

const usesType = (map, path, type) =>
  path.slice(1).some((id, i) =>
    map.links.some((l) => l.type === type && linkKey(l.a, l.b) === linkKey(path[i], id)))

test('takes the shortest way by default, even outdoors', () => {
  const route = findRoute(MAP, 'gate', 'opd')
  assert.deepEqual(route.path, ['gate', 'opd'])
  assert.equal(route.metres, 20)
  assert.equal(route.outdoorMetres, 20)
})

test('warm route stays indoors when an indoor way exists', () => {
  const route = findRoute(MAP, 'gate', 'opd', { warm: true })
  assert.deepEqual(route.path, ['gate', 'hallA', 'hallB', 'opd'])
  assert.equal(route.metres, 40)
  assert.equal(route.outdoorMetres, 0)
})

test('warm route still goes outdoors when that is the only way', () => {
  const closed = new Set([linkKey('hallA', 'hallB')])
  const route = findRoute(MAP, 'gate', 'opd', { warm: true, closed })
  assert.deepEqual(route.path, ['gate', 'opd'])
})

test('step-free route uses the lift and never the stairs', () => {
  const route = findRoute(MAP, 'gate', 'ward', { stepFree: true })
  assert.ok(usesType(MAP, route.path, 'lift'))
  assert.ok(!usesType(MAP, route.path, 'stairs'))
})

test('returns null when a blocked lift leaves no step-free way', () => {
  const closed = new Set([linkKey('liftTop', 'hallB')])
  assert.equal(findRoute(MAP, 'gate', 'ward', { stepFree: true, closed }), null)
})

test('start equal to destination is a zero-length route', () => {
  const route = findRoute(MAP, 'gate', 'gate')
  assert.deepEqual(route.path, ['gate'])
  assert.equal(route.metres, 0)
})

test('throws on a place that is not on the map', () => {
  assert.throws(() => findRoute(MAP, 'gate', 'nowhere'), /nowhere/)
})

const rooms = BUILDING.places.filter((p) => p.number)

test('the hospital has at least 400 numbered rooms, and no number twice', () => {
  assert.ok(rooms.length >= 400, `${rooms.length} rooms`)
  assert.equal(new Set(rooms.map((p) => p.number)).size, rooms.length)
})

test('every place has a unique id and every link joins two real places', () => {
  const ids = new Set(BUILDING.places.map((p) => p.id))
  assert.equal(ids.size, BUILDING.places.length)
  for (const { a, b } of BUILDING.links) {
    assert.ok(ids.has(a) && ids.has(b), `${a} - ${b}`)
  }
})

test('every place is reachable step-free, and warm never means more cold', () => {
  for (const { id } of BUILDING.places) {
    assert.ok(findRoute(BUILDING, 'main-gate', id, { stepFree: true }), `${id} step-free`)
    const normal = findRoute(BUILDING, 'main-gate', id)
    const warm = findRoute(BUILDING, 'main-gate', id, { warm: true })
    assert.ok(warm.outdoorMetres <= normal.outdoorMetres, `${id} warm`)
  }
})

test('with any one lift closed, every room still has a step-free way that avoids it', () => {
  BUILDING.shafts.filter((s) => s.type === 'lift').forEach(({ id }) => {
    const reached = distancesFrom(BUILDING, { from: 'main-gate', stepFree: true, closed: new Set([id]) })
    rooms.forEach((room) => assert.ok(Number.isFinite(reached(room.id)), `${room.id} without ${id}`))
  })
})

const TRIP = { from: 'reception', to: 'maternity', warm: false, stepFree: false, closed: new Set(), lang: 'en' }

test('a closed lift gives another way and says what was avoided', () => {
  assert.ok(closuresOn(BUILDING, makePlan(BUILDING, TRIP).path).includes('lift-a1'))
  const plan = makePlan(BUILDING, { ...TRIP, closed: new Set(['lift-a1']) })
  assert.deepEqual(plan.avoided, ['lift-a1'])
  assert.ok(plan.extraMetres > 0)
  assert.ok(!closuresOn(BUILDING, plan.path).includes('lift-a1'))
})

test('a closed lift elsewhere changes nothing', () => {
  const plan = makePlan(BUILDING, { ...TRIP, closed: new Set(['lift-c2']) })
  assert.deepEqual(plan.path, makePlan(BUILDING, TRIP).path)
  assert.deepEqual(plan.avoided, [])
})

test('when everything is reported closed, people see the usual way with a warning', () => {
  const [key] = closuresOn(BUILDING, makePlan(BUILDING, TRIP).path).slice(-1)
  const plan = makePlan(BUILDING, { ...TRIP, closed: new Set([key]) })
  assert.equal(plan.isBlocked, true)
  assert.deepEqual(plan.path, makePlan(BUILDING, TRIP).path)
  assert.deepEqual(plan.avoided, [key])
  assert.match(closureName(key).name, /Maternity Ward/)
})

test('the person is where the walk to the current step begins', () => {
  const plan = makePlan(BUILDING, TRIP)
  assert.equal(plan.path[nodeBeforeStep(plan, 0)], 'reception')
  assert.equal(plan.path[nodeBeforeStep(plan, 2)], 'a0:-5')
  assert.equal(plan.path[nodeBeforeStep(plan, plan.steps.length - 1)], 'maternity')
})

test('nobody is sent through the cold when a way inside is just as short', () => {
  const ids = BUILDING.places.filter((p) => p.kind !== 'junction' && p.kind !== 'room').map((p) => p.id).slice(0, 45)
  const inside = { ...BUILDING, links: BUILDING.links.filter(({ type }) => type !== 'outdoor') }
  ids.forEach((from) => ids.forEach((to) => {
    const [way, warm] = [findRoute(BUILDING, from, to), findRoute(inside, from, to)]
    if (warm && way.outdoorMetres > 0) assert.ok(way.metres < warm.metres, `${from} to ${to}`)
  }))
})
