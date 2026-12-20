import test from 'node:test'
import assert from 'node:assert/strict'

// A browser that hears the given words, or fails with the given error.
let next = {}
globalThis.SpeechRecognition = class {
  start() {
    queueMicrotask(() => {
      if (next.error) this.onerror({ error: next.error })
      else this.onresult({ results: next.heard.map((transcript) => [{ transcript }]) })
      this.onend()
    })
  }
}
const { startRecognition } = await import('../public/media.js')

test('the browser gives the spoken text, nothing for silence and an error without microphone', async () => {
  next = { heard: ['मुझे', 'ब्लड बैंक जाना है'] }
  assert.equal(await startRecognition('hi').text, 'मुझे ब्लड बैंक जाना है')
  next = { error: 'no-speech' }
  assert.equal(await startRecognition('hi').text, '')
  next = { error: 'not-allowed' }
  await assert.rejects(startRecognition('en').text, /not-allowed/)
})
