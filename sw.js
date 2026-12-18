// Service worker di Dispensa: app disponibile anche offline e notifiche push.
const VERSIONE = '1.0.0-880b8cfca9';
const CACHE = 'dispensa-' + VERSIONE;
const FILE = [
  "./",
  "./app.css",
  "./app.js",
  "./fonts/bricolage.woff2",
  "./fonts/doto.woff2",
  "./icons/apple-touch-icon.png",
  "./icons/badge-96.png",
  "./icons/icona-192.png",
  "./icons/icona-512.png",
  "./icons/icona-maskable-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./zxing_reader.wasm"
];

self.addEventListener('install', evento => {
  evento.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys()
      .then(nomi => Promise.all(nomi.filter(n => n.startsWith('dispensa-') && n !== CACHE && n !== 'dispensa-config').map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', evento => {
  const req = evento.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // server, immagini dei prodotti: sempre dalla rete
  if (req.mode === 'navigate') {
    evento.respondWith(caches.match('./index.html').then(r => r || fetch(req)));
    return;
  }
  evento.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});

async function ultimaDalServer() {
  const cache = await caches.open('dispensa-config');
  const r = await cache.match('config.json');
  if (!r) return null;
  const cfg = await r.json();
  const risposta = await fetch(cfg.url, {
    method: 'POST',
    body: JSON.stringify({ azione: 'ultimaNotifica', token: cfg.token }),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    credentials: 'omit'
  });
  const j = await risposta.json();
  return j && j.ok ? j.notifica : null;
}

self.addEventListener('push', evento => {
  evento.waitUntil((async () => {
    let m = null;
    try { m = evento.data ? evento.data.json() : null; } catch (e) { m = null; }
    if (!m) { try { m = await ultimaDalServer(); } catch (e) { m = null; } }
    if (!m) m = { titolo: 'Dispensa', testo: 'Ci sono prodotti in scadenza: apri l\'app per vederli.', tag: 'dispensa' };
    await self.registration.showNotification(m.titolo || 'Dispensa', {
      body: m.testo || '',
      tag: m.tag || 'dispensa',
      renotify: true,
      icon: 'icons/icona-192.png',
      badge: 'icons/badge-96.png',
      lang: 'it',
      data: { url: m.url || './' },
      requireInteraction: !!m.urgente
    });
  })());
});

self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  const destinazione = new URL((evento.notification.data && evento.notification.data.url) || './', self.registration.scope).href;
  evento.waitUntil((async () => {
    const finestre = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const f of finestre) {
      if (f.url.startsWith(self.registration.scope)) {
        f.postMessage({ tipo: 'apri', url: destinazione });
        return f.focus();
      }
    }
    return self.clients.openWindow(destinazione);
  })());
});
