// The test with real people: one room with the signs alone, one with the app, then one question.
// Half of the people start with the signs, half with the app, and the two rooms change places too,
// so neither getting used to the hospital nor an easier room can make the app look better.
import { BUILDING } from './building.js'
import { createMiniMap } from './mini-map.js'
import { renderLive } from './live-view.js'
import { $, create } from './panels.js'
import { STRINGS } from './strings.js'
import { LOST_ANSWERS, MAX_SECONDS, TRIAL_PLACES } from './trial-rules.js'
import { TRIAL_STRINGS } from './trial-strings.js'
import { createAppWalk, createMeter, createSignsWalk } from './trial-walk.js'

const GIVE_UP_AFTER_SECONDS = 60
const PRACTICE_METRES = 25
const SEARCH_ICON = 'icons.svg#search'
const API_TIMEOUT_MS = 20_000
const params = new URLSearchParams(location.search)
const lang = params.get('lang') === 'hi' ? 'hi' : 'en' // English first; ?lang=hi gives Hindi
const t = TRIAL_STRINGS[lang]
const app = STRINGS[lang]
const placeById = new Map(BUILDING.places.map((p) => [p.id, p]))
const nameOf = (place) => (lang === 'hi' ? place.hi : place.name)
const roomOf = ({ number, block, floor }) => t.room(number, block, app.floors[floor])

let view3d = null
let walker = null // what the buttons move
let begin = () => {} // starts the clock
let device = 'keys'
let shownWay = ''
const miniMap = createMiniMap($('mini-map'), BUILDING)

const callApi = async (body) => {
  const response = await fetch('/api/trials', {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  })
  const { success, data, error } = await response.json()
  if (!success) throw new Error(error)
  return data
}

const button = (text, onclick, className = '') => create('button', { type: 'button', textContent: text, onclick, className })
const line = (text) => create('p', { textContent: text })
const brand = () => create('div', { className: 'brand' }, create('b', { textContent: 'Wayfinder' }))

/** Shows a card and waits for one of its buttons: each one resolves with its value. */
const ask = (title, parts, buttons) => new Promise((resolve) => {
  $('card').replaceChildren(brand(), create('h1', { textContent: title, tabIndex: -1 }), ...parts,
    ...buttons.map(({ text, value, className }) => button(text, () => {
      $('card').hidden = true
      resolve(value)
    }, className)))
  $('card').hidden = false
  $('card').querySelector('h1').focus({ preventScroll: true })
})

const showView = ({ spot, metres, heading, bearing, path }, { mode, to }) => {
  const floor = Math.round(spot.level)
  const way = `${mode} ${floor} ${path.join()}`
  if (way !== shownWay) {
    shownWay = way
    view3d.show({
      mode: 'walk', floor, path, from: path[0], to: mode === 'app' ? to : null, node: 0, nextNode: 0, lang, nameOf,
      texts: app.labels, closed: new Set(), isTour: false, isFree: mode !== 'app',
    })
  }
  view3d.setPerson({ metres, heading, bearing })
  if (mode !== 'app') return
  miniMap.draw({ floor, path, to, nameOf, texts: app.labels })
  miniMap.place({ ...spot, bearing })
}

const showFloors = (floors, current) => {
  const isShown = Boolean(floors)
  if ($('floor-choice').hidden === !isShown) return
  $('floor-choice').hidden = !isShown
  $('floor-choice').replaceChildren(...(floors ?? []).toReversed().filter((floor) => floor !== current)
    .map((floor) => button(t.chooseFloor(app.floors[floor]), () => walker?.goToFloor(floor))))
}

const showBoard = (view, { mode, text, note, to }) => {
  if (mode === 'app') {
    return renderLive(view, {
      t: app, goal: nameOf(placeById.get(to)),
      shaftAt: (place) => nameOf(BUILDING.shafts.find((s) => s.id === placeById.get(place).shaft)),
    })
  }
  if ($('live-icon').getAttribute('href') !== SEARCH_ICON) $('live-icon').setAttribute('href', SEARCH_ICON)
  $('live-banner').classList.remove('is-wrong', 'is-there')
  $('live-text').textContent = text
  $('live-rest').textContent = note
  $('live-go').hidden = true
  $('pad').hidden = view.isRiding
  showFloors(view.floors, Math.round(view.spot.level))
}

/** One walk. `isOver(reading)` ends it. Resolves with { seconds, metres, isFound }. */
const walk = ({ mode, to, text, note, isOver }) => new Promise((resolve) => {
  const meter = createMeter(to)
  const finish = (isFound, { seconds, metres }) => {
    walker.stop()
    walker = null
    begin = () => {}
    $('live').hidden = true
    showFloors(null)
    resolve({ isFound, seconds: Math.min(MAX_SECONDS, seconds), metres })
  }
  let reading = { seconds: 0, metres: 0 }
  const onFrame = (view) => {
    if (!walker) return
    reading = meter.read(view)
    showView(view, { mode, to })
    showBoard(view, { mode, to, text, note })
    $('clock').textContent = isOver ? '' : `${Math.floor(reading.seconds / 60)}:${String(Math.floor(reading.seconds % 60)).padStart(2, '0')}`
    $('give-up').hidden = Boolean(isOver) || reading.seconds < GIVE_UP_AFTER_SECONDS
    if (isOver ? isOver(reading) : reading.isThere) finish(true, reading)
    else if (!isOver && reading.seconds >= MAX_SECONDS) finish(false, reading)
  }
  document.body.classList.toggle('is-signs', mode !== 'app')
  $('give-up').textContent = t.giveUp
  $('give-up').onclick = () => finish(false, reading)
  $('live').hidden = false
  begin = meter.begin
  shownWay = ''
  walker = mode === 'app' ? createAppWalk({ to, lang, onFrame, onWay: () => {} }) : createSignsWalk({ onFrame })
})

const practise = async () => {
  let hasTurned = false
  const noteTurn = () => { hasTurned = true }
  document.addEventListener('trial-turn', noteTurn)
  await walk({
    mode: 'practice', to: TRIAL_PLACES[0], text: t.practiceHint, note: t.practiceNote,
    isOver: ({ metres }) => hasTurned && metres >= PRACTICE_METRES,
  })
  document.removeEventListener('trial-turn', noteTurn)
}

const runTask = async ({ mode, to }, number) => {
  const place = placeById.get(to)
  const slip = create('div', { className: 'slip' }, t.slip,
    create('b', { textContent: nameOf(place) }), roomOf(place))
  await ask(`${t.task(number)}: ${t.mode[mode]}`, [slip, line(t.how[mode]), line(t.clockStarts)], [{ text: t.begin, className: 'primary' }])
  const result = await walk({ mode, to, text: t.find(nameOf(place)), note: roomOf(place) })
  const seconds = Math.round(result.seconds)
  await ask(result.isFound ? t.found(t.time(seconds)) : t.notFound, [], [{ text: t.next, className: 'primary' }])
  return { mode, to, ...result }
}

const bar = (mode, value, longest, text) => {
  const strip = create('i')
  strip.style.width = `${(value / longest) * 100}%`
  return create('div', { className: `is-${mode}` }, create('b', { textContent: `${t.mode[mode]}: ${text}` }), strip)
}
const bars = (values) => {
  const longest = Math.max(1, ...values.map(({ seconds }) => seconds))
  return create('div', { className: 'bars' }, ...values.map(({ mode, seconds, text }) => bar(mode, seconds, longest, text)))
}

const everybody = ({ people, walks, lost }) => {
  if (!walks) return [line(t.waiting(people))]
  const ofMode = (mode) => ({ mode, seconds: walks[mode].medianSeconds, text: `${t.time(walks[mode].medianSeconds)}, ${t.metres(walks[mode].medianMetres)}` })
  const answers = LOST_ANSWERS.filter((answer) => lost[answer] > 0)
  return [
    create('h2', { textContent: t.everybody(people) }), line(t.middle), bars([ofMode('signs'), ofMode('app')]),
    line(t.faster(walks.fasterWithApp, people)),
    create('h2', { textContent: t.lostTitle }),
    create('ul', {}, ...answers.map((answer) => create('li', { textContent: `${t.lost[answer]}: ${lost[answer]}` }))),
  ]
}

const mine = (walks) => [
  create('h2', { textContent: t.yours }),
  bars(walks.map(({ mode, seconds, metres, isFound }) => ({
    mode, seconds: isFound ? seconds : MAX_SECONDS,
    text: `${isFound ? t.time(Math.round(seconds)) : t.gaveUp}, ${t.metres(Math.round(metres))}`,
  }))),
]

const save = async (trial) => {
  for (;;) {
    $('card').replaceChildren(brand(), line(t.saving))
    $('card').hidden = false
    try {
      return await callApi(trial)
    } catch (error) {
      console.warn('The trial was not saved:', error.message)
      const choice = await ask(t.notSaved, mine(trial.walks),
        [{ text: t.again, value: 'again', className: 'primary' }, { text: t.goOn, value: 'goOn' }])
      if (choice === 'goOn') return null
    }
  }
}

const share = () => {
  const link = `${location.origin}/trial.html?lang=${lang}`
  open(`https://wa.me/?text=${encodeURIComponent(`${t.shareText}\n${link}`)}`, '_blank', 'noopener')
}

// Four groups of the same size in the long run: which way comes first, and which room it gets.
const drawTasks = () => {
  const [signsFirst, swapsRooms] = crypto.getRandomValues(new Uint8Array(2)).map((n) => n % 2)
  const modes = signsFirst ? ['signs', 'app'] : ['app', 'signs']
  const rooms = swapsRooms ? TRIAL_PLACES.toReversed() : TRIAL_PLACES
  return modes.map((mode, i) => ({ mode, to: rooms[i] }))
}

const runPerson = async () => {
  await ask(t.title, [line(t.intro), line(t.keys), create('small', { textContent: t.privacy })], [{ text: t.practice, className: 'primary' }])
  await practise()
  const [first, second] = drawTasks()
  const walks = [await runTask(first, 1), await runTask(second, 2)]
  const lost = await ask(t.question, [], LOST_ANSWERS.map((value) => ({ text: t.lost[value], value })))
  const totals = await save({ id: crypto.randomUUID(), lang, device, lost, walks })
  const choice = await ask(t.thanks, [...mine(walks), ...(totals ? everybody(totals) : [])],
    [{ text: t.share, value: 'share', className: 'primary' }, { text: t.another, value: 'another' }])
  if (choice === 'share') share()
}

const turn = (side) => {
  if (!walker) return
  begin()
  document.dispatchEvent(new Event('trial-turn'))
  walker.turn(side)
}
const setWalking = (isWalking) => {
  if (isWalking) begin()
  walker?.setWalking(isWalking)
}

const listen = () => {
  document.querySelectorAll('[data-turn]').forEach((element) => {
    element.onclick = () => turn(element.dataset.turn)
  })
  $('live-go').onclick = () => walker?.goToFloor()
  $('pad-walk').onpointerdown = ({ pointerType }) => {
    if (pointerType !== 'mouse') device = 'touch'
    setWalking(true)
  }
  ;['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach((name) =>
    $('pad-walk').addEventListener(name, () => setWalking(false)))
  addEventListener('keydown', (event) => {
    if (!walker || !['ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'ArrowUp') setWalking(true)
    else if (!event.repeat) turn(event.key === 'ArrowLeft' ? 'left' : 'right')
  })
  addEventListener('keyup', ({ key }) => { if (key === 'ArrowUp') setWalking(false) })
  addEventListener('blur', () => setWalking(false))
}

const open3d = async () => {
  const [{ createScene }] = await Promise.all([
    import('./scene.js'), ...['700 40px Anek', '800 40px Anek'].map((font) => document.fonts.load(font, 'अA')),
  ])
  const stage = create('div', { className: 'stage-3d' })
  $('map').append(stage)
  view3d = createScene(stage, BUILDING, { onPick: () => {}, covers: [], leftCover: () => 0 })
}

const showResults = async () => {
  const parts = await callApi().then(everybody, (error) => {
    console.warn('No results:', error.message)
    return [line(t.notLoaded)]
  })
  await ask(t.title, parts, [{ text: t.practice, className: 'primary' }])
}

const start = async () => {
  document.documentElement.lang = lang
  if (params.has('results')) await showResults()
  $('card').replaceChildren(brand(), line(t.loading))
  try {
    await open3d()
  } catch (error) {
    console.warn('No 3D on this device:', error)
    $('card').replaceChildren(brand(), line(t.no3d))
    return
  }
  listen()
  for (;;) await runPerson()
}

start()
