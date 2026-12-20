// Network first, so visitors get the newest map. The saved copy is used when offline.
const CACHE = 'wayfinder-v8'
const APP_FILES = [
  '/', '/styles.css', '/app.js', '/panels.js', '/guide.js', '/plan.js', '/rooms.js', '/building.js', '/directions.js', '/map.js',
  '/media.js', '/route.js', '/search.js', '/message.js', '/strings.js', '/icon.svg', '/icons.svg',
  '/app.webmanifest', '/walk-path.js', '/floor-plan.js', '/scene.js', '/scene-building.js',
  '/scene-labels.js', '/scene-outdoors.js', '/scene-rooms.js', '/scene-route.js',
  '/scene-shapes.js', '/scene-textures.js', '/vendor/three.js',
]

self.addEventListener('install', (event) => {
  self.skipWaiting() // or an old saved copy would answer until every tab is closed
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_FILES)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) =>
    Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))))
})

// Saved by path, because a QR link such as /?at=reception is the same page as /
const fetchAndSave = async (request, path) => {
  const response = await fetch(request)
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
