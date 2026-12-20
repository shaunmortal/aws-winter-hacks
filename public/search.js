const EXACT_SCORE = 1000
const PHRASE_SCORE = 100
const PREFIX_SCORE = 10
const MIN_PREFIX_LENGTH = 2

// Keeps letters, vowel signs (needed for Hindi) and digits. "G 07" becomes "g07".
const normalise = (text) =>
  text.toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\b([a-z]) (\d)/g, '$1$2')

const scoreTerm = (query, term) => {
  if (query === term) return EXACT_SCORE
  if (` ${query} `.includes(` ${term} `)) return PHRASE_SCORE + term.length
  if (query.length >= MIN_PREFIX_LENGTH && term.startsWith(query)) return PREFIX_SCORE
  return 0
}

/** Offline search. Best match first; empty when nothing matches. */
export function searchPlaces(text, places) {
  const query = normalise(text)
  if (!query) return []
  return places
    .filter((place) => place.kind !== 'junction')
    .map((place) => {
      const terms = [place.id, place.name, place.hi, ...place.aliases].map(normalise)
      return { place, score: Math.max(...terms.map((term) => scoreTerm(query, term))) }
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ place }) => place)
}
