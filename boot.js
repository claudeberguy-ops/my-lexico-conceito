/* My Lexico Conceito — boot (conceito-1.2).
   1) Aplica tema/fonte/movimento salvos antes de pintar (sem piscar),
      lendo o estado local próprio do Conceito.
   2) Registra o service worker para funcionar offline depois do
      primeiro acesso, com atualização controlada: a versão nova só
      entra quando a pessoa aceita (nada de trocar no meio do estudo).
   No APK Conceito (file:///android_asset, ponte AndroidBridge) os
   assets já são offline e não há service worker. */
(function () {
  'use strict';
  var STORAGE_KEY = 'my-lexico-conceito-v1';
  try {
    var state = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    var st = state.settings || {};
    var dark = st.theme === 'dark' ||
      ((!st.theme || st.theme === 'system') &&
        matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.motion =
      st.motion === 'reduced' ? 'reduced' : 'auto';
    if (st.motion === 'reduced')
      document.documentElement.classList.add('reduce-motion');
    var font = Number(st.font);
    if (Number.isFinite(font) && font > 0)
      document.documentElement.style.setProperty(
        '--font-scale', String(Math.min(1.3, Math.max(0.84, font))));
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#08161d' : '#0b212b';
  } catch (e) { /* primeira visita: vale o padrão do CSS */ }

  var boot = {
    version: 'conceito-1.2',
    registration: null,
    updateAvailable: false,
    applyUpdate: function () { return false; },
    checkForUpdate: function () { return Promise.resolve(false); },
  };
  if (typeof window !== 'undefined') window.__lexicoConceitoBoot = boot;

  var isApk = typeof window !== 'undefined' &&
    (!!window.AndroidBridge || !!window.AndroidTTS ||
     location.protocol === 'file:');
  var canServiceWorker = 'serviceWorker' in navigator && !isApk &&
    (location.protocol === 'https:' ||
     location.hostname === 'localhost' ||
     location.hostname === '127.0.0.1');
  if (!canServiceWorker) return;

  addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    window.__lexicoConceitoInstallPrompt = event;
    dispatchEvent(new CustomEvent('lexico-conceito:install-available'));
  });

  addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      boot.registration = reg;
      var prompted = false;
      var reloading = false;

      boot.applyUpdate = function () {
        var waiting = reg.waiting;
        if (!waiting) return false;
        navigator.serviceWorker.addEventListener('controllerchange',
          function () {
            if (reloading) return;
            reloading = true;
            location.reload();
          });
        waiting.postMessage({ type: 'SKIP_WAITING' });
        /* Se o controllerchange não vier (ex.: aba sem controle),
           recarrega mesmo assim depois de um instante. */
        setTimeout(function () {
          if (!reloading) { reloading = true; location.reload(); }
        }, 1200);
        return true;
      };
      boot.checkForUpdate = function () {
        return reg.update().then(function () { return boot.updateAvailable; })
          .catch(function () { return false; });
      };

      function offerUpdate() {
        if (prompted || !reg.waiting || !navigator.serviceWorker.controller)
          return;
        prompted = true;
        boot.updateAvailable = true;
        dispatchEvent(new CustomEvent('lexico-conceito:update-available', {
          detail: { applyUpdate: boot.applyUpdate, version: boot.version },
        }));
        /* Aviso visível usando o toast do app, quando ele já carregou.
           A troca só acontece no clique da pessoa. */
        if (typeof window.toast === 'function')
          window.toast('Nova versão do My Lexico Conceito disponível.',
            'Atualizar', boot.applyUpdate);
      }

      if (reg.waiting) offerUpdate();
      reg.addEventListener('updatefound', function () {
        var sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', function () {
          if (sw.state === 'installed') offerUpdate();
        });
      });

      /* Procura versão nova ao voltar para a aba, no máximo 1x/hora.
         Só procura; quem decide atualizar é a pessoa. */
      var lastCheck = Date.now();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible') return;
        if (Date.now() - lastCheck < 60 * 60 * 1000) return;
        lastCheck = Date.now();
        boot.checkForUpdate();
      });
    }).catch(function () { /* segue online normalmente, sem offline */ });
  });
})();
