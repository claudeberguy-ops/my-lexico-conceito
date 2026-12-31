/* My Lexico Conceito — service worker conceito-1.3.
   Offline depois do primeiro acesso; atualização só quando a pessoa
   aceita no aviso (SKIP_WAITING), nunca no meio do estudo.
   Cache próprio (conceito-1.3): a limpeza apaga só caches antigos do
   Conceito, nunca o cache do My Lexico principal na mesma origem. */
const CACHE = 'conceito-1.3';
const ASSETS = ['./', 'index.html', 'privacy.html', 'boot.js', 'style.css',
  'core.js', 'drive-config.js', 'anki.js', 'app.js', 'parity.js',
  'data.json', 'manifest.webmanifest', 'icon.svg',
  'icon-192.png', 'icon-512.png'];
self.addEventListener('install', event => {
  /* Sem skipWaiting aqui: a versão nova espera a pessoa aceitar. */
  event.waitUntil(caches.open(CACHE).then(cache =>
    Promise.all(ASSETS.map(asset => cache.add(asset).catch(() => {})))));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION' && event.ports?.[0])
    event.ports[0].postMessage({ cache: CACHE });
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(k => k !== CACHE &&
        (k.startsWith('conceito-') || k.startsWith('my-lexico-conceito-')))
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  /* Rede primeiro (com timeout) para não prender em versão velha;
     sem rede, cai para o cache. Navegação (inclusive atalhos
     #/review, #/history, #/search, #/settings, #/add) volta para o
     index.html em cache, e a rota hash é resolvida no app. */
  const network = fetch(request).then(response => {
    if (response.ok && response.status === 200) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  });
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), 3500));
  event.respondWith(Promise.race([network, timeout]).catch(() =>
    caches.match(request, { ignoreSearch: true })
      .then(cached => cached ||
        (request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
