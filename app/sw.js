/* Gatecheck's service worker: keeps the app usable offline and receives files from Android's share menu.
   web/build.js fills in the version (a hash of every file) and the list of files. Nothing here sends data anywhere. */
const CACHE = 'gatecheck-0108c12df15c';
const FILES = ["apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "./", "manifest.webmanifest", "vendor/fonts/barlow-condensed-latin-500-normal.woff2", "vendor/fonts/barlow-condensed-latin-600-normal.woff2", "vendor/fonts/barlow-condensed-latin-700-normal.woff2", "vendor/fonts/fonts.css", "vendor/fonts/ibm-plex-mono-latin-400-normal.woff2", "vendor/fonts/ibm-plex-mono-latin-500-normal.woff2", "vendor/fonts/ibm-plex-mono-latin-600-normal.woff2", "vendor/fonts/public-sans-latin-400-normal.woff2", "vendor/fonts/public-sans-latin-500-normal.woff2", "vendor/fonts/public-sans-latin-600-normal.woff2", "vendor/pdfjs-3.11.174/pdf.min.js", "vendor/pdfjs-3.11.174/pdf.worker.min.js"];
const HOME = new URL('./', self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILES.map(f => new Request(new URL(f, HOME), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('gatecheck-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// The newest page when online; the saved one when offline or when the network takes too long.
async function page(req) {
  const saved = async () => (await caches.open(CACHE)).match(HOME);
  let timer;
  const late = new Promise(ok => { timer = setTimeout(async () => { const s = await saved(); if (s) ok(s); }, 4000); });
  const net = fetch(HOME, { cache: 'no-cache' }).then(async r => r.ok ? r : (await saved()) || r);
  try { return await Promise.race([net, late]); }
  catch (err) { const s = await saved(); if (s) return s; throw err; }
  finally { clearTimeout(timer); }
}

// Shared files wait here, in memory only, until the page that opens asks for them.
let shared = null;
async function receive(req) {
  let q = 'shared=1';
  try {
    const files = (await req.formData()).getAll('files').filter(f => f && typeof f !== 'string');
    if (files.length) shared = files;
  } catch (err) { q = 'shared=error'; }
  return Response.redirect(HOME + '?' + q, 303);
}
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'take-shared' || !e.ports[0]) return;
  e.ports[0].postMessage({ files: shared || [] });
  shared = null;
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (!url.href.startsWith(HOME)) return;
  if (req.method === 'POST' && url.pathname === new URL('share', HOME).pathname) { e.respondWith(receive(req)); return; }
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') { if (url.pathname === new URL(HOME).pathname || url.pathname === new URL('index.html', HOME).pathname) e.respondWith(page(req)); return; }
  e.respondWith((async () => (await (await caches.open(CACHE)).match(req, { ignoreSearch: true })) || fetch(req))());
});
