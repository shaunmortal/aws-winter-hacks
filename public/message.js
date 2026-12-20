// Reads short messages with fixed rules, for when the AI cannot be reached.
import { clean, surePlace } from './search.js'

const CLOSED_WORDS = /\b(band|bandh|kharab|closed|broken|blocked|not working|out of order)\b|बंद|ख़राब|खराब/
const OPEN_WORDS = /\b(chalu|chaalu|khul|khula|khuli|open|working|fixed)\b|चालू|खुल/
const QUESTION = /\?|^\s*(is|are|was|does|which|where|when)\b|\b(kya|kab|kaunsi|konsi)\b|क्या|कब|कौन/i
const SHAFT_WORDS = { lift: /\b(lift|elevator)\b|लिफ्ट/, stairs: /\b(stairs|staircase|seedhi|sidhi|seedhiyan)\b|सीढ/ }
const AHEAD_WORDS = /\b(raasta|rasta|corridor|galiyara|way|path)\b|रास्ता|गलियारा/
const GOING_WORDS = /\b(jana|jaana|jaunga|jaungi|go|going)\b|जाना|जाऊं/
// Help must be fast here, so this does not depend on the search or on the AI. The words of one
// emergency have to be near each other: "khoon ki jaanch" at the start of a long question is none.
const NEAR = '(\\S+ ){0,3}'
const EMERGENCY_WORDS = new RegExp([
  `\\b(chest pain|heart attack|behosh|unconscious|faint\\w*|(seene|sine|chhati|chati) (mein|me) ${NEAR}dard)\\b`,
  `\\b(saans|sans) ${NEAR}(nahi|takleef|dikkat|phool)`,
  '\\b((can ?t|cannot|not|trouble|difficulty)( in)?|(not|un) ?able to) breath',
  `(सीने|छाती) में ${NEAR}दर्द`, `सांस ${NEAR}(नहीं|तकलीफ|दिक्कत|फूल)`, 'बेहोश', 'dil ka da?ura', 'दिल का दौरा',
  '\\b(saanp|saap|sanp|snake)\\b', 'सा[ंँ]प', '\\b(accident|poison\\w*|zeher|zahar|jahar|seizure\\w*)\\b',
  `\\bmirgi ${NEAR}(da?ura|aa|aaya|aayi|aya|pad)`, `मिर्गी ${NEAR}(दौर|आ |आय|आई|पड)`,
  'एक्सीडेंट|दुर्घटना|ज\u093c?हर खा', '\\b(heavy|non ?stop|too much) bleeding\\b',
  `\\b(khoon|khun) ${NEAR}((beh|bah)(ta|ti|na)?|nikal|ruk|band nah\\w*)\\b`, `खून ${NEAR}(बह( |त[ाेी]|ना|$)|निकल|रुक)`,
  `\\b(current|bijli) ${NEAR}lag( ga| gy|a\\b)`, 'करंट',
  `\\b(muh|munh|mouth|face) ${NEAR}(tedha|terha|latak|crooked|droop)`, `मु[ंँ]ह ${NEAR}(टेढ|लटक)`,
  `\\bbol\\w* ${NEAR}achanak\\b|\\bachanak ${NEAR}bol`,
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

export const isEmergency = (text) => EMERGENCY_WORDS.test(clean(text))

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
  if (isEmergency(text)) return { ...nothing, to: 'emergency' }
  if (WARM_WORDS.test(query)) return { ...nothing, warm: true }
  const find = (part) => surePlace(part, places, metresTo)?.id ?? null
  const stepFree = NO_STAIRS_WORDS.test(query) ? true : null
  const [from, to] = (splitTrip(text) ?? []).map(find)
  const isTrip = from && (to || GOING_WORDS.test(query))
  return isTrip ? { ...nothing, from, to, stepFree } : { ...nothing, to: find(text), stepFree }
}
