// "I am here": steps are counted, so the app can be some metres off. One look at the number on
// the nearest door puts that right.
import { $ } from './panels.js'

const isDoor = ({ id }) => id.startsWith('door-')
const canBeRead = (place) => Boolean(place.number || place.shaft || isDoor(place) || place.kind !== 'junction')

/** Spots on the floor of the person, nearest first: { id, places }. `id` is where they stand,
 *  `places` are the doors, lifts and stairs that can be seen from there. */
export const spotsNear = ({ places, links }, { x, z, level }) => {
  const floor = Math.round(level)
  const placeById = new Map(places.map((place) => [place.id, place]))
  const doorsAt = (id) => links.filter(({ a, b }) => a === id || b === id)
    .map(({ a, b }) => placeById.get(a === id ? b : a)).filter(({ number }) => number)
  return places.filter((place) => place.floor === floor && !place.number)
    .map((place) => ({
      id: place.id, away: Math.hypot(place.x - x, place.z - z),
      places: [place, ...doorsAt(place.id)].filter(canBeRead),
    }))
    .filter((spot) => spot.places.length > 0)
    .toSorted((one, other) => one.away - other.away)
}

const capital = (text) => text[0].toUpperCase() + text.slice(1)

const spotButton = ({ id, places }, nameOf) => {
  const numbers = places.filter(({ number }) => number).map(({ number }) => number)
  const names = places.filter(({ kind, shaft }) => kind !== 'room' && (kind !== 'junction' || shaft || numbers.length === 0))
    .map((place) => capital(nameOf(place)))
  const button = document.createElement('button')
  button.value = id // a button in a dialog closes it and gives its value
  const lines = numbers.length > 0 ? [numbers.join(' · '), names.join(', ')] : [names.join(', '), '']
  button.append(...['b', 'small'].map((tag, i) => Object.assign(document.createElement(tag), { textContent: lines[i] })))
  return button
}

/** Asks for the door somebody stands at. onPick(id) is called with the spot in front of it. */
export const askWhere = ({ spots, t, nameOf, onPick }) => {
  const dialog = $('where')
  $('where-title').textContent = t.hereTitle
  $('where-note').textContent = t.hereNote
  $('where-cancel').textContent = t.hereCancel
  $('where-spots').replaceChildren(...spots.map((spot) => spotButton(spot, nameOf)))
  dialog.returnValue = ''
  dialog.onclose = () => { if (dialog.returnValue) onPick(dialog.returnValue) }
  dialog.showModal()
  $('where-spots').scrollTop = 0
}
