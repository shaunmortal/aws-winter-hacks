// Does a patient's own sentence lead to the right room? 120 sentences that were written without
// knowing the app's word lists, see benchmark/README.md. Compares: a room name found word for word
// in the sentence (what a signboard or a plain list can do), what the phone finds without internet, and the AI.
//   node benchmark/search.js                               the AI's saved answers
//   node benchmark/search.js --ask http://localhost:4173   asks the AI again (costs about $0.50)
import { readFile, writeFile } from 'node:fs/promises'
import { BUILDING } from '../public/building.js'
import { readMessage } from '../public/message.js'
import { clean, searchPlaces } from '../public/search.js'
import { percent } from './stats.js'

const ANSWERS = new URL('./ai-answers.json', import.meta.url)
const AT_ONCE = 3
const LIST_LENGTH = 6 // rooms the app offers to pick from when it is not sure
const readJson = async (file) => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'))
const places = BUILDING.places.filter(({ kind }) => kind !== 'junction')

const byName = (text) => places.find(({ name, hi }) =>
  [name, hi].some((term) => ` ${clean(text)} `.includes(` ${clean(term)} `)))?.id ?? null
const onPhone = (text) => readMessage(text, { places: BUILDING.places, shafts: BUILDING.shafts, onRoute: [] }).to ?? null

const toilets = new Set(places.filter(({ group }) => group === 'Toilet').map(({ id }) => id))
const fits = ({ accept }, id) => accept.includes(toilets.has(id) ? 'toilet' : id)

const askAi = async (server, { text, lang }) => {
  const response = await fetch(new URL('/api/ask', server), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, lang: lang === 'english' ? 'en' : 'hi', from: 'main-gate', onRoute: [], closed: [] }),
  })
  const { success, data, error } = await response.json()
  if (!success) throw new Error(error)
  return { to: data.to, reply: data.reply }
}

const askAll = async (server, requests) => {
  const groups = Array.from({ length: Math.ceil(requests.length / AT_ONCE) }, (_, i) =>
    requests.slice(i * AT_ONCE, (i + 1) * AT_ONCE))
  const answers = {}
  for (const group of groups) {
    const found = await Promise.all(group.map((request) => askAi(server, request)))
    group.forEach(({ id }, i) => { answers[id] = found[i] })
  }
  await writeFile(ANSWERS, `${JSON.stringify(answers, null, 1)}\n`)
  return answers
}

/** right: the right room, or none when the hospital has none. wrong: sent to another room. */
const score = (requests, find) => {
  const results = requests.map((request) => {
    const to = find(request)
    const isRight = request.accept.length ? fits(request, to) : to === null
    return { id: request.id, to, isRight, isWrong: !isRight && to !== null }
  })
  const count = (key) => percent(results.filter((result) => result[key]).length, results.length)
  return { rightPercent: count('isRight'), wrongRoomPercent: count('isWrong'), results }
}

export const searchBenchmark = (requests, answers) => Object.fromEntries(Object.entries({
  nameOnly: ({ text }) => byName(text), phoneOnly: ({ text }) => onPhone(text), ai: ({ id }) => answers[id].to,
}).map(([method, find]) => [method, score(requests, find)]))

if (import.meta.main) {
  const requests = await readJson('./requests.json')
  const server = process.argv[process.argv.indexOf('--ask') + 1]
  const answers = process.argv.includes('--ask') ? await askAll(server, requests) : await readJson('./ai-answers.json')
  const all = searchBenchmark(requests, answers)
  for (const [method, { rightPercent, wrongRoomPercent, results }] of Object.entries(all)) {
    const kinds = Object.entries(Object.groupBy(requests, ({ kind }) => kind)).map(([kind, group]) => {
      const right = group.filter(({ id }) => results.find((result) => result.id === id).isRight).length
      return `${kind} ${right}/${group.length}`
    })
    console.log(`${method}: ${rightPercent} % right, ${wrongRoomPercent} % sent to a wrong room (${kinds.join(', ')})`)
  }
  const here = requests.filter(({ accept }) => accept.length > 0)
  const offered = here.filter((request) =>
    searchPlaces(request.text, places).slice(0, LIST_LENGTH).some(({ id }) => fits(request, id)))
  console.log(`The phone's list to pick from has the right room for ${percent(offered.length, here.length)} %`)
  if (process.argv.includes('--misses')) {
    requests.forEach(({ id, text, accept }) => {
      const [phone, ai] = [all.phoneOnly, all.ai].map(({ results }) => results.find((result) => result.id === id))
      if (!ai.isRight) console.log(`AI   ${id} ${text} -> ${ai.to}, expected ${accept}`)
      if (!phone.isRight) console.log(`app  ${id} ${text} -> ${phone.to}, expected ${accept}`)
    })
  }
}
