// Network first, so visitors get the newest map. The saved copy is used when offline.
const CACHE = 'wayfinder-v13'
const PATIENCE_MS = 4000
const SAVED_FIRST_MS = 30_000
// The files of `npm run build`. From the unbundled sources this list cannot be saved, and the app
// simply needs the internet.
const APP_FILES = [
  '/', '/styles.css', '/landing.css', '/fonts/anek-devanagari.woff2', '/fonts/anek-latin.woff2', '/app.js', '/shared.js', '/scene.js', '/vendor/three.js', '/icon.svg', '/icons.svg',
  '/app.webmanifest',
]

// One after the other, because a small server refuses many requests at once.
const saveApp = async () => {
  const cache = await caches.open(CACHE)
  for (const file of APP_FILES) await cache.add(file)
}

self.addEventListener('install', (event) => {
  self.skipWaiting() // or an old saved copy would answer until every tab is closed
  event.waitUntil(saveApp())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) =>
    Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))))
})

// Saved by path, because a QR link such as /?at=reception is the same page as /
const fetchAndSave = async (request, path) => {
  const response = await fetch(request)
  if (response.status >= 500 || response.status === 429) throw new Error(`Server is busy: ${response.status}`) // the saved copy helps
  if (response.ok) {
    const copy = response.clone()
    caches.open(CACHE).then((cache) => cache.put(path, copy))
      .catch((error) => console.warn('Not saved on this phone:', error.message)) // storage can be full
  }
  return response
}

// With one bar of signal a request can hang for minutes, so the saved copy takes over after a while.
// After that, the other files of the page do not wait again.
let savedUntil = 0
const savedAfter = (path, isAnswered) => new Promise((resolve) => {
  setTimeout(async () => {
    if (isAnswered()) return
    const saved = await caches.match(path)
    if (!saved) return
    savedUntil = Date.now() + SAVED_FIRST_MS
    resolve(saved)
  }, Date.now() < savedUntil ? 0 : PATIENCE_MS)
})

self.addEventListener('fetch', (event) => {
  const { pathname, origin } = new URL(event.request.url)
  const isAppFile = event.request.method === 'GET' && origin === location.origin &&
    !pathname.startsWith('/api/')
  if (!isAppFile) return
  let isAnswered = false
  const answer = fetchAndSave(event.request, pathname)
    .catch(async () => (await caches.match(pathname)) ?? Response.error())
    .finally(() => { isAnswered = true })
  event.respondWith(Promise.race([answer, savedAfter(pathname, () => isAnswered)]))
})
