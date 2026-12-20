import test from 'node:test'
import assert from 'node:assert/strict'
import { createStepCounter, headingOf } from '../public/sensors.js'

const GRAVITY = 9.81
const countIn = (seconds, strengthAt) => {
  const count = createStepCounter()
  return Array.from({ length: seconds * 60 }, (_, i) => i / 60)
    .reduce((sum, time) => sum + count(strengthAt(time), time * 1000), 0)
}

test('counts the steps of somebody who walks, slowly or fast', () => {
  const walk = (stepsPerSecond) => countIn(10, (time) => GRAVITY + 1.8 * Math.sin(2 * Math.PI * stepsPerSecond * time))
  assert.ok(Math.abs(walk(1.8) - 18) <= 1, String(walk(1.8)))
  assert.ok(Math.abs(walk(1.2) - 12) <= 1, String(walk(1.2)))
})

test('standing still or one shake of the phone is no step', () => {
  assert.equal(countIn(10, (time) => GRAVITY + 0.15 * Math.sin(37 * time)), 0)
  assert.equal(countIn(10, (time) => GRAVITY + (time > 4 && time < 4.5 ? 4 * Math.sin(4 * Math.PI * time) : 0)), 0)
})

test('the heading is the same for a flat and an upright phone, and grows to the right', () => {
  const close = (a, b) => assert.ok(Math.abs(((a - b + 540) % 360) - 180) < 0.01, `${a} ${b}`)
  close(headingOf({ alpha: 0, beta: 0, gamma: 0 }), 0)
  close(headingOf({ alpha: 0, beta: 80, gamma: 0 }), 0)
  close(headingOf({ alpha: 270, beta: 45, gamma: 0 }), 90)
  close(headingOf({ alpha: 180, beta: 60, gamma: 0 }), 180)
})
