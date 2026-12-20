// Reads short messages with fixed rules, for when the AI cannot be reached.
import { clean, searchPlaces } from './search.js'

const CLOSED_WORDS = /\b(band|bandh|kharab|closed|broken|blocked|not working|out of order)\b|बंद|ख़राब|खराब/
const OPEN_WORDS = /\b(chalu|chaalu|khul|khula|khuli|open|working|fixed)\b|चालू|खुल/
const QUESTION = /\?|^\s*(is|are|was|does|which|where|when)\b|\b(kya|kab|kaunsi|konsi)\b|क्या|कब|कौन/i
const SHAFT_WORDS = { lift: /\b(lift|elevator)\b|लिफ्ट/, stairs: /\b(stairs|staircase|seedhi|sidhi|seedhiyan)\b|सीढ/ }
const AHEAD_WORDS = /\b(raasta|rasta|corridor|galiyara|way|path)\b|रास्ता|गलियारा/
const GOING_WORDS = /\b(jana|jaana|jaunga|jaungi|go|going)\b|जाना|जाऊं/
// Help must be fast here, so this does not depend on the search or on the AI.
const EMERGENCY_WORDS = new RegExp([
  '\\b(chest pain|heart attack|behosh|unconscious|faint\\w*|(seene|sine|chhati|chati) (mein|me) .*dard)\\b',
  '\\b(saans|sans) .*(nahi|takleef|dikkat|phool)', '\\b(can ?t|cannot|not|trouble|difficulty) breath',
  '(सीने|छाती) में .*दर्द', 'सांस .*(नहीं|तकलीफ|दिक्कत|फूल)', 'बेहोश', 'दिल का दौरा',
].join('|'))
const WARM_WORDS = /\b(garam raasta|garam rasta|garam raaste|garam raste|warm way|thand se bach\w*)\b|गरम रास्त|ठंड से बच/
const NO_STAIRS_WORDS = /\b(wheelchair|wheel chair|stretcher)\b|व्हीलचेयर|स्ट्रेचर/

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

/** What a message reports as closed or open again, or null when it is about something else. */
const readReport = (text, query, { shafts, onRoute }) => {
  const isClosed = CLOSED_WORDS.test(query)
  if (!isClosed && !OPEN_WORDS.test(query)) return null
  const isAboutShaft = Object.values(SHAFT_WORDS).some((words) => words.test(query))
  if (QUESTION.test(text)) return isAboutShaft ? { isUnclear: true } : null
  const id = shaftIn(query, shafts, onRoute)?.id ?? (AHEAD_WORDS.test(query) ? onRoute[0] : undefined)
  if (id) return { [isClosed ? 'closed' : 'opened']: [id] }
  return isAboutShaft ? { isUnclear: true } : null
}

/**
 * Answers like the AI does: { from, to, stepFree, warm, closed, opened }. `isUnclear` means that it is
 * about lifts or stairs, but a question, or without saying which one.
 * `onRoute` are the ids of everything on the current way that can be closed, next one first.
 */
export function readMessage(text, { places, shafts, onRoute, metresTo }) {
  const nothing = { from: null, to: null, stepFree: null, warm: null, closed: [], opened: [], isUnclear: false }
  const query = clean(text)
  const report = readReport(text, query, { shafts, onRoute })
  if (report) return { ...nothing, ...report }
  if (EMERGENCY_WORDS.test(query)) return { ...nothing, to: 'emergency' }
  if (WARM_WORDS.test(query)) return { ...nothing, warm: true }
  const find = (part) => searchPlaces(part, places, metresTo)[0]?.id ?? null
  const stepFree = NO_STAIRS_WORDS.test(query) ? true : null
  const [from, to] = (splitTrip(text) ?? []).map(find)
  const isTrip = from && (to || GOING_WORDS.test(query))
  return isTrip ? { ...nothing, from, to, stepFree } : { ...nothing, to: find(text), stepFree }
}
