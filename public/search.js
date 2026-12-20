// Finding places and reading short messages without internet or AI.
const EXACT_SCORE = 1000
const PHRASE_SCORE = 100
const PREFIX_SCORE = 10
const INSIDE_SCORE = 5
const WORD_SCORE = 1 // per word of a name, only used when nothing matches better
const MIN_PREFIX_LENGTH = 2
const MIN_WORD_LENGTH = 4

const CLOSED_WORDS = /\b(band|bandh|kharab|closed|broken|blocked|not working|out of order)\b|बंद|ख़राब|खराब/
const OPEN_WORDS = /\b(chalu|chaalu|khul|khula|khuli|open|working|fixed)\b|चालू|खुल/
const SHAFT_WORDS = { lift: /\b(lift|elevator)\b|लिफ्ट/, stairs: /\b(stairs|staircase|seedhi|sidhi|seedhiyan)\b|सीढ़|सीढ़/ }
const AHEAD_WORDS = /\b(raasta|rasta|corridor|galiyara|way|path)\b|रास्ता|गलियारा/
const GOING_WORDS = /\b(jana|jaana|jaunga|jaungi|go|going)\b|जाना|जाऊं/
const NO_STAIRS_WORDS = /\b(wheelchair|wheel chair|stretcher)\b|व्हीलचेयर|स्ट्रेचर/

// Keeps letters, vowel signs (needed for Hindi) and digits. "A 012" and "A-012" become "a012".
const normalise = (text) =>
  text.toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\b([a-z]) (\d)/g, '$1$2')

const scoreTerm = (query, term) => {
  if (query === term) return EXACT_SCORE
  if (` ${query} `.includes(` ${term} `)) return PHRASE_SCORE + term.length
  if (query.length < MIN_PREFIX_LENGTH) return 0
  if (term.startsWith(query)) return PREFIX_SCORE
  return term.includes(` ${query}`) ? INSIDE_SCORE : 0
}

const scoreWords = (query, terms) => {
  const words = new Set(terms.flatMap((term) => term.split(' ')))
  return query.split(' ').filter((word) => word.length >= MIN_WORD_LENGTH && words.has(word)).length * WORD_SCORE
}

const termsOf = ({ name, hi, number, aliases }) =>
  [name, hi, ...(number ? [number] : []), ...aliases].map(normalise)

/** Whether the text is a name of this place, or the beginning of one. */
export const isNameOf = (text, place) => termsOf(place).some((term) => term.startsWith(normalise(text)))

/** Best match first; equal matches (like all toilets) are sorted by `metresTo(id)`. */
export function searchPlaces(text, places, metresTo = () => 0) {
  const query = normalise(text)
  if (!query) return []
  const rooms = places.filter((place) => place.kind !== 'junction').map((place) => ({ place, terms: termsOf(place) }))
  const scoredBy = (score) => rooms.map(({ place, terms }) => ({ place, score: score(terms) })).filter((r) => r.score > 0)
  const matches = scoredBy((terms) => Math.max(...terms.map((term) => scoreTerm(query, term))))
  return (matches.length > 0 ? matches : scoredBy((terms) => scoreWords(query, terms)))
    .sort((a, b) => b.score - a.score || metresTo(a.place.id) - metresTo(b.place.id))
    .map(({ place }) => place)
}

// "Reception se blood bank", "pharmacy से lab", "from A012 to canteen"
const splitTrip = (text) => {
  const parts = text.match(/^\s*from\s+(.+?)\s+to\s+(.+)$/i) ?? text.match(/^(.+?)\s+(?:se|से)\s+(.+)$/i)
  return parts ? parts.slice(1) : null
}

const shaftIn = (query, shafts, onRoute) => {
  const named = shafts.find((s) => SHAFT_WORDS[s.type].test(query) &&
    new RegExp(`\\b${s.id.split('-')[1]}\\b`).test(query))
  return named ?? onRoute.map((id) => shafts.find((s) => s.id === id)).find((s) => s && SHAFT_WORDS[s.type].test(query))
}

/**
 * Reads a message like the AI does, with fixed rules: { from, to, stepFree, closed, opened }.
 * `isUnclear` means that something is closed, but not which lift or stairs.
 * `onRoute` are the ids of everything on the current way that can be closed, next one first.
 */
export function readMessage(text, { places, shafts, onRoute, metresTo }) {
  const nothing = { from: null, to: null, stepFree: null, closed: [], opened: [] }
  const query = normalise(text)
  const isClosed = CLOSED_WORDS.test(query)
  if (isClosed || OPEN_WORDS.test(query)) {
    const found = shaftIn(query, shafts, onRoute)?.id ?? (AHEAD_WORDS.test(query) ? onRoute[0] : undefined)
    if (found) return { ...nothing, [isClosed ? 'closed' : 'opened']: [found] }
    if (Object.values(SHAFT_WORDS).some((words) => words.test(query))) return { ...nothing, isUnclear: true }
  }
  const find = (part) => searchPlaces(part, places, metresTo)[0]?.id ?? null
  const trip = splitTrip(text)
  const [from, to] = trip ? trip.map(find) : [null, null]
  const stepFree = NO_STAIRS_WORDS.test(query) ? true : null
  const isTrip = from && (to || GOING_WORDS.test(query))
  return isTrip ? { ...nothing, from, to, stepFree } : { ...nothing, to: find(text), stepFree }
}
