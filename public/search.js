// Finding places on the phone, without internet: by name, need or room number, in Hindi, English
// or Hinglish, also with spelling mistakes and while the word is still being typed.
const QUALITY = { exact: 1, number: 0.9, short: 0.7, start: 0.6, longer: 0.6, misspelt: 0.4 }
const MIN_LETTERS = { longer: 4, misspelt: 4, misspeltStart: 5 }
const WHOLE_WORD = 0.7 // more than any beginning of a word gets
const SURE_SHARE = 0.5 // of the words that matter, to go there without asking
const KEEP_FROM_BEST = 0.4 // weaker matches than this part of the best one are left out

/** Lower case, no punctuation, "A 012" and "A-012" as "a012". NFC writes ढ़ in one way only. */
export const clean = (text) => text.toLowerCase().normalize('NFC')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
  .replace(/(^| )([a-c]) (\d)/g, '$1$2$3')

// Spellings that sound alike become the same: khoon and khun, dawai and davai, आँख and आंख.
const SOUNDS = [
  [/ph/g, 'f'], [/w/g, 'v'], [/z/g, 'j'], [/ee/g, 'i'], [/oo/g, 'u'], [/(ch)+h?/g, 'ch'],
  [/([a-z])\1+/g, '$1'], [/\u093C/g, ''], [/ँ/g, 'ं'], [/ी/g, 'ि'], [/ू/g, 'ु'],
]
const sounds = new Map()
const soundOf = (word) => {
  if (!sounds.has(word)) sounds.set(word, SOUNDS.reduce((done, [from, to]) => done.replace(from, to), word))
  return sounds.get(word)
}
const wordsOf = (text) => clean(text).split(' ').filter(Boolean)

// Words that say nothing about the place.
const FILLER_WORDS = new Set(wordsOf(`
  a an the to of for my me i we is are at in near nearest where want need go going find show please room number no
  kahan kaha jahan jaha kidhar h hai hain ho raha rahi hona ka ke ki ko se me mein main mai mujhe muje hame hum hu hun
  jana jaana jaunga milega milegi milta chahiye chaiye karna karana karani karwana lena leni dikhana batao
  paas pas najdeek sabse kamra kamre raasta rasta wala wali bhai bhaiya didi sir madam hello
  कहां कहाँ किधर है हैं हो रहा रही का के की को से में मुझे हमें हम हूं जाना मिलेगा मिलेगी चाहिए करना कराना लेना
  दिखाना बताओ पास नजदीक सबसे कमरा रूम नंबर रास्ता वाला वाली`))

const importantWords = (text) => {
  const words = wordsOf(text)
  const important = words.filter((word) => !FILLER_WORDS.has(word))
  return [...new Set(important.length > 0 ? important : words)]
}

/** Letters to change, add, drop or swap. With `isStart`, the rest of a longer `target` is free. */
const mistakes = (word, target, isStart) => {
  const rows = [Array.from({ length: target.length + 1 }, (_, j) => j)]
  for (let i = 1; i <= word.length; i += 1) {
    const row = [i]
    for (let j = 1; j <= target.length; j += 1) {
      const isSame = word[i - 1] === target[j - 1]
      const isSwapped = i > 1 && j > 1 && word[i - 1] === target[j - 2] && word[i - 2] === target[j - 1]
      row.push(Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + (isSame ? 0 : 1),
        isSwapped ? rows[i - 2][j - 2] + 1 : Infinity))
    }
    rows.push(row)
  }
  return isStart ? Math.min(...rows.at(-1)) : rows.at(-1).at(-1)
}

// Without the block, "021" fits A021, B021 and C021. "a0" and "02" are beginnings.
const numberQuality = (word, number) => {
  if (word === number) return QUALITY.exact
  if (word === number.slice(1)) return QUALITY.number
  const short = number.replace(/^([a-c])0+/, '$1') // people say "room 21" for A021
  if (word === short || word === short.slice(1)) return QUALITY.short
  const isBeginning = number.startsWith(word) || (word.length > 1 && number.slice(1).startsWith(word))
  return isBeginning ? QUALITY.start : 0
}

const spellingQuality = (word, known) => {
  if (word === known) return QUALITY.exact
  if (known.startsWith(word)) return QUALITY.start + 0.1 * (word.length / known.length)
  return known.length >= MIN_LETTERS.longer && word.startsWith(known) ? QUALITY.longer : 0
}

// As typed and as it sounds: "blo" is the beginning of "blood", "khun" sounds like "khoon".
const wordQuality = (word, known) => (/\d/.test(known)
  ? numberQuality(word, known)
  : Math.max(spellingQuality(word, known), spellingQuality(soundOf(word), soundOf(known))))

const misspeltQuality = (typed, right) => {
  const [word, known] = [soundOf(typed), soundOf(right)]
  if (/\d/.test(word + known) || word.length < MIN_LETTERS.misspelt || known.length < MIN_LETTERS.misspelt) return 0
  const allowed = word.length >= 7 ? 2 : 1
  if (word[0] !== known[0] && allowed === 1 && word.length === MIN_LETTERS.misspelt) return 0
  return mistakes(word, known, word.length >= MIN_LETTERS.misspeltStart) <= allowed ? QUALITY.misspelt : 0
}

// For every place, how much each of its words stands for it: "blood" alone more than "blood test".
const weighWords = ({ name, hi, number, aliases }) => {
  const weights = new Map()
  ;[name, hi, ...(number ? [number] : []), ...aliases].forEach((term) => {
    const words = wordsOf(term)
    const all = words.length > 1 && words.length < 4 ? [...words, words.join('')] : words // "x ray" is "xray"
    all.forEach((word) => weights.set(word, Math.max(weights.get(word) ?? 0, 0.5 + 0.5 / words.length)))
  })
  return weights
}

const isWanted = (place) => place.kind !== 'junction' || Boolean(place.shaft)
const indexes = new WeakMap()
const indexOf = (places) => {
  if (!indexes.has(places)) {
    const entries = places.filter(isWanted).map((place) => ({ place, weights: weighWords(place) }))
    const words = [...new Set(entries.flatMap(({ weights }) => [...weights.keys()]))]
    indexes.set(places, { entries, words })
  }
  return indexes.get(places)
}

// Spelling mistakes are only looked for when nothing matches as it is written.
const knownWordsFor = (word, words) => {
  const matching = (qualityOf) => words.map((known) => [known, qualityOf(word, known)]).filter(([, q]) => q > 0)
  const asWritten = matching(wordQuality)
  return asWritten.length > 0 ? asWritten : matching(misspeltQuality)
}

// Rooms like "General OPD Doctor" show up once for each floor of a block, a lift once for all floors.
const groupOf = ({ id, group, block, floor, shaft }) => shaft ?? (group ? `${block}${floor} ${group}` : id)

/** Like searchPlaces, as { place, score, share }. `share` says how much of the text speaks for it. */
const rankPlaces = (text, places, metresTo) => {
  const query = importantWords(text)
  const { entries, words } = indexOf(places)
  const perWord = query.map((word) => {
    const known = knownWordsFor(word, words)
    const scores = entries.map(({ weights }) =>
      known.reduce((best, [other, quality]) => Math.max(best, quality * (weights.get(other) ?? 0)), 0))
    const places = new Set(entries.filter((_, i) => scores[i] > 0).map(({ place }) => groupOf(place))).size
    // A word that fits many places, like "ward", says less than one that fits a single place.
    return { scores, rarity: 1 / (1 + Math.log2(Math.max(1, places))) }
  })
  const found = entries.map(({ place }, i) => ({
    place,
    score: perWord.reduce((sum, { scores, rarity }) => sum + scores[i] * rarity, 0),
    share: perWord.reduce((sum, { scores }) => sum + scores[i], 0) / query.length,
  }))
  const best = Math.max(0, ...found.map(({ score }) => score))
  const isByNumber = query.some((word) => /\d/.test(word))
  const seen = new Set()
  return found
    .filter(({ score }) => score > 0 && score >= best * KEEP_FROM_BEST)
    .sort((a, b) => b.score - a.score || metresTo(a.place.id) - metresTo(b.place.id))
    .filter(({ place }) => {
      const isNew = !seen.has(groupOf(place)) || (isByNumber && !place.shaft)
      seen.add(groupOf(place))
      return isNew
    })
}

/** Best match first, equally good ones by `metresTo(id)`. */
export const searchPlaces = (text, places, metresTo = () => 0) =>
  rankPlaces(text, places, metresTo).map(({ place }) => place)

/** The best place, but only when enough of the text is about it. Else null: one word of a long
 *  sentence can belong to anything, and a wrong room is worse than a question. */
export const surePlace = (text, places, metresTo = () => 0) => {
  const [best] = rankPlaces(text, places, metresTo)
  const needed = clean(text).length < 3 ? WHOLE_WORD : SURE_SHARE // "ha" begins many words
  return best && best.share >= needed ? best.place : null
}

/** The best place when the text is nothing but its name or number, else null. */
export const namedPlace = (text, places, metresTo) => {
  const [best] = searchPlaces(text, places, metresTo)
  const isName = best && [best.name, best.hi, best.number ?? '', ...best.aliases]
    .some((term) => clean(term) === clean(text))
  return isName ? best : null
}
