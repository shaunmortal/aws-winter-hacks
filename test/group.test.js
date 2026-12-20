import test from 'node:test'
import assert from 'node:assert/strict'
import { groupBy } from '../public/group.js'

test('groups items by key in the order the keys first appear', () => {
  const groups = groupBy(['apple', 'bed', 'axe', 'cot', 'bag'], (word) => word[0])

  assert.deepEqual([...groups], [['a', ['apple', 'axe']], ['b', ['bed', 'bag']], ['c', ['cot']]])
})

test('gives an empty map for no items', () => {
  assert.equal(groupBy([], (item) => item).size, 0)
})

test('works where Map.groupBy is missing, as on iPhones before iOS 17.4', () => {
  const builtIn = Map.groupBy
  delete Map.groupBy
  try {
    assert.deepEqual([...groupBy([1, 2, 3], (n) => n % 2)], [[1, [1, 3]], [0, [2]]])
  } finally {
    Map.groupBy = builtIn
  }
})
