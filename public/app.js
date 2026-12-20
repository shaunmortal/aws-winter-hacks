import { BUILDING, closureName } from './building.js'
import { renderGuide } from './guide.js'
import { askWhere, spotsNear } from './here.js'
import { createLanding, renderColdBars } from './landing.js'
import { createLive } from './live.js'
import { commonSayings, renderLive, sayingFor } from './live-view.js'
import { drawMap } from './map.js'
import { createMiniMap } from './mini-map.js'
import { isEmergency, readMessage } from './message.js'
import { canRecognize, photoToJpeg, startRecognition, startRecording } from './media.js'
import { $, renderPages, renderStageTools, renderText } from './panels.js'
import { distancesFrom, makePlan, nodeBeforeStep, wayFrom } from './plan.js'
import { closuresOn } from './route.js'
import { namedPlace, searchPlaces } from './search.js'
import { openSensors } from './sensors.js'
import { STRINGS } from './strings.js'
import { createVoice } from './voice.js'

const QUICK_PLACES = ['reception', 'pharmacy', 'lab', 'xray', 'blood-bank', 'eye-opd']
const EMERGENCY = 'emergency'
const API_TIMEOUT_MS = 12_000
const PHOTO_TIMEOUT_MS = 22_000
const VOICE_TIMEOUT_MS = 3_000 // then the phone's own voice speaks
const NEWS_MS = 7_000
const MOST_AT_ONCE = 2 // ways that one message may close, more than that has to be tapped
const REPORTS_REFRESH_MS = 3_000
const ZOOM_STEP = 1.35
// The landing page walks this way with every lift open, whatever has been reported closed.
const LANDING = { page: 'landing', from: 'main-gate', to: 'lab', mode: 'walk', warm: false, stepFree: false, closed: new Set() }
const FONTS = ['700 40px Anek', '800 40px Anek']
// `wish` is a destination that was typed before the person went on to the start field.
const NOT_TYPING = { field: null, text: '', wish: '' }

const placeById = new Map(BUILDING.places.map((p) => [p.id, p]))
const shaftIds = new Set(BUILDING.shafts.map((s) => s.id))
const rooms = BUILDING.places.filter((p) => p.kind !== 'junction')
const placeOrNull = (id) => (placeById.has(id) ? id : null)

// A QR code on a wall opens ?at=<place>. A shared route adds &to=<place>. Without them the
// landing page comes first, and ?app leaves it out.
const params = new URLSearchParams(location.search)
const opensApp = ['at', 'to', 'app'].some((name) => params.has(name))
const startPlace = placeOrNull(params.get('at')) ?? 'main-gate'
let state = {
  lang: params.get('lang') === 'hi' ? 'hi' : 'en', // English first; ?lang=hi or the button gives Hindi
  page: placeOrNull(params.get('to')) ? 'guide' : 'home',
  from: startPlace,
  cameFrom: null, // the place before `from`, when a new way begins in the middle of a walk
  through: null, // the place ahead, for somebody who has just left `from`
  live: null, // 'real', 'pad' or 'demo' while the person is guided, see live.js
  to: placeOrNull(params.get('to')),
  warm: false,
  stepFree: false,
  step: 0,
  mode: '3d',
  floor: placeById.get(startPlace).floor,
  status: '',
  typing: NOT_TYPING,
  closures: [], // [{ id, at }] of everything that somebody has reported closed
  closed: new Set(), // the same ids
}
if (!opensApp) state = { ...state, ...LANDING }
let recording = null
let canTranscribe = false // whether Amazon Transcribe reads speech, the server says so
let view3d = null
let previewShown = ''
let unsent = [] // reports made without internet
let reportCount = 0
// An answer that comes after the person has moved on is dropped: its turn is over.
let turns = { from: 0, to: 0 }
let typedFrom = Promise.resolve(true) // whether the start that was typed last has been found

const t = () => STRINGS[state.lang]
const nameOf = (place) => (state.lang === 'hi' ? place.hi : place.name)
const update = (patch) => {
  const isNews = patch.status && patch.status !== state.status
  state = { ...state, ...patch }
  render()
  if (!isNews || !state.live) return
  // It lies on the picture of somebody who is walking, so it goes away again.
  setTimeout(() => { if (state.live && state.status === patch.status) update({ status: '' }) }, NEWS_MS)
}
const isLanding = () => state.page === 'landing'
const plan = () => makePlan(BUILDING, isLanding() ? { ...state, ...LANDING } : state)
const nextTurn = (field) => {
  turns = { ...turns, [field]: turns[field] + 1 }
  const mine = turns[field]
  return () => turns[field] === mine
}
const search = (text) => {
  const found = searchPlaces(text, BUILDING.places, distancesFrom(BUILDING, state))
  return isEmergency(text) ? [placeById.get(EMERGENCY), ...found.filter(({ id }) => id !== EMERGENCY)] : found
}
const named = (text) => namedPlace(text, BUILDING.places, distancesFrom(BUILDING, state))

const api = async (path, body, timeout = API_TIMEOUT_MS) => {
  const response = await fetch(`/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  })
  const result = await response.json()
  if (!result.success) throw new Error(result.error)
  return result.data
}

/** Where the person is now and where they came from: while they are guided the spot itself, else
 *  where the walk to the current step begins. `changes` is what is about to change in the state. */
const whereNow = (changes = {}) => {
  const edge = live.edge()
  if (edge) return wayFrom(BUILDING, edge, { ...state, ...changes })
  const current = plan()
  const node = nodeBeforeStep(current, state.step)
  if (node < 1 || !current.path[node]) {
    return state.through
      ? wayFrom(BUILDING, { at: state.from, next: state.through }, { ...state, ...changes })
      : { from: state.from, cameFrom: state.cameFrom, through: null }
  }
  return { from: current.path[node], cameFrom: current.path[node - 1], through: null }
}

// Back to the first step, on the map, on the floor where the way begins.
const restart = (patch = {}) => ({
  step: 0,
  mode: state.mode === 'walk' && !state.live ? '3d' : state.mode,
  floor: placeById.get(patch.from ?? state.from).floor,
  typing: NOT_TYPING,
  cameFrom: null,
  through: null,
  ...patch,
})

const actions = {
  goTo: (to, patch = {}) => {
    nextTurn('to')
    const here = isLanding() ? {} : whereNow({ to, warm: false }) // before the guidance stops
    stopLive()
    update(restart({ ...here, to, status: '', page: 'guide', warm: false, ...patch }))
    document.querySelector('main').scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  },
  setFrom: (from, status = '') => {
    nextTurn('from')
    stopLive()
    update(restart({ from, status, typing: { ...NOT_TYPING, wish: state.typing.wish } }))
    if (state.page === 'home' && !state.to && !state.typing.wish) $('to').focus()
  },
  setWarm: (warm) => update(restart({ warm, ...whereNow({ warm }) })),
  setClosed: (ids, isClosed) => report(ids, isClosed),
  ask: (text) => ask(text),
  showFloor: (floor) => update({ floor }),
  goToStep: (step) => {
    const current = plan()
    update({ step, floor: current.steps[step].floor })
    if (state.live) live.jumpTo(nodeBeforeStep(current, step))
  },
}

// When a report changes the way, the guide starts again from where the person is now.
const applyClosures = (closures, patch = {}) => {
  const closed = new Set(closures.map(({ id }) => id))
  const [before, wasBlocked, here] = [plan().path.join(), plan().isBlocked, whereNow({ closed })]
  state = { ...state, closures, closed }
  const isNewWay = state.to !== null && plan().path.join() !== before
  const { avoided, extraMetres, isBlocked } = plan()
  const names = avoided.map((id) => nameOf(closureName(id))).join(', ')
  // Somebody who is walking sees only the picture, so it has to say what has changed.
  const isCutOff = Boolean(state.live && isBlocked && !wasBlocked)
  if (isCutOff) voice.say(t().noOtherWay(names), state.lang)
  if (!isNewWay) return update(isCutOff ? { ...patch, status: t().noOtherWay(names) } : patch)
  const why = isBlocked ? t().noOtherWay(names) : t().detour(names, extraMetres)
  const news = state.live && names ? { status: why } : {}
  if (state.live) sayFirst = `${t().live.newWay} `
  update(restart({ ...here, typing: state.typing, ...patch, ...news }))
}

/** Sends reports that are still on this phone, then gets what everybody has reported. */
const syncReports = async () => {
  const [sending, countBefore] = [unsent, reportCount]
  try {
    for (const one of sending) { // one after the other: closed and open again must arrive in this order
      await api('reports', one)
      unsent = unsent.filter((other) => other !== one)
    }
    if (sending.length > 0 && state.status === t().onlyHere) update({ status: t().reported })
    const { closed, ...server } = await api('reports')
    canTranscribe = server.canTranscribe
    const isNews = JSON.stringify(closed) !== JSON.stringify(state.closures)
    if (isNews && countBefore === reportCount) applyClosures(closed)
  } catch (error) {
    console.warn('Reports not refreshed:', error.message)
  }
}

const report = async (ids, isClosed, reply) => {
  reportCount += 1
  unsent = [...unsent, ...ids.map((id) => ({ id, isClosed }))]
  const others = state.closures.filter(({ id }) => !ids.includes(id))
  applyClosures(isClosed ? [...others, ...ids.map((id) => ({ id, at: Date.now() }))] : others,
    { status: reply || (isClosed ? t().reported : t().reopened) })
  await syncReports()
  if (unsent.length > 0) return update({ status: t().onlyHere })
  // The guide itself says what is closed, so it is not said twice.
  if (state.page === 'guide' && plan().avoided.some((id) => ids.includes(id))) update({ status: '' })
}

// The AI or the offline reader says what a message means. The way itself is found on the map.
const applyAnswer = async ({ from, to, stepFree, warm, closed, opened, reply }) => {
  const changes = {
    ...(from && { from }), ...(to && { to, warm: to === state.to && state.warm }),
    ...(stepFree !== null && { stepFree }), ...(warm !== null && { warm }),
  }
  const hasChanges = Object.keys(changes).length > 0
  if (!hasChanges && closed.length + opened.length === 0) return update({ status: reply || t().notFound })
  if (hasChanges) {
    const start = from ? {} : whereNow(changes)
    const page = to || state.to ? 'guide' : state.page
    update(restart({ ...start, page, status: reply, ...changes }))
  }
  if (closed.length > MOST_AT_ONCE) return update({ page: 'closures', status: t().whichOne })
  if (closed.length > 0) await report(closed, true, reply)
  if (opened.length > 0) await report(opened, false, reply)
}

// What can be closed on the rest of the way, next one first.
const aheadOf = (current) => closuresOn(BUILDING, current.path.slice(nodeBeforeStep(current, state.step)))

// The AI reads the text. Without internet the phone does it with fixed rules.
const understand = async (text, task) => {
  const onRoute = aheadOf(plan())
  try {
    return await api('ask', {
      text, task, onRoute, lang: state.lang, from: whereNow().from, to: state.to, stepFree: state.stepFree,
    })
  } catch (error) {
    console.warn('AI not reachable, reading the message on this phone:', error.message)
    const found = readMessage(text, {
      places: BUILDING.places, shafts: BUILDING.shafts, onRoute, metresTo: distancesFrom(BUILDING, state),
    })
    const isFound = [found.to, found.stepFree, found.warm].some(Boolean) || found.closed.length + found.opened.length > 0
    return { ...found, reply: isFound ? t().offline : t().notFound }
  }
}

const ask = async (text) => {
  const isMyTurn = nextTurn('to')
  update({ status: t().thinking })
  const answer = await understand(text, 'ask')
  if (!isMyTurn()) return
  if (answer.isUnclear) return update({ page: 'closures', status: t().whichOne })
  await applyAnswer(answer)
}

/** Finds the place typed as the start, true if there is one. Leaves the other field alone. */
const findTypedFrom = async (text) => {
  const isMyTurn = nextTurn('from')
  update({ status: t().thinking })
  const answer = named(text) ? { from: named(text).id } : await understand(text, 'from')
  if (!isMyTurn()) return false
  const from = answer.from ?? answer.to // a start can read like a destination: "blood bank ke paas"
  if (!from) {
    update({ status: answer.reply || t().notFound })
    return false
  }
  update({
    ...restart({ from }),
    typing: state.typing.field === 'from' ? { ...NOT_TYPING, wish: state.typing.wish } : state.typing,
    status: t().youAreAt(nameOf(placeById.get(from))),
  })
  return true
}

// Text left in a field counts when the person moves on to the other field.
const settleTyping = (nextField) => {
  const { field, text } = state.typing
  if (!['from', 'to'].includes(field) || field === nextField || !text.trim()) return
  if (field === 'from') typedFrom = findTypedFrom(text)
  else if (named(text)) update(restart({ to: named(text).id }))
  else update({ typing: { ...NOT_TYPING, wish: text } }) // read by the AI once the start is known
}

const submitTrip = async () => {
  const { field, text, wish } = state.typing
  const isTyped = text.trim() !== ''
  const isMyTurn = nextTurn('to')
  if (field === 'from' && isTyped) typedFrom = findTypedFrom(text)
  const hasStart = await typedFrom
  typedFrom = Promise.resolve(true)
  if (!hasStart || !isMyTurn()) return
  const wanted = field === 'to' && isTyped ? text : wish
  if (wanted && isEmergency(wanted)) return actions.goTo(EMERGENCY) // no time to wait for the AI
  if (wanted) return named(wanted) ? actions.goTo(named(wanted).id) : ask(wanted)
  return state.to ? actions.goTo(state.to) : $('to').focus()
}

const readPhoto = async (file, task) => {
  const isMyTurn = nextTurn(task === 'slip' ? 'to' : 'from')
  update({ status: t().reading })
  try {
    const { from, to, reply } = await api('photo', {
      image: await photoToJpeg(file), task, lang: state.lang,
    }, PHOTO_TIMEOUT_MS)
    if (!isMyTurn()) return
    if (task === 'slip' && to) actions.goTo(to, { status: reply })
    else if (task === 'sign' && from) actions.setFrom(from, t().youAreAt(nameOf(placeById.get(from))))
    else update({ status: reply || t().notFound })
  } catch (error) {
    console.warn('Photo could not be read:', error.message)
    if (!isMyTurn()) return
    update({ status: t().failed })
  }
}

// Amazon Transcribe reads speech where the AWS account has it, else the browser does.
const startListening = async () => {
  if (!canTranscribe && canRecognize) return startRecognition(state.lang)
  const { stop, audio } = await startRecording()
  const read = async () => {
    const pcm = await audio
    update({ status: t().thinking })
    return (await api('listen', { audio: pcm, lang: state.lang })).text
  }
  return { stop, text: read() }
}

const MIC_REFUSED = ['not-allowed', 'audio-capture']

const toggleMic = async () => {
  if (recording) return recording.stop()
  try {
    recording = await startListening()
  } catch (error) {
    console.warn('Microphone:', error.message)
    return update({ status: t().noMic })
  }
  update({ status: t().listening })
  const isMyTurn = nextTurn('to')
  try {
    const text = await recording.text
    recording = null
    if (!isMyTurn()) return update({})
    if (!text) return update({ status: t().notFound })
    if (state.page === 'guide') $('message').value = text
    else {
      $('to').value = text
      update({ typing: { field: 'to', text, wish: '' } })
    }
    await ask(text)
  } catch (error) {
    recording = null
    console.warn('Speech could not be read:', error.message)
    update({ status: MIC_REFUSED.includes(error.message) ? t().noMic : t().failed })
  }
}

const voice = createVoice(async (text, lang) => (await api('speak', { text, lang }, VOICE_TIMEOUT_MS)).mp3)

// The person has reached a place, so the guide moves on to the step that follows it.
const followWalk = (node) => {
  const { path, steps } = plan()
  const next = steps.findIndex(({ placeId }, i) => i > 0 && path.indexOf(placeId) > node)
  const step = next === -1 ? steps.length - 1 : next
  update({ step, floor: steps[step].floor })
}

const liveNames = () => ({
  t: t(), goal: nameOf(placeById.get(state.to)),
  shaftAt: (place) => nameOf(BUILDING.shafts.find((s) => s.id === placeById.get(place).shaft)),
})

const miniMap = createMiniMap($('mini-map'), BUILDING)
let sayFirst = ''
const live = createLive(BUILDING, {
  isReady: () => state.mode !== 'walk' || view3d.isSettled(),
  onNode: (node) => followWalk(node),
  onExit: (edge) => {
    const way = wayFrom(BUILDING, edge, state)
    sayFirst = way.through ? `${t().live.newWay} ` : ''
    update(restart({ ...way, status: way.through ? t().live.newWay : '' }))
  },
  onSay: (part, guide) => {
    voice.say(sayFirst + sayingFor(part, guide, liveNames()), state.lang)
    sayFirst = ''
  },
  onFrame: (view) => showPerson(view),
})

// One position moves the 3D view, the round map and the board, so they always agree.
const showPerson = (view) => {
  const { spot, metres, heading, bearing, path, sway } = view
  view3d?.setPerson({ metres, heading, bearing, sway })
  document.body.classList.toggle('is-in-cold', spot.type === 'outdoor')
  const floor = Math.round(spot.level)
  if (floor !== state.floor) update({ floor })
  miniMap.draw({ floor, path, to: state.to, nameOf, texts: t().labels })
  miniMap.place({ ...spot, bearing })
  renderLive(view, liveNames())
  $('here').hidden = !['real', 'pad'].includes(view.kind) || !view.isFacing // not on the landing page
}

const landing = createLanding(BUILDING, {
  onFrame: showPerson,
  onMode: (mode) => { if (state.mode !== mode) update({ mode }) },
})

const openApp = () => {
  if (!isLanding()) return
  landing.stop()
  view3d?.setPerson(null)
  update(restart({ page: 'home', to: null, mode: '3d', status: '' }))
  window.scrollTo({ top: 0 })
  $('home-title').focus({ preventScroll: true }) // the button that was pressed is gone
}

const stopLive = () => {
  if (!state.live) return
  live.stop()
  voice.hush()
  view3d?.setPerson(null)
  state = { ...state, live: null, mode: state.mode === 'walk' ? '3d' : state.mode }
}

const findSensors = async () => {
  try {
    return await openSensors((count) => live.steps(count))
  } catch (error) {
    console.warn('No sensors:', error.message)
    return null
  }
}

let isStarting = false
/** Called from a tap, because phones ask for one before they open sensors and sound. */
const startLive = async (wanted) => {
  if (isStarting) return
  isStarting = true
  voice.unlock()
  stopLive()
  if (wanted === 'real') update({ status: t().live.starting })
  const sensors = wanted === 'real' ? await findSensors().finally(() => { isStarting = false }) : null
  isStarting = false
  if (state.page !== 'guide') return sensors?.close() // the person has gone on meanwhile
  const kind = wanted === 'real' && !sensors ? 'pad' : wanted
  const current = plan()
  if (current.path.length < 2) return sensors?.close()
  const step = state.step === current.steps.length - 1 ? 0 : state.step
  live.start({ kind, sensors, path: current.path, node: nodeBeforeStep(current, step) })
  update({ step, live: kind, mode: view3d ? 'walk' : state.mode, status: kind === 'pad' ? t().live.padHint : '' })
  window.scrollTo({ top: 0 })
  voice.prepare(commonSayings(t()), state.lang)
}

const shareLink = () => {
  const link = new URL(location.pathname, location.origin)
  link.search = new URLSearchParams({ at: state.from, to: state.to, lang: state.lang })
  return `https://wa.me/?text=${encodeURIComponent(`${nameOf(placeById.get(state.to))}: ${link}`)}`
}

const renderPreview = (path, steps, node) => {
  const isShown = view3d !== null && steps.length > 2 && state.mode !== 'walk'
  $('preview').hidden = !isShown
  const wanted = `${path.join()} ${state.step}`
  if (!isShown || state.page !== 'guide' || wanted === previewShown) return
  previewShown = wanted
  view3d.drawPreview($('preview').querySelector('canvas'), node)
}

const renderStage = (current) => {
  const { path, steps } = current
  document.body.classList.toggle('is-live', state.live !== null)
  document.body.classList.toggle('is-landing', isLanding())
  if (!state.live) document.body.classList.remove('is-in-cold')
  const node = path.length > 1 ? nodeBeforeStep(current, state.step) : 0
  const shared = { floor: state.floor, to: state.to, path, nameOf, texts: t().labels }
  if (view3d) {
    view3d.show({
      ...shared, mode: state.mode, lang: state.lang, from: state.from,
      closed: isLanding() ? LANDING.closed : state.closed,
      node, nextNode: path.indexOf(steps[state.step]?.placeId), isTour: isLanding(),
    })
  } else if (!isLanding()) {
    drawMap($('map'), BUILDING, { ...shared, here: path[node] ?? state.from })
  }
  renderPreview(path, steps, node)
}

// A phone may drop the page while the camera is open. Loaded again, it goes on with the same way.
let address = ''
const keepAddress = () => {
  const wanted = new URLSearchParams({ app: '', at: state.from, ...(state.to && { to: state.to }), lang: state.lang }).toString()
  if (wanted === address) return
  address = wanted
  history.replaceState(null, '', `?${wanted}`)
}

function render() {
  const current = plan()
  if (state.live && current.path.length < 2) stopLive()
  if (state.live) live.follow(current.path)
  const from = state.page === 'home' ? whereNow().from : state.from
  const metresTo = distancesFrom(BUILDING, { ...state, from })
  const shared = {
    state, t: t(), nameOf, actions, metresTo, closureName, shafts: BUILDING.shafts,
    from: placeById.get(from), to: placeById.get(state.to),
  }
  if (!isLanding()) keepAddress()
  renderText({ ...shared, isRecording: recording !== null })
  renderPages({
    ...shared, rooms, search, quick: QUICK_PLACES.map((id) => placeById.get(id)),
    warmPlaces: rooms.filter((p) => p.kind === 'warmth' && p.id !== from && Number.isFinite(metresTo(p.id)))
      .sort((a, b) => metresTo(a.id) - metresTo(b.id)),
  })
  renderGuide({
    ...shared, ...current, ahead: aheadOf(current), shareLink: state.to ? shareLink() : '',
  })
  if (isLanding()) renderColdBars(current.ways, t())
  renderStage(current)
  renderStageTools({
    ...shared, has3d: view3d !== null,
    routeFloors: new Set(current.path.length > 1 ? current.steps.map((s) => s.floor) : []),
  })
}

const isWide = matchMedia('(min-width: 64rem)')
const panel = document.querySelector('main')
const LANDING_TEXT = 0.3 // of the width, the walk is seen next to it
let panelEdge = 0 // kept, because the scene asks on every frame
new ResizeObserver(() => { panelEdge = panel.offsetLeft + panel.offsetWidth }).observe(panel)
const leftCover = () => {
  if (!isWide.matches) return 0
  return isLanding() ? innerWidth * LANDING_TEXT : panelEdge
}

// The form works at once. The 3D view takes its place when it has loaded.
// One refused file must not cost the whole 3D world, so the page is loaded again, at most twice.
const load3d = async () => {
  try {
    const scene = await import('./scene.js')
    sessionStorage.removeItem('tries3d')
    return scene
  } catch (error) {
    const tries = Number(sessionStorage.getItem('tries3d'))
    if (tries >= 2) throw error
    sessionStorage.setItem('tries3d', tries + 1)
    location.reload()
    return new Promise(() => {}) // the page goes away now
  }
}

const open3d = async () => {
  try {
    // Boards in the 3D world are painted once, so their letters have to be there before.
    const [{ createScene }] = await Promise.all([
      load3d(), ...FONTS.map((font) => document.fonts.load(font, 'अA')),
    ])
    const stage = document.createElement('div')
    stage.className = 'stage-3d'
    $('map').append(stage)
    view3d = createScene(stage, BUILDING, {
      onPick: (id) => (shaftIds.has(id) ? update({ page: 'closures', status: '' }) : actions.goTo(id)),
      covers: ['floors', 'modes', 'legend'].map($),
      leftCover,
    })
    $('map').replaceChildren(stage)
    if (isLanding()) landing.start(plan().path)
  } catch (error) {
    console.warn('No 3D on this device, showing the flat map:', error)
    openApp()
  }
  render()
}

document.querySelectorAll('[data-page]').forEach((button) => {
  button.onclick = () => update({ page: button.dataset.page, status: '', typing: NOT_TYPING })
})
document.querySelectorAll('[data-mode]').forEach((button) => {
  button.onclick = () => update({ mode: button.dataset.mode })
})
document.querySelectorAll('[data-field]').forEach((input) => {
  const { field } = input.dataset
  input.oninput = () => {
    if (field !== 'filter') nextTurn(field)
    const wish = field === 'from' ? state.typing.wish : ''
    update({ status: '', typing: { field, text: input.value, wish } })
  }
  input.onfocus = () => {
    settleTyping(field)
    input.select()
  }
})
$('trip').onsubmit = (event) => {
  event.preventDefault()
  submitTrip()
}
$('swap').onclick = async () => {
  settleTyping(null)
  await typedFrom
  stopLive()
  const [{ wish }, to] = [state.typing, state.from]
  if (wish) {
    if (await findTypedFrom(wish)) update(restart({ to }))
  } else if (state.to) update(restart({ from: state.to, to: state.from, status: '' }))
}
$('follow-up').onsubmit = (event) => {
  event.preventDefault()
  const text = $('message').value
  $('message').value = ''
  ask(text)
}
$('emergency').onclick = () => actions.goTo(EMERGENCY)
document.querySelectorAll('.lang').forEach((button) => {
  button.onclick = () => update({ lang: state.lang === 'hi' ? 'en' : 'hi', status: '', typing: NOT_TYPING })
})
document.querySelectorAll('.open-app').forEach((button) => { button.onclick = openApp })
$('resume').onclick = () => update({ page: 'guide', status: '', typing: NOT_TYPING })
$('end').onclick = () => {
  nextTurn('to')
  const { from } = whereNow() // before the guidance stops
  stopLive()
  update(restart({ from, to: null, page: 'home', status: '' }))
}
$('step-free').onchange = ({ target }) => update(restart({ stepFree: target.checked, ...whereNow({ stepFree: target.checked }) }))
$('previous').onclick = () => actions.goToStep(state.step - 1)
$('next').onclick = () => actions.goToStep(state.step + 1)
$('speak').onclick = () => {
  voice.unlock()
  voice.say($('step-text').textContent, state.lang)
}
$('go').onclick = () => startLive('real')
$('walk').onclick = () => startLive('demo')
$('live-stop').onclick = () => {
  stopLive()
  update({ status: '' })
}
$('live-go').onclick = () => {
  if (!live.isFacing()) return live.face()
  if (!live.hasArrived()) return live.changeFloor()
  stopLive() // the next desk starts from this one
  update(restart({ from: state.to, to: null, page: 'home', status: t().youAreAt(nameOf(placeById.get(state.to))) }))
  $('to').focus()
}
$('mini').onclick = () => update({ mode: '3d' })
$('here').onclick = () => askWhere({
  spots: spotsNear(BUILDING, live.spot()), t: t(), nameOf,
  onPick: (id) => {
    if (!state.live || live.putAt(id)) return
    sayFirst = `${t().live.newWay} `
    update(restart({ from: id, status: t().live.newWay }))
  },
})
document.querySelectorAll('[data-turn]').forEach((button) => {
  button.onclick = () => live.turn(button.dataset.turn)
})
$('pad-walk').onpointerdown = () => live.setWalking(true)
;['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach((name) =>
  $('pad-walk').addEventListener(name, () => live.setWalking(false)))
const isPadKey = ({ key, target }) =>
  state.live === 'pad' && ['ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(key) && !target.closest?.('input, dialog')
addEventListener('keydown', (event) => {
  if (!isPadKey(event)) return
  event.preventDefault()
  if (event.key === 'ArrowUp') live.setWalking(true)
  else if (!event.repeat) live.turn(event.key === 'ArrowLeft' ? 'left' : 'right')
})
addEventListener('keyup', ({ key }) => { if (key === 'ArrowUp') live.setWalking(false) })
addEventListener('blur', () => live.setWalking(false))
// A tap that was taken is also felt, where the phone can do that. Not a finger that only scrolls a
// list, and not during a walk: there a buzz means "turn here" or "wrong way".
const TICK_MS = 8
addEventListener('click', ({ target }) => {
  if (!state.live && target.closest?.('button:enabled, .button, .switch')) navigator.vibrate?.(TICK_MS)
}, true) // before the button's own handler, so that "Start walking" still ticks
// The round buttons go down with the arrow keys, so that somebody at a desk sees what a key does.
const PAD_BUTTONS = { ArrowUp: '#pad-walk', ArrowLeft: '#pad [data-turn=left]', ArrowRight: '#pad [data-turn=right]' }
const showPadKey = (event) => {
  if (!PAD_BUTTONS[event.key]) return
  const isDown = event.type === 'keydown' && isPadKey(event)
  document.querySelector(PAD_BUTTONS[event.key]).classList.toggle('is-down', isDown)
}
addEventListener('keydown', showPadKey)
addEventListener('keyup', showPadKey)
addEventListener('blur', () => document.querySelectorAll('#pad .is-down').forEach((button) => button.classList.remove('is-down')))
$('zoom-in').onclick = () => view3d.zoom(1 / ZOOM_STEP)
$('zoom-out').onclick = () => view3d.zoom(ZOOM_STEP)
$('fit').onclick = () => view3d.showAll()
document.querySelectorAll('.mic').forEach((button) => { button.onclick = toggleMic })
document.querySelectorAll('input[type=file]').forEach((input) => {
  input.onchange = () => {
    const [file] = input.files
    if (file) readPhoto(file, input.dataset.task)
    input.value = ''
  }
})

render()
open3d()
syncReports()
setInterval(() => { if (!document.hidden) syncReports() }, REPORTS_REFRESH_MS)
navigator.serviceWorker?.register('sw.js')
  .catch((error) => console.warn('Offline mode is off:', error.message))
