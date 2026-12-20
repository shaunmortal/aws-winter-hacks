import test from 'node:test'
import assert from 'node:assert/strict'
import { findRoute, linkKey } from '../public/route.js'
import { searchPlaces } from '../public/search.js'
import { BUILDING } from '../public/building.js'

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
  const blocked = new Set([linkKey('hallA', 'hallB')])
  const route = findRoute(MAP, 'gate', 'opd', { warm: true, blocked })
  assert.deepEqual(route.path, ['gate', 'opd'])
})

test('step-free route uses the lift and never the stairs', () => {
  const route = findRoute(MAP, 'gate', 'ward', { stepFree: true })
  assert.ok(usesType(MAP, route.path, 'lift'))
  assert.ok(!usesType(MAP, route.path, 'stairs'))
})

test('returns null when a blocked lift leaves no step-free way', () => {
  const blocked = new Set([linkKey('liftTop', 'hallB')])
  assert.equal(findRoute(MAP, 'gate', 'ward', { stepFree: true, blocked }), null)
})

test('start equal to destination is a zero-length route', () => {
  const route = findRoute(MAP, 'gate', 'gate')
  assert.deepEqual(route.path, ['gate'])
  assert.equal(route.metres, 0)
})

test('throws on a place that is not on the map', () => {
  assert.throws(() => findRoute(MAP, 'gate', 'nowhere'), /nowhere/)
})

test('finds places by room number, English, Hinglish and Hindi', () => {
  const top = (query) => searchPlaces(query, BUILDING.places)[0]?.id
  assert.equal(top('G07'), 'g07')
  assert.equal(top('g 07'), 'g07')
  assert.equal(top('blood bank'), 'blood-bank')
  assert.equal(top('khoon kahan milega'), 'blood-bank')
  assert.equal(top('खून चाहिए'), 'blood-bank')
  assert.equal(top('kambal chahiye'), 'blanket-counter')
  assert.equal(top('raat ko sone ki jagah'), 'rain-basera')
})

test('search returns nothing for empty or unrelated text', () => {
  assert.deepEqual(searchPlaces('  ', BUILDING.places), [])
  assert.deepEqual(searchPlaces('pizza', BUILDING.places), [])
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
