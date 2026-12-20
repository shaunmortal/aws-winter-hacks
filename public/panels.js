// Draws the menu, the pages and the map tools from the state of the app. The guide is in guide.js.
import { groupBy } from './group.js'
export const $ = (id) => document.getElementById(id)
const PAGES = ['home', 'places', 'closures', 'warmth', 'guide']
const MAX_MATCHES = { home: 6, places: 40 }

/** "A021, Ground floor". Rooms without a name of their own have the number in their name. */
export const roomAt = (place, t) =>
  [!place.group && place.number, t.floors[place.floor]].filter(Boolean).join(', ')

export const create = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children)
  return element
}

/** One line of a directory board: room number, name and floor, and how far it is. */
const placeButton = (place, { t, nameOf, onPick, metres }) =>
  create('button', { type: 'button', className: 'place', onclick: () => onPick(place.id) },
    create('span', { className: `number number-${place.kind}`, textContent: place.number ?? '' }),
    create('span', { className: 'name' }, create('b', { textContent: nameOf(place) }),
      create('small', { textContent: t.floors[place.floor] })),
    ...(Number.isFinite(metres) ? [create('span', { className: 'far', textContent: t.metres(metres) })] : []))

export const renderText = ({ state, t, isRecording }) => {
  document.documentElement.lang = state.lang
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t] })
  $('from').placeholder = t.fromExample
  $('to').placeholder = t.toExample
  $('filter').placeholder = t.filter
  $('message').placeholder = t.followUp
  document.querySelectorAll('.mic').forEach((button) => button.setAttribute('aria-pressed', String(isRecording)))
  ;[
    ['zoom-in', t.zoomIn], ['zoom-out', t.zoomOut], ['fit', t.fit], ['swap', t.swap], ['mini', t.showMap],
    ['look-ahead', t.showAhead], ['pad-walk', t.live.walk],
  ].forEach(([id, text]) => $(id).setAttribute('aria-label', text))
  document.querySelectorAll('[data-turn]').forEach((button) =>
    button.setAttribute('aria-label', t.live.actions[button.dataset.turn]))
  $('go').querySelector('span').textContent = t.live.start
  $('live-stop').textContent = t.live.stop
}

const renderHome = ({ state, t, nameOf, from, to, quick, search, metresTo, actions }) => {
  const { field, text, wish } = state.typing
  if (field !== 'from') $('from').value = nameOf(from)
  if (field !== 'to') $('to').value = wish || (to ? nameOf(to) : '')
  const isSearching = field !== 'filter' && text.trim() !== ''
  const matches = isSearching ? search(text).slice(0, MAX_MATCHES.home) : []
  const pick = (id) => (field === 'from' ? actions.setFrom(id) : actions.goTo(id))
  $('matches').replaceChildren(...(isSearching && matches.length === 0
    ? [create('p', { className: 'note', textContent: t.noMatch })]
    : matches.map((p) => placeButton(p, {
      t, nameOf, onPick: pick, metres: field === 'from' ? undefined : metresTo(p.id),
    }))))
  $('page-home').classList.toggle('is-typing', isSearching)
  $('quick').replaceChildren(...quick.map((p) =>
    placeButton(p, { t, nameOf, onPick: actions.goTo, metres: metresTo(p.id) })))
}

// All rooms, folded up by floor and block. They only change with the language.
let listedIn = ''
const renderPlaces = ({ state, t, nameOf, rooms, search, metresTo, actions }) => {
  const isFiltering = state.typing.field === 'filter' && state.typing.text.trim() !== ''
  const options = { t, nameOf, onPick: actions.goTo }
  if (state.typing.field !== 'filter') $('filter').value = ''
  const found = isFiltering ? search(state.typing.text).slice(0, MAX_MATCHES.places) : []
  const askButton = () => create('button', {
    type: 'button', className: 'primary', textContent: t.askAi, onclick: () => actions.ask(state.typing.text),
  })
  $('found').replaceChildren(...found.map((p) => placeButton(p, { ...options, metres: metresTo(p.id) })), ...(isFiltering ? [askButton()] : []))
  $('all-places').hidden = isFiltering
  if (listedIn === state.lang) return
  listedIn = state.lang
  const groups = groupBy(rooms.filter((p) => p.number), (p) => `${p.block}${p.floor}`)
  $('all-places').replaceChildren(...[...groups.values()].map((found) => create('details', {},
    create('summary', { textContent: t.block(found[0].block, t.floors[found[0].floor], found.length) }),
    create('div', { className: 'places' },
      ...found.map((p) => placeButton(p, options))))))
}

const closureRow = ({ id, name, since, t, actions }) => {
  const isClosed = since !== undefined
  return create('div', { className: `closure ${isClosed ? 'is-closed' : ''}` },
    create('p', {}, create('b', { textContent: name }),
      create('small', { textContent: isClosed ? t.closedSince(Math.floor((Date.now() - since) / 60_000)) : t.works })),
    create('button', {
      type: 'button', textContent: isClosed ? t.markOpen : t.markClosed,
      onclick: () => actions.setClosed([id], !isClosed),
    }))
}

const renderClosures = ({ state, t, nameOf, shafts, closureName, actions }) => {
  const since = new Map(state.closures.map(({ id, at }) => [id, at]))
  const row = (id, named) => closureRow({ id, name: nameOf(named), since: since.get(id), t, actions })
  const ways = state.closures.filter(({ id }) => !shafts.some((s) => s.id === id))
  const open = shafts.filter((s) => !since.has(s.id))
  $('closures').replaceChildren(
    ...shafts.filter((s) => since.has(s.id)).map((s) => row(s.id, s)),
    ...ways.map(({ id }) => row(id, closureName(id))),
    ...open.map((s) => row(s.id, s)))
}

const renderWarmth = ({ t, nameOf, warmPlaces, metresTo, actions }) =>
  $('warm-places').replaceChildren(...warmPlaces.map((place) =>
    placeButton(place, { t, nameOf, onPick: actions.goTo, metres: metresTo(place.id) })))

const PAGE_RENDERERS = { home: renderHome, places: renderPlaces, closures: renderClosures, warmth: renderWarmth }

export const renderPages = (view) => {
  const { state } = view
  PAGES.forEach((page) => { $(`page-${page}`).hidden = page !== state.page })
  $('landing').hidden = state.page !== 'landing'
  document.querySelectorAll('nav [data-page]').forEach((button) => {
    const isCurrent = button.dataset.page === state.page
    if (isCurrent) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
  $('status').textContent = state.status
  $('closed-count').hidden = state.closures.length === 0
  $('closed-count').textContent = state.closures.length
  PAGE_RENDERERS[state.page]?.(view)
}

export const renderStageTools = ({ state, t, has3d, routeFloors, actions }) => {
  const isWalk = state.mode === 'walk'
  const isLive = state.live !== null
  ;['floors', 'legend'].forEach((id) => { $(id).hidden = isWalk || isLive })
  $('modes').hidden = isWalk || !has3d
  $('look-ahead').hidden = !isLive
  $('live').hidden = !isLive && state.page !== 'landing'
  $('mini').hidden = !isWalk && has3d
  $('floors').replaceChildren(...t.floors.map((name, floor) => {
    const [first, ...rest] = name.split(' ')
    const button = create('button', { type: 'button', onclick: () => actions.showFloor(floor) },
      first, create('span', { textContent: rest.join(' ') }))
    button.setAttribute('aria-pressed', String(state.floor === floor))
    button.classList.toggle('is-on-route', routeFloors.has(floor))
    return button
  }))
  document.querySelectorAll('[data-mode]').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode)))
  const key = (className, text) => create('span', {}, create('i', { className }), text)
  $('legend').replaceChildren(...(routeFloors.size > 0
    ? [key('line line-warm', t.keyWarm), key('line line-cold', t.keyCold)]
    : Object.entries(t.kinds).map(([kind, name]) => key(`dot dot-${kind}`, name))))
}
