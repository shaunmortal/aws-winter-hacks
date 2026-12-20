// Network first, so visitors get the newest map. The saved copy is used when offline.
const CACHE = 'wayfinder-v12'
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
  if (response.status >= 500) throw new Error(`Server is busy: ${response.status}`) // the saved copy helps
  if (response.ok) await (await caches.open(CACHE)).put(path, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { pathname, origin } = new URL(event.request.url)
  const isAppFile = event.request.method === 'GET' && origin === location.origin &&
    !pathname.startsWith('/api/')
  if (!isAppFile) return
  event.respondWith(fetchAndSave(event.request, pathname).catch(async () =>
    (await caches.match(pathname)) ?? Response.error()))
})
