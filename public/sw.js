// Only for the app on the home screen (src/lib/install.ts): keeps the files of the app, so it opens without the internet.
// Answers of the server (/api) are never kept: they are somebody's data.
const CACHE = 'pulsora-files';
const PATIENCE = 500;

/** Keeps a new version of the page together with its files, all or nothing, and drops the files of the old one. */
async function keepPage(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const files = [...new Set([...html.matchAll(/(?:src|href)="(\/(?:assets\/[^"]+|theme\.js))"/g)].map((match) => match[1]))];
  await Promise.all(files.map(async (file) => {
    if (file.startsWith('/assets/') && (await cache.match(file))) return;
    const answer = await fetch(file);
    if (!answer.ok) throw new Error(file);
    await cache.put(file, answer);
  }));
  await cache.put('/', response);
  for (const { url } of await cache.keys()) {
    const { pathname } = new URL(url);
    if (/^\/assets\/.+\.(js|css)$/.test(pathname) && !files.includes(pathname)) await cache.delete(url);
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(fetch('/').then((response) => (response.ok ? keepPage(response) : Promise.reject(new Error('no page')))));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** The network first, so a new version is never missed; the kept page when there is none or it is too slow. */
async function page(event) {
  const kept = await caches.match('/');
  let saving;
  const loading = fetch(event.request).then((response) => {
    if (response.ok && new URL(event.request.url).pathname === '/') saving = keepPage(response.clone()).catch(() => {});
    return response;
  });
  // The kept page may be on the screen long before the network answers; the new one is still saved then.
  event.waitUntil(loading.then(() => saving, () => {}));
  if (!kept) return loading;
  const slow = new Promise((resolve) => setTimeout(resolve, PATIENCE, kept));
  return Promise.race([loading.catch(() => kept), slow]);
}

/** Files of /assets never change under one name; the others are asked for again and kept for later. */
async function file(request, pathname) {
  const kept = await caches.match(request);
  if (kept && pathname.startsWith('/assets/')) return kept;
  try {
    const response = await fetch(request);
    // Outside /assets a missing file gets the page instead of an error; that must not be kept in its place.
    if (response.ok && !response.headers.get('content-type')?.includes('text/html')) await (await caches.open(CACHE)).put(request, response.clone());
    return response;
  } catch (error) {
    if (kept) return kept;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin || pathname.startsWith('/api/') || pathname.startsWith('/cdn-cgi/')) return;
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (/^\/assets\/|^\/(theme\.js|dots\.woff2|icon[^/]*|manifest\.webmanifest)$/.test(pathname)) event.respondWith(file(request, pathname));
});
