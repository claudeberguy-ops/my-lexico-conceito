'use strict';
/* My Lexico Conceito — conceito paralelo, do zero.
   Atlas pessoal de inglês/japonês. Revisão manual. Base local própria. */
const KEY = 'my-lexico-conceito-v1';
const CATS = {
  en: [
    { id: 'texto', title: 'Texto com áudio', kind: 'texts', icon: '🎧' },
    { id: 'palavras', title: 'Palavras soltas', kind: 'words', icon: '🔤' },
    { id: 'collocations', title: 'Collocations', kind: 'expr', icon: '🧲' },
    { id: 'chunks', title: 'Chunks', kind: 'expr', icon: '🧩' },
    { id: 'phrasal', title: 'Phrasal verbs', kind: 'expr', icon: '🚀' },
    { id: 'idioms', title: 'Idioms', kind: 'expr', icon: '💬' },
  ],
  ja: [
    { id: 'texto', title: 'Texto com áudio', kind: 'texts', icon: '🎧' },
    { id: 'hiragana', title: 'Hiragana', kind: 'words', icon: 'あ' },
    { id: 'katakana', title: 'Katakana', kind: 'words', icon: 'ア' },
    { id: 'kanji', title: 'Kanji', kind: 'words', icon: '漢' },
    { id: 'expressoes', title: 'Expressões', kind: 'words', icon: '🗣️' },
  ],
};
const LANGS = { en: { label: 'English', speech: 'en-US', flag: 'EN' }, ja: { label: '日本語', speech: 'ja-JP', flag: 'JP' } };
const GOJUON = ['あ','か','さ','た','な','は','ま','や','ら','わ'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim().toLowerCase();
const todayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fmtDate = ts => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

function blankState() {
  return { version: 1, onboarded: false, items: [], texts: [], history: [],
    settings: { theme: 'system', font: 1, motion: 'auto', rate: 0.95 },
    lastOpen: null };
}
let S;
try { S = Object.assign(blankState(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
catch { S = blankState(); }
S.settings = Object.assign(blankState().settings, S.settings || {});
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Não consegui salvar neste aparelho.'); } }
function log(type, label, lang) {
  S.history.unshift({ id: uid(), ts: Date.now(), type, label, lang: lang || '' });
  S.history = S.history.slice(0, 800);
}
const itemsOf = (lang, cat) => S.items.filter(i => i.lang === lang && (!cat || i.cat === cat));
const textsOf = lang => S.texts.filter(t => t.lang === lang);
const catOf = (lang, id) => CATS[lang].find(c => c.id === id);
const pendingCount = lang => itemsOf(lang).filter(i => !i.learned).length +
  textsOf(lang).reduce((n, t) => n + t.newWords.filter(w => !t.learnedWords.some(x => norm(x) === norm(w))).length, 0);

let route = { name: 'home', lang: 'en' };
let review = null; // sessão de revisão manual
let reader = null; // {textId, mode, playing, idx, sentences}
let selection = '';

function applyPrefs() {
  const dark = S.settings.theme === 'dark' ||
    (S.settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.motion = S.settings.motion === 'reduced' ? 'reduced' : 'auto';
  document.documentElement.style.setProperty('--font-scale', S.settings.font);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { applyPrefs(); });

const ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  book: '<path d="M4 4h13a3 3 0 013 3v13H7a3 3 0 01-3-3z"/><path d="M4 17a3 3 0 013-3h13"/>',
  review: '<path d="M4 12a8 8 0 0114-5l2 2"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 01-14 5l-2-2"/><path d="M4 20v-5h5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  gear: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  sound: '<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
};
const ico = n => `<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[n]}</svg></span>`;

function toast(msg, actionLabel, actionFn) {
  const root = document.getElementById('toast-root'); root.replaceChildren();
  const el = document.createElement('div'); el.setAttribute('role','status'); el.setAttribute('aria-live','polite');
  el.className = 'toast'; el.textContent = msg;
  if (actionLabel) {
    const b = document.createElement('button'); b.textContent = actionLabel;
    b.onclick = () => { actionFn && actionFn(); el.remove(); };
    el.appendChild(b);
  }
  root.appendChild(el);
  setTimeout(() => el.remove(), actionLabel ? 6000 : 2600);
}

/* ---------------- navegação / casca ---------------- */
function go(r) { stopSpeech(); reader = null; selection = ''; route = Object.assign({ lang: route.lang || 'en' }, r); render(); window.scrollTo(0, 0); }
function shell(content) {
  const tab = route.name;
  const navBtn = (name, icon, label) =>
    `<button class="${tab === name ? 'on' : ''}" data-action="nav" data-route="${name}" aria-current="${tab === name}">${ico(icon)}<span>${label}</span></button>`;
  return `<div class="shell">
    <aside class="rail">
      <div class="brand"><img src="icon.svg" alt=""><div><b>My Lexico</b><span>Conceito · By Berg</span></div></div>
      <nav aria-label="Principal">
        ${navBtn('home', 'home', 'Início')}
        ${navBtn('library', 'book', 'Biblioteca')}
        ${navBtn('review', 'review', 'Revisar')}
        ${navBtn('history', 'chart', 'Histórico')}
        ${navBtn('settings', 'gear', 'Configurações')}
      </nav>
      <div class="spacer"></div>
      <button class="add-btn" data-action="add-menu">+ Adicionar</button>
    </aside>
    <main class="main">
      <div class="topbar">
        <div class="brand-mini"><img src="icon.svg" alt=""><b>My Lexico</b></div>
        <label class="searchbox ${tab === 'search' ? 'show' : ''}">${ico('search')}
          <input id="global-search" type="search" placeholder="Buscar palavra, expressão ou texto…"
            value="${esc(route.name === 'search' ? route.query || '' : '')}" aria-label="Busca global"></label>
        <button class="icon-btn" data-action="nav" data-route="search" aria-label="Buscar">${ico('search')}</button>
        <button class="icon-btn" data-action="nav" data-route="settings" aria-label="Configurações">${ico('gear')}</button>
      </div>
      ${content}
    </main>
    <button class="fab" data-action="add-menu" aria-label="Adicionar">+</button>
    <nav class="tabbar" aria-label="Principal">
      ${navBtn('home', 'home', 'Início')}
      ${navBtn('library', 'book', 'Biblioteca')}
      <span class="tab-gap"></span>
      ${navBtn('review', 'review', 'Revisar')}
      ${navBtn('history', 'chart', 'Histórico')}
    </nav>
  </div>`;
}
function render() {
  applyPrefs();
  const views = { home: vHome, library: vLibrary, category: vCategory, entry: vEntry,
    texts: vTexts, reader: vReader, review: vReview, history: vHistory,
    settings: vSettings, search: vSearch };
  document.getElementById('app').innerHTML = shell((views[route.name] || vHome)());
  const gs = document.getElementById('global-search');
  if (gs) {
    gs.addEventListener('input', () => {
      const q = gs.value;
      if (route.name !== 'search') { route = { name: 'search', lang: route.lang, query: q }; render(); }
      else { route.query = q; const r = document.getElementById('search-results'); if (r) r.innerHTML = searchResults(q); }
      const n = document.getElementById('global-search');
      if (n && document.activeElement !== n) { n.focus(); n.setSelectionRange(q.length, q.length); }
    });
    if (route.name === 'search' && route.focus) { gs.focus(); route.focus = false; }
  }
  document.querySelectorAll('.heat').forEach(h => { h.scrollLeft = h.scrollWidth; });
  if (!S.onboarded) showOnboarding();
}

/* ---------------- home ---------------- */
function heatCells(weeks) {
  const byDay = {};
  S.history.forEach(h => { const k = todayKey(new Date(h.ts)); byDay[k] = (byDay[k] || 0) + 1; });
  const cells = [];
  const start = new Date(); start.setDate(start.getDate() - (weeks * 7 - 1));
  start.setDate(start.getDate() - start.getDay());
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const n = byDay[todayKey(d)] || 0;
    const lvl = n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4;
    cells.push(`<i class="${lvl ? 'l' + lvl : ''}" title="${d.toLocaleDateString('pt-BR')}: ${n} registros"></i>`);
  }
  return `<div class="heat" role="img" aria-label="Calendário de dias estudados">${cells.join('')}</div>`;
}
function streak() {
  const days = new Set(S.history.map(h => todayKey(new Date(h.ts))));
  let n = 0; const d = new Date();
  if (!days.has(todayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function vHome() {
  const total = S.items.length, learned = S.items.filter(i => i.learned).length;
  const pending = pendingCount('en') + pendingCount('ja');
  const recent = [...S.items].sort((a, b) => b.created - a.created).slice(0, 5);
  const spotlight = S.items.filter(i => !i.learned)[Math.floor(Math.random() * Math.max(1, S.items.filter(i => !i.learned).length))] || S.items[0];
  const last = S.lastOpen;
  return `
  <section class="hero">
    <div class="kicker">Seu atlas de línguas · By Berg</div>
    <h1>My Lexico</h1>
    <p>Um dicionário-caderno pessoal de inglês e japonês. Você monta a base, você decide o que revisar. Sem algoritmo mandando no seu estudo.</p>
    <div class="row">
      <button class="btn coral" data-action="nav" data-route="review">Revisar manualmente${pending ? ` · ${pending} pendente${pending > 1 ? 's' : ''}` : ''}</button>
      <button class="btn ghost" data-action="add-menu">+ Adicionar algo novo</button>
    </div>
  </section>
  <div class="stat-row">
    <div class="stat"><b>${total}</b><span>itens na sua base</span></div>
    <div class="stat"><b>${learned}</b><span>já aprendidos</span></div>
    <div class="stat"><b>${streak()}🔥</b><span>dias seguidos estudando</span></div>
  </div>
  ${last ? `<div class="section-title"><h2>Continuar de onde parou</h2></div>
    <button class="row-item" data-action="continue"><span class="grow">
      <span class="term">${esc(last.label)}</span><br><span class="mean">${esc(last.sub || '')}</span></span>
      <span class="badge">abrir →</span></button>` : ''}
  <div class="section-title"><h2>Escolha o idioma</h2></div>
  <div class="grid cols2">
    ${['en', 'ja'].map(l => `
      <button class="card cat-tile" data-action="open-lang" data-lang="${l}">
        <div class="top"><h3>${l === 'en' ? 'English' : '日本語'}</h3>
        <span class="count">${itemsOf(l).length} itens · ${textsOf(l).length} textos</span></div>
        <div class="mean" style="color:var(--muted)">${pendingCount(l)} p/ aprender</div>
        <div class="progress"><i style="width:${itemsOf(l).length ? Math.round(itemsOf(l).filter(i => i.learned).length / itemsOf(l).length * 100) : 0}%"></i></div>
      </button>`).join('')}
  </div>
  <div class="section-title"><h2>Dias estudados</h2>
    <button data-action="nav" data-route="history">ver histórico →</button></div>
  <div class="card">${heatCells(16)}
    <p style="color:var(--muted);margin:12px 0 0">Cada quadradinho é um dia. Quanto mais forte, mais você estudou.</p></div>
  ${spotlight ? `<div class="section-title"><h2>Palavra em destaque</h2></div>
    <div class="card" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
      <div style="flex:1;min-width:200px"><div style="font-size:1.7rem;font-weight:850;letter-spacing:-.02em">${esc(spotlight.term)}</div>
      <div style="color:var(--muted)">${esc(spotlight.meaning)}</div></div>
      <button class="btn ghost" data-action="speak" data-text="${esc(spotlight.term)}" data-lang="${spotlight.lang}">${ico('sound')} Ouvir</button>
      <button class="btn primary" data-action="open-entry" data-id="${spotlight.id}">Abrir verbete</button>
    </div>` : `<div class="card empty" style="margin-top:26px"><div class="big">🧭</div>
      <h3>Sua base está vazia — e isso é bom</h3>
      <p>Adicione a primeira palavra ou texto, ou carregue um exemplo removível para explorar.</p>
      <div class="chiprow" style="justify-content:center">
        <button class="btn primary" data-action="add-menu">Adicionar o primeiro item</button>
        <button class="btn ghost" data-action="load-example">Carregar exemplo de teste</button>
      </div></div>`}
  ${recent.length ? `<div class="section-title"><h2>Recentes</h2></div>
    <div class="list">${recent.map(itemRow).join('')}</div>` : ''}`;
}
function itemRow(i) {
  return `<button class="row-item" data-action="open-entry" data-id="${i.id}">
    <span class="grow"><span class="term">${esc(i.term)}</span><br>
    <span class="mean">${esc(i.meaning)}</span></span>
    <span class="badge ${i.learned ? '' : 'pending'}">${i.learned ? 'aprendida' : 'p/ aprender'}</span></button>`;
}

/* ---------------- biblioteca / categorias ---------------- */
function langSeg(lang) {
  return `<div class="seg" role="tablist" aria-label="Idioma" style="max-width:420px;margin-bottom:18px">
    <button class="${lang === 'en' ? 'on' : ''}" data-action="set-lang" data-lang="en">English</button>
    <button class="${lang === 'ja' ? 'on' : ''}" data-action="set-lang" data-lang="ja">日本語</button></div>`;
}
function vLibrary() {
  const lang = route.lang || 'en';
  return `<h1 class="page">Biblioteca</h1>
  <p class="sub">Tudo que você guardou, por língua e categoria.</p>
  ${langSeg(lang)}
  <button class="library-search" data-action="nav" data-route="search" aria-label="Buscar palavra, expressão ou texto">
    <span aria-hidden="true">⌕</span><span>Buscar palavra, expressão ou texto</span></button>
  <div class="category-list">
    ${CATS[lang].map(c => {
      const n = c.kind === 'texts' ? textsOf(lang).length : itemsOf(lang, c.id).length;
      const done = c.kind === 'texts' ? textsOf(lang).filter(t => t.studied).length
        : itemsOf(lang, c.id).filter(i => i.learned).length;
      const unit = c.kind === 'texts' ? (n === 1 ? 'texto' : 'textos') : (n === 1 ? 'item' : 'itens');
      const doneLabel = c.kind === 'texts' ? `${done} concluído${done === 1 ? '' : 's'}` : `${done} aprendida${done === 1 ? '' : 's'}`;
      return `<button class="category-row" data-action="open-cat" data-lang="${lang}" data-cat="${c.id}">
        <span class="grow"><b>${c.title}</b><small>${n} ${unit} · ${doneLabel}</small></span>
        <span class="chev" aria-hidden="true">›</span></button>`;
    }).join('')}
  </div>`;
}
function initialOf(i) {
  const t = (i.base || i.term || '').trim();
  if (i.lang === 'ja') {
    const ch = t[0] || '';
    const row = GOJUON.find(g => 'あいうえお'.includes(ch) ? g === 'あ'
      : 'かきくけこがぎぐげご'.includes(ch) ? g === 'か'
      : 'さしすせそざじずぜぞ'.includes(ch) ? g === 'さ'
      : 'たちつてとだぢづでど'.includes(ch) ? g === 'た'
      : 'なにぬねの'.includes(ch) ? g === 'な'
      : 'はひふへほばびぶべぼぱぴぷぺぽ'.includes(ch) ? g === 'は'
      : 'まみむめも'.includes(ch) ? g === 'ま'
      : 'やゆよ'.includes(ch) ? g === 'や'
      : 'らりるれろ'.includes(ch) ? g === 'ら' : g === 'わ');
    return row || 'わ';
  }
  return (t[0] || '#').toUpperCase();
}
function vCategory() {
  const { lang, cat } = route;
  const c = catOf(lang, cat);
  let items = itemsOf(lang, cat).sort((a, b) => (a.base || a.term).localeCompare(b.base || b.term, lang === 'ja' ? 'ja' : 'en'));
  const letters = lang === 'ja' ? GOJUON : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const present = new Set(items.map(initialOf));
  const letter = route.letter && present.has(route.letter) ? route.letter : null;
  if (letter) items = items.filter(i => initialOf(i) === letter);
  let baseHtml = '', shown = items;
  if (c.kind === 'expr') {
    const bases = [...new Set(items.map(i => i.base || i.term))].sort();
    const base = route.base && bases.includes(route.base) ? route.base : null;
    baseHtml = `<p style="color:var(--muted);margin:4px 0 8px">1) escolha a letra · 2) a palavra base pura · 3) a expressão completa</p>
      <div class="chiprow" style="margin-bottom:16px">
      ${bases.map(b => `<button class="chip ${base === b ? 'on' : ''}" data-action="set-base" data-base="${esc(b)}">${esc(b)}</button>`).join('') || '<span style="color:var(--muted)">Sem palavras base ainda.</span>'}</div>`;
    if (base) shown = items.filter(i => (i.base || i.term) === base);
    else if (letter) shown = [];
  }
  return `<button class="btn ghost small" data-action="nav" data-route="library">${ico('back')} Biblioteca</button>
  <h1 class="page" style="margin-top:14px">${c.icon} ${c.title}</h1>
  <p class="sub">${LANGS[lang].label} · ${itemsOf(lang, cat).length} itens</p>
  <div class="letter-rail" aria-label="Índice">
    ${letters.map(l => `<button class="${letter === l ? 'on' : ''}" ${present.has(l) ? '' : 'disabled'}
      data-action="set-letter" data-letter="${l}">${l}</button>`).join('')}
    ${letter ? `<button data-action="set-letter" data-letter="" aria-label="Limpar letra" style="width:auto;padding:0 14px">todas</button>` : ''}
  </div>
  ${baseHtml}
  ${shown.length ? `<div class="list">${shown.map(itemRow).join('')}</div>`
    : `<div class="card empty"><div class="big">${c.icon}</div>
       <h3>${itemsOf(lang, cat).length ? 'Escolha uma palavra base acima' : 'Nada em ' + c.title + ' ainda'}</h3>
       <p>${itemsOf(lang, cat).length ? 'A expressão completa aparece depois da palavra base pura.' : 'Adicione o primeiro item desta categoria.'}</p>
       <button class="btn primary" data-action="add-item" data-lang="${lang}" data-cat="${cat}">+ Adicionar</button></div>`}`;
}
function vEntry() {
  const i = S.items.find(x => x.id === route.id);
  if (!i) return `<div class="card empty"><h3>Item não encontrado</h3></div>`;
  S.lastOpen = { kind: 'item', id: i.id, label: i.term, sub: catOf(i.lang, i.cat).title + ' · ' + LANGS[i.lang].label };
  return `<button class="btn ghost small" data-action="open-cat" data-lang="${i.lang}" data-cat="${i.cat}">${ico('back')} ${catOf(i.lang, i.cat).title}</button>
  <section class="entry-head" style="margin-top:14px">
    <span class="badge ${i.learned ? '' : 'pending'}">${i.learned ? '✓ aprendida' : 'p/ aprender'}</span>
    <div class="term" style="margin-top:10px">${esc(i.term)}</div>
    ${i.pron ? `<div class="pron">${esc(i.pron)}</div>` : ''}
    <div class="row">
      <button class="btn primary" data-action="speak" data-text="${esc(i.term)}" data-lang="${i.lang}">${ico('sound')} Ouvir</button>
      <button class="btn ghost" style="background:transparent;border-color:rgba(234,244,240,.4);color:#eaf4f0"
        data-action="toggle-learned" data-id="${i.id}">${i.learned ? '↩ Voltar p/ aprender' : '✓ Já aprendi'}</button>
    </div>
  </section>
  <div class="card" style="margin-top:14px">
    <div class="kv"><div class="k">Significado</div><div class="v">${esc(i.meaning)}</div></div>
    ${i.definition ? `<div class="kv"><div class="k">Definição</div><div class="v">${esc(i.definition)}</div></div>` : ''}
    ${i.example ? `<div class="kv"><div class="k">Exemplo</div>
      <div class="example">${esc(i.example)}${i.examplePt ? `<div class="pt">${esc(i.examplePt)}</div>` : ''}
      <div style="margin-top:10px"><button class="btn ghost small" data-action="speak" data-text="${esc(i.example)}" data-lang="${i.lang}">${ico('sound')} Ouvir exemplo</button></div></div></div>` : ''}
    ${i.related ? `<div class="kv"><div class="k">Anda junto com</div>
      <div class="chiprow">${i.related.split('\n').filter(Boolean).map(r => `<span class="chip">${esc(r.trim())}</span>`).join('')}</div></div>` : ''}
    <p style="color:var(--muted);font-size:.88rem">Criado em ${fmtDate(i.created)} · revisado ${i.reviews || 0}x manualmente${i.lastReviewed ? ' · última revisão ' + fmtDate(i.lastReviewed) : ''}</p>
    <div class="modal-actions">
      <button class="btn ghost" data-action="edit-item" data-id="${i.id}">Editar</button>
      <button class="btn danger" data-action="delete-item" data-id="${i.id}">Apagar</button>
    </div>
  </div>`;
}

/* ---------------- textos com áudio ---------------- */
function vTexts() {
  const lang = route.lang || 'en';
  const texts = textsOf(lang).sort((a, b) => b.updated - a.updated);
  return `<button class="btn ghost small" data-action="nav" data-route="library">${ico('back')} Biblioteca</button>
  <h1 class="page" style="margin-top:14px">🎧 Texto com áudio</h1>
  <p class="sub">${LANGS[lang].label} · leia, ouça e marque o que ainda não sabe.</p>
  ${texts.length ? `<div class="list">${texts.map(t => {
    const pend = t.newWords.filter(w => !t.learnedWords.some(x => norm(x) === norm(w))).length;
    return `<button class="row-item" data-action="open-text" data-id="${t.id}">
      <span class="grow"><span class="term">${esc(t.title)}</span><br>
      <span class="mean">${pend} palavra(s) p/ aprender · ${t.learnedWords.length} aprendida(s)</span></span>
      <span class="badge ${t.studied ? '' : 'pending'}">${t.studied ? '✓ estudado' : 'não estudado'}</span></button>`;
  }).join('')}</div>`
  : `<div class="card empty"><div class="big">🎧</div><h3>Nenhum texto ainda</h3>
     <p>Cole um texto que você está estudando e marque as palavras novas.</p>
     <button class="btn primary" data-action="add-text" data-lang="${lang}">+ Adicionar texto</button></div>`}`;
}
function splitSentences(body, lang) {
  const paras = String(body || '').split(/\n+/).map(p => p.trim()).filter(Boolean);
  return paras.map(p => {
    const parts = p.match(/[^.!?。！？]+[.!?。！？]+["'”’)]?\s*|[^.!?。！？]+$/g) || [p];
    return parts.map(s => s.trim()).filter(Boolean);
  });
}
function markUnknown(sentence, t) {
  let html = esc(sentence);
  const words = t.newWords.filter(w => !t.learnedWords.some(x => norm(x) === norm(w)))
    .sort((a, b) => b.length - a.length);
  for (const w of words) {
    const safe = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = t.lang === 'ja' ? new RegExp(safe, 'gi') : new RegExp('\\b(' + safe + ')\\b', 'gi');
    html = html.replace(re, m => `<mark class="unknown" data-unknown="${esc(w)}" title="Palavra p/ aprender">${m}</mark>`);
  }
  return html;
}
function vReader() {
  const t = S.texts.find(x => x.id === route.id);
  if (!t) return `<div class="card empty"><h3>Texto não encontrado</h3></div>`;
  if (!reader || reader.textId !== t.id)
    reader = { textId: t.id, mode: 'ler', playing: false, idx: -1, sentences: splitSentences(t.body, t.lang).flat() };
  S.lastOpen = { kind: 'text', id: t.id, label: t.title, sub: 'Texto com áudio · ' + LANGS[t.lang].label };
  const paras = splitSentences(t.body, t.lang);
  let sIdx = -1;
  const bodyHtml = paras.map(p => {
    const pText = p.join(t.lang === 'ja' ? '' : ' ');
    const pHl = t.highlights.some(h => h.kind === 'paragrafo' && norm(h.text) === norm(pText));
    return `<p class="${pHl ? 'hl-para' : ''}" data-para="${esc(pText)}">${p.map(s => {
      sIdx++;
      const fHl = t.highlights.some(h => h.kind === 'frase' && norm(h.text) === norm(s));
      const wHls = t.highlights.filter(h => h.kind === 'palavra');
      let inner = markUnknown(s, t);
      for (const h of wHls) {
        const safe = h.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        inner = inner.replace(new RegExp('(?<!<[^>]*)\\b(' + safe + ')\\b', 'gi'),
          m => m.includes('unknown') ? m : `<span class="hl-word">${m}</span>`);
      }
      return `<span class="sent ${fHl ? 'hl-phrase' : ''} ${reader.idx === sIdx ? 'playing' : ''}" data-sent="${sIdx}" data-text="${esc(s)}">${inner}</span>`;
    }).join(t.lang === 'ja' ? '' : ' ')}</p>`;
  }).join('');
  const pend = t.newWords.filter(w => !t.learnedWords.some(x => norm(x) === norm(w)));
  return `<button class="btn ghost small" data-action="open-cat" data-lang="${t.lang}" data-cat="texto">${ico('back')} Textos</button>
  <h1 class="page" style="margin-top:14px">${esc(t.title)}</h1>
  <p class="sub">${LANGS[t.lang].label} · ${t.studied ? '✓ estudado' : 'ainda não estudado'} ·
    selecione um trecho com o dedo/mouse para adicionar ao dicionário.</p>
  <div class="seg" role="group" aria-label="Modo de destaque" style="max-width:560px;margin-bottom:16px">
    ${[['ler', '📖 Ler'], ['palavra', 'Palavra'], ['frase', 'Frase'], ['paragrafo', 'Parágrafo']]
      .map(([m, l]) => `<button class="${reader.mode === m ? 'on' : ''}" data-action="reader-mode" data-mode="${m}">${l}</button>`).join('')}
  </div>
  <article class="card reader" data-mode="${reader.mode}" id="reader-body">${bodyHtml}</article>
  <div class="player" role="group" aria-label="Player do texto">
    <button class="play" data-action="player-toggle" aria-label="${reader.playing ? 'Pausar' : 'Ouvir texto'}">${reader.playing ? '❚❚' : '▶'}</button>
    <div class="meta"><b>${esc(t.title)}</b><span>${reader.playing ? 'tocando…' : 'toque no play para ouvir'} · ${reader.sentences.length} frases</span></div>
    <label class="sr-only" for="rate">Velocidade</label>
    <select id="rate" data-action-change="rate">
      ${[0.7, 0.85, 0.95, 1.1].map(r => `<option value="${r}" ${S.settings.rate === r ? 'selected' : ''}>${r}×</option>`).join('')}
    </select>
    <button class="btn ghost small" data-action="player-stop" style="background:transparent;border-color:rgba(234,244,240,.4);color:#eaf4f0">Parar</button>
  </div>
  <div class="grid cols2" style="margin-top:18px">
    <section class="card"><h3 style="margin-top:0">Palavra p/ aprender (${pend.length})</h3>
      ${pend.length ? pend.map(w => `<div class="switch-row"><span class="t">${esc(w)}</span>
        <span style="display:flex;gap:8px">
          <button class="btn ghost small" data-action="speak" data-text="${esc(w)}" data-lang="${t.lang}" aria-label="Ouvir ${esc(w)}">${ico('sound')}</button>
          <button class="btn primary small" data-action="learn-word" data-id="${t.id}" data-word="${esc(w)}">✓ já aprendi</button>
        </span></div>`).join('') : '<p style="color:var(--muted)">Nenhuma. 🎉</p>'}
    </section>
    <section class="card"><h3 style="margin-top:0">Palavra aprendida (${t.learnedWords.length})</h3>
      ${t.learnedWords.length ? t.learnedWords.map(w => `<div class="switch-row"><span class="t">${esc(w)}</span>
        <button class="btn ghost small" data-action="unlearn-word" data-id="${t.id}" data-word="${esc(w)}">↩ voltar</button></div>`).join('')
        : '<p style="color:var(--muted)">As que você aprender aparecem aqui.</p>'}
    </section>
  </div>
  <div class="modal-actions">
    <button class="btn ${t.studied ? 'ghost' : 'primary'}" data-action="toggle-studied" data-id="${t.id}">
      ${t.studied ? 'Desmarcar estudado' : '✓ Marcar estudado'}</button>
    <button class="btn ghost" data-action="edit-text" data-id="${t.id}">Editar texto</button>
    <button class="btn danger" data-action="delete-text" data-id="${t.id}">Apagar</button>
  </div>
  ${selection ? `<div class="selbar" role="toolbar" aria-label="Ações da seleção">
      <span class="sel-text">“${esc(selection)}”</span>
      <button data-action="sel-add">+ Dicionário</button>
      <button data-action="sel-highlight">Destacar</button>
      <button data-action="sel-speak">Ouvir</button>
      <button data-action="sel-clear" aria-label="Limpar seleção">✕</button></div>` : ''}`;
}

/* ---------------- revisão manual ---------------- */
function vReview() {
  if (!review) {
    const pend = S.items.filter(i => !i.learned).length;
    return `<h1 class="page">Revisar</h1>
    <p class="sub">Revisão <b>manual</b>: você escolhe o que entra, na hora que quiser. Nenhum algoritmo agenda por você.</p>
    <div class="card">
      <div class="field"><label for="rv-lang">Idioma</label>
        <select id="rv-lang"><option value="">English + 日本語</option>
        <option value="en">English</option><option value="ja">日本語</option></select></div>
      <div class="field"><label for="rv-scope">O que revisar</label>
        <select id="rv-scope">
          <option value="pending">Só p/ aprender (${pend})</option>
          <option value="all">Tudo da base (${S.items.length})</option>
          <option value="learned">Só aprendidas (reforço)</option>
        </select></div>
      <button class="btn coral" style="width:100%;min-height:58px" data-action="review-start"
        ${S.items.length ? '' : 'disabled'}>Começar revisão</button>
      ${S.items.length ? '' : '<p style="color:var(--muted);text-align:center">Adicione itens primeiro para poder revisar.</p>'}
    </div>`;
  }
  if (review.idx >= review.queue.length) {
    return `<h1 class="page">Revisão concluída 🎉</h1>
    <p class="sub">Você passou por ${review.queue.length} item(ns): ${review.learned} marcado(s) como aprendido, ${review.again} para continuar praticando.</p>
    <div class="chiprow"><button class="btn primary" data-action="review-again">Revisar de novo</button>
    <button class="btn ghost" data-action="nav" data-route="home">Voltar ao início</button></div>`;
  }
  const i = S.items.find(x => x.id === review.queue[review.idx]);
  if (!i) { review.idx++; return vReview(); }
  return `<h1 class="page">Revisar</h1>
  <p class="sub">${review.idx + 1} de ${review.queue.length} · ${catOf(i.lang, i.cat).title}</p>
  <div class="progress" style="margin-bottom:16px"><i style="width:${Math.round(review.idx / review.queue.length * 100)}%"></i></div>
  <section class="review-card">
    <div class="term">${esc(i.term)}</div>
    ${i.pron ? `<div class="pron">${esc(i.pron)}</div>` : ''}
    <div><button class="btn ghost" style="background:transparent;border-color:rgba(234,244,240,.4);color:#eaf4f0"
      data-action="speak" data-text="${esc(i.term)}" data-lang="${i.lang}">${ico('sound')} Ouvir</button></div>
    ${review.revealed ? `<div class="answer"><div class="mean">${esc(i.meaning)}</div>
      ${i.definition ? `<div>${esc(i.definition)}</div>` : ''}
      ${i.example ? `<div class="ex">${esc(i.example)}${i.examplePt ? '<br>' + esc(i.examplePt) : ''}</div>` : ''}</div>`
      : `<div><button class="btn primary" data-action="review-reveal" style="min-height:56px;padding:14px 30px">Mostrar significado</button></div>`}
  </section>
  ${review.revealed ? `<div class="review-actions">
    <button class="btn danger" data-action="review-grade" data-grade="again">Ainda não</button>
    <button class="btn ghost" data-action="review-grade" data-grade="skip">Pular</button>
    <button class="btn primary" data-action="review-grade" data-grade="learned">✓ Aprendi</button></div>`
  : `<div class="review-actions" style="grid-template-columns:1fr">
    <button class="btn ghost" data-action="review-end">Encerrar revisão</button></div>`}`;
}

/* ---------------- histórico ---------------- */
function vHistory() {
  const typeLabel = { add: 'Adicionado', edit: 'Editado', learned: 'Aprendido', review: 'Revisado',
    studied: 'Texto estudado', remove: 'Removido', example: 'Exemplo' };
  const filter = route.filter || '';
  const events = S.history.filter(h => !filter || h.type === filter);
  const byDay = {};
  events.forEach(h => { const k = fmtDate(h.ts); (byDay[k] = byDay[k] || []).push(h); });
  return `<h1 class="page">Histórico</h1>
  <p class="sub">Seu rastro de estudo, dia a dia.</p>
  <div class="stat-row">
    <div class="stat"><b>${streak()}🔥</b><span>sequência atual</span></div>
    <div class="stat"><b>${new Set(S.history.map(h => todayKey(new Date(h.ts)))).size}</b><span>dias estudados</span></div>
    <div class="stat"><b>${S.history.length}</b><span>registros</span></div>
  </div>
  <div class="card" style="margin-top:14px">${heatCells(20)}</div>
  <div class="chiprow" style="margin:18px 0 6px">
    <button class="chip ${!filter ? 'on' : ''}" data-action="history-filter" data-filter="">Tudo</button>
    ${Object.entries(typeLabel).map(([k, v]) =>
      `<button class="chip ${filter === k ? 'on' : ''}" data-action="history-filter" data-filter="${k}">${v}</button>`).join('')}
  </div>
  ${Object.keys(byDay).length ? Object.entries(byDay).map(([day, evs]) => `
    <div class="section-title"><h2>${day}</h2></div>
    <div class="card" style="padding:6px 20px">${evs.map(h => `
      <div class="event"><span class="dot ${h.type === 'remove' ? 'coral' : ''}"></span>
      <div><b>${typeLabel[h.type] || h.type}</b> · ${esc(h.label)}<br>
      <time>${new Date(h.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div></div>`).join('')}
    </div>`).join('')
  : `<div class="card empty"><div class="big">🗓️</div><h3>Nada por aqui ainda</h3>
     <p>Adicione, revise ou aprenda algo e o registro aparece aqui.</p></div>`}`;
}

/* ---------------- busca ---------------- */
function searchResults(q) {
  q = norm(q);
  if (!q) return `<div class="card empty"><div class="big">🔎</div><h3>Busque na sua base</h3>
    <p>Palavra, significado, expressão ou título de texto.</p></div>`;
  const items = S.items.filter(i => [i.term, i.meaning, i.definition, i.base].some(f => norm(f).includes(q)));
  const texts = S.texts.filter(t => norm(t.title).includes(q) || norm(t.body).includes(q));
  if (!items.length && !texts.length)
    return `<div class="card empty"><div class="big">🤷</div><h3>Nada encontrado para “${esc(q)}”</h3>
      <p>Quer adicionar isso à sua base?</p>
      <button class="btn primary" data-action="add-item" data-term="${esc(q)}">+ Adicionar “${esc(q)}”</button></div>`;
  return `${items.length ? `<div class="section-title"><h2>Itens (${items.length})</h2></div>
      <div class="list">${items.map(itemRow).join('')}</div>` : ''}
    ${texts.length ? `<div class="section-title"><h2>Textos (${texts.length})</h2></div>
      <div class="list">${texts.map(t => `<button class="row-item" data-action="open-text" data-id="${t.id}">
        <span class="grow"><span class="term">${esc(t.title)}</span><br>
        <span class="mean">Texto com áudio · ${LANGS[t.lang].label}</span></span></button>`).join('')}</div>` : ''}`;
}
function vSearch() {
  return `<h1 class="page">Buscar</h1><p class="sub">Em toda a sua base, nos dois idiomas.</p>
  <div id="search-results">${searchResults(route.query || '')}</div>`;
}

/* ---------------- configurações ---------------- */
function vSettings() {
  const st = S.settings;
  const segBtn = (group, val, label, cur) =>
    `<button class="chip ${cur === val ? 'on' : ''}" data-action="setting" data-group="${group}" data-value="${val}">${label}</button>`;
  return `<h1 class="page">Configurações</h1>
  <p class="sub">Do seu jeito, sem complicar.</p>
  <section class="card"><h3 style="margin-top:0">Aparência</h3>
    <div class="switch-row"><div><div class="t">Tema</div><div class="d">Claro, escuro ou o do aparelho</div></div>
      <div class="chiprow">${segBtn('theme', 'light', 'Claro', st.theme)}${segBtn('theme', 'dark', 'Escuro', st.theme)}${segBtn('theme', 'system', 'Sistema', st.theme)}</div></div>
    <div class="switch-row"><div><div class="t">Tamanho da letra</div><div class="d">Para ler sem forçar a vista</div></div>
      <div class="chiprow">${segBtn('font', '0.84', 'Muito pequena', String(st.font))}${segBtn('font', '0.92', 'Pequena', String(st.font))}${segBtn('font', '1', 'Média', String(st.font))}${segBtn('font', '1.12', 'Grande', String(st.font))}</div></div>
    <div class="switch-row"><div><div class="t">Reduzir animações</div><div class="d">Menos movimento na tela</div></div>
      <button class="switch" role="switch" aria-checked="${st.motion === 'reduced'}" aria-label="Reduzir animações"
        data-action="setting" data-group="motion" data-value="${st.motion === 'reduced' ? 'auto' : 'reduced'}"></button></div>
  </section>
  <section class="card" style="margin-top:14px"><h3 style="margin-top:0">Sua base</h3>
    <p style="color:var(--muted)">${S.items.length} itens · ${S.texts.length} textos · guardados só neste aparelho.</p>
    <div class="chiprow">
      <button class="btn ghost" data-action="export">⬇ Exportar backup (JSON)</button>
      <button class="btn ghost" data-action="import">⬆ Importar backup</button>
      <input type="file" id="import-file" accept="application/json" class="sr-only" aria-label="Arquivo de backup">
    </div>
    <div class="switch-row" style="margin-top:8px"><div><div class="t">Exemplo de teste</div>
      <div class="d">Itens de demonstração, removíveis a qualquer hora</div></div>
      ${S.items.some(i => i.isExample) || S.texts.some(t => t.example)
        ? '<button class="btn danger small" data-action="remove-example">Remover exemplo</button>'
        : '<button class="btn ghost small" data-action="load-example">Carregar exemplo</button>'}
    </div>
    <div class="switch-row"><div><div class="t">Apagar tudo</div>
      <div class="d">Zera base, histórico e preferências neste aparelho</div></div>
      <button class="btn danger small" data-action="reset">Apagar tudo</button></div>
  </section>
  <section class="card" style="margin-top:14px"><h3 style="margin-top:0">Sobre</h3>
    <p style="color:var(--muted);line-height:1.65">My Lexico Conceito · By Berg.<br>
    Conceito paralelo feito do zero para testar uma nova experiência.
    Revisão manual, base sua, sem seed e sem algoritmo mandando no estudo.</p>
  </section>`;
}

/* ---------------- modais / formulários ---------------- */
function openModal(html) {
  document.getElementById('modal-root').innerHTML =
    `<div class="modal-back" data-action="modal-back"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const f = document.querySelector('.modal input, .modal textarea, .modal select, .modal button');
  if (f) setTimeout(() => f.focus(), 60);
}
function closeModal() { document.getElementById('modal-root').innerHTML = ''; }
function confirmModal(title, body, okLabel, fn) {
  openModal(`<h2>${esc(title)}</h2><p style="color:var(--muted);line-height:1.6">${esc(body)}</p>
    <div class="modal-actions"><button class="btn ghost" data-action="close-modal">Cancelar</button>
    <button class="btn coral" id="confirm-ok">${esc(okLabel)}</button></div>`);
  document.getElementById('confirm-ok').onclick = () => { closeModal(); fn(); };
}
function addMenu() {
  openModal(`<h2>Adicionar</h2><p style="color:var(--muted)">O que você quer guardar agora?</p>
    <div class="list">
      <button class="row-item" data-action="add-item"><span class="grow"><span class="term">🔤 Palavra ou expressão</span><br>
        <span class="mean">Verbete com significado, exemplo e pronúncia</span></span></button>
      <button class="row-item" data-action="add-text"><span class="grow"><span class="term">🎧 Texto com áudio</span><br>
        <span class="mean">Cole um texto e marque as palavras novas</span></span></button>
      <button class="row-item" data-action="paste-detect"><span class="grow"><span class="term">✂️ Colar e detectar palavras</span><br>
        <span class="mean">A gente aponta o que ainda não está na sua base</span></span></button>
    </div>
    <div class="modal-actions"><button class="btn ghost" data-action="close-modal">Fechar</button></div>`);
}
function itemForm(prefill = {}) {
  const i = prefill.id ? S.items.find(x => x.id === prefill.id) : null;
  const lang = i?.lang || prefill.lang || route.lang || 'en';
  const cat = i?.cat || prefill.cat || (lang === 'en' ? 'palavras' : 'hiragana');
  openModal(`<h2>${i ? 'Editar item' : 'Novo item'}</h2>
  <form id="item-form" novalidate>
    <input type="hidden" name="id" value="${i?.id || ''}">
    <div class="form-grid">
      <div class="field"><label for="f-lang">Idioma</label>
        <select id="f-lang" name="lang">
          <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
          <option value="ja" ${lang === 'ja' ? 'selected' : ''}>日本語</option></select></div>
      <div class="field"><label for="f-cat">Categoria</label>
        <select id="f-cat" name="cat">${CATS[lang].filter(c => c.kind !== 'texts')
          .map(c => `<option value="${c.id}" ${cat === c.id ? 'selected' : ''}>${c.title}</option>`).join('')}</select></div>
    </div>
    <div class="field" id="base-field" style="display:${catOf(lang, cat)?.kind === 'expr' ? 'block' : 'none'}">
      <label for="f-base">Palavra base pura</label>
      <input id="f-base" name="base" value="${esc(i?.base || '')}" placeholder="ex.: kitchen">
      <div class="hint">Primeiro a base sozinha; a expressão completa vai no campo abaixo.</div></div>
    <div class="field" data-req><label for="f-term">Palavra / expressão *</label>
      <input id="f-term" name="term" value="${esc(i?.term || prefill.term || '')}" placeholder="ex.: kitchen table">
      <div class="err">Escreve a palavra ou expressão.</div></div>
    <div class="field" data-req><label for="f-meaning">Significado em português *</label>
      <input id="f-meaning" name="meaning" value="${esc(i?.meaning || '')}" placeholder="ex.: mesa da cozinha">
      <div class="err">A tradução em português é obrigatória pra salvar.</div></div>
    <div class="form-grid">
      <div class="field"><label for="f-pron">Pronúncia</label>
        <input id="f-pron" name="pron" value="${esc(i?.pron || '')}" placeholder="/ˈkɪtʃɪn/"></div>
      <div class="field"><label for="f-def">Definição</label>
        <input id="f-def" name="definition" value="${esc(i?.definition || '')}" placeholder="no idioma estudado"></div>
    </div>
    <div class="field"><label for="f-ex">Frase de exemplo</label>
      <textarea id="f-ex" name="example" style="min-height:70px">${esc(i?.example || '')}</textarea></div>
    <div class="field"><label for="f-exp">Tradução do exemplo</label>
      <input id="f-exp" name="examplePt" value="${esc(i?.examplePt || '')}"></div>
    <div class="field"><label for="f-rel">Anda junto com (collocations/chunks, um por linha)</label>
      <textarea id="f-rel" name="related" style="min-height:60px">${esc(i?.related || '')}</textarea></div>
    <label style="display:flex;gap:10px;align-items:center;font-weight:700;min-height:44px">
      <input type="checkbox" name="learned" ${i?.learned ? 'checked' : ''} style="width:22px;height:22px"> Já aprendi</label>
    <div class="modal-actions">
      <button type="button" class="btn ghost" data-action="close-modal">Cancelar</button>
      <button type="submit" class="btn primary">${i ? 'Salvar' : 'Adicionar à base'}</button>
    </div>
  </form>`);
  const form = document.getElementById('item-form');
  form.lang.onchange = () => {
    const l = form.lang.value;
    form.cat.innerHTML = CATS[l].filter(c => c.kind !== 'texts')
      .map(c => `<option value="${c.id}">${c.title}</option>`).join('');
    document.getElementById('base-field').style.display = 'none';
  };
  form.cat.onchange = () => {
    document.getElementById('base-field').style.display =
      catOf(form.lang.value, form.cat.value)?.kind === 'expr' ? 'block' : 'none';
  };
  form.onsubmit = e => {
    e.preventDefault();
    let ok = true;
    form.querySelectorAll('[data-req]').forEach(f => {
      const inp = f.querySelector('input');
      const bad = !inp.value.trim();
      f.classList.toggle('invalid', bad);
      if (bad) { ok = false; inp.focus(); }
    });
    if (!ok) return;
    const data = Object.fromEntries(new FormData(form));
    const now = Date.now();
    if (i) {
      Object.assign(i, { lang: data.lang, cat: data.cat, term: data.term.trim(), base: data.base.trim(),
        meaning: data.meaning.trim(), pron: data.pron.trim(), definition: data.definition.trim(),
        example: data.example.trim(), examplePt: data.examplePt.trim(), related: data.related.trim(),
        learned: !!data.learned, updated: now });
      log('edit', i.term, i.lang);
      toast('Item atualizado.');
    } else {
      const item = { id: uid(), lang: data.lang, cat: data.cat, term: data.term.trim(), base: data.base.trim(),
        meaning: data.meaning.trim(), pron: data.pron.trim(), definition: data.definition.trim(),
        example: data.example.trim(), examplePt: data.examplePt.trim(), related: data.related.trim(),
        learned: !!data.learned, created: now, updated: now, reviews: 0, lastReviewed: null };
      S.items.push(item);
      log('add', item.term, item.lang);
      if (prefill.fromText) {
        const t = S.texts.find(x => x.id === prefill.fromText);
        if (t && !t.newWords.some(w => norm(w) === norm(item.term))) t.newWords.push(item.term);
      }
      toast('Adicionado à sua base. 🎉');
    }
    save(); closeModal(); render();
  };
}
function textForm(prefill = {}) {
  const t = prefill.id ? S.texts.find(x => x.id === prefill.id) : null;
  const lang = t?.lang || prefill.lang || route.lang || 'en';
  openModal(`<h2>${t ? 'Editar texto' : 'Novo texto com áudio'}</h2>
  <form id="text-form" novalidate>
    <div class="form-grid">
      <div class="field"><label for="t-lang">Idioma</label>
        <select id="t-lang" name="lang">
          <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
          <option value="ja" ${lang === 'ja' ? 'selected' : ''}>日本語</option></select></div>
      <div class="field" data-req><label for="t-title">Título *</label>
        <input id="t-title" name="title" value="${esc(t?.title || '')}">
        <div class="err">Dá um título pro texto.</div></div>
    </div>
    <div class="field" data-req><label for="t-body">Texto *</label>
      <textarea id="t-body" name="body" style="min-height:170px"
        placeholder="Cole o texto aqui. Enter separa parágrafos.">${esc(t?.body || '')}</textarea>
      <div class="err">Cola o texto que você está estudando.</div></div>
    <div class="field"><label for="t-words">Palavras que você ainda não sabe (uma por linha)</label>
      <textarea id="t-words" name="newWords" style="min-height:80px"
        placeholder="realm&#10;nerve">${esc((t?.newWords || []).join('\n'))}</textarea>
      <div class="hint">Elas ficam destacadas no texto até você aprender.</div></div>
    <div class="modal-actions">
      <button type="button" class="btn ghost" data-action="close-modal">Cancelar</button>
      <button type="submit" class="btn primary">${t ? 'Salvar' : 'Adicionar texto'}</button>
    </div>
  </form>`);
  const form = document.getElementById('text-form');
  form.onsubmit = e => {
    e.preventDefault();
    let ok = true;
    form.querySelectorAll('[data-req]').forEach(f => {
      const inp = f.querySelector('input,textarea');
      const bad = !inp.value.trim();
      f.classList.toggle('invalid', bad);
      if (bad) { ok = false; inp.focus(); }
    });
    if (!ok) return;
    const data = Object.fromEntries(new FormData(form));
    const words = data.newWords.split(/[\n,]+/).map(w => w.trim()).filter(Boolean);
    const now = Date.now();
    if (t) {
      Object.assign(t, { lang: data.lang, title: data.title.trim(), body: data.body.trim(),
        newWords: words, updated: now });
      t.learnedWords = t.learnedWords.filter(w => words.some(x => norm(x) === norm(w)));
      log('edit', t.title, t.lang); toast('Texto atualizado.');
      save(); closeModal(); go({ name: 'reader', id: t.id, lang: t.lang });
    } else {
      const text = { id: uid(), lang: data.lang, title: data.title.trim(), body: data.body.trim(),
        newWords: words, learnedWords: [], studied: false, highlights: [], created: now, updated: now };
      S.texts.push(text); log('add', text.title, text.lang); save(); closeModal();
      toast('Texto adicionado. 🎧'); go({ name: 'reader', id: text.id, lang: text.lang });
    }
  };
}
function pasteDetect() {
  openModal(`<h2>Colar e detectar</h2>
  <p style="color:var(--muted);line-height:1.6">Cole um trecho e a gente aponta as palavras que ainda não estão na sua base.</p>
  <div class="field"><label for="pd-lang">Idioma</label>
    <select id="pd-lang"><option value="en">English</option><option value="ja">日本語</option></select></div>
  <div class="field"><label for="pd-text">Trecho</label>
    <textarea id="pd-text" style="min-height:130px" placeholder="Cole aqui…"></textarea></div>
  <div id="pd-result"></div>
  <div class="modal-actions">
    <button class="btn ghost" data-action="close-modal">Fechar</button>
    <button class="btn primary" id="pd-go">Detectar palavras novas</button>
  </div>`);
  document.getElementById('pd-go').onclick = () => {
    const lang = document.getElementById('pd-lang').value;
    const raw = document.getElementById('pd-text').value;
    const known = new Set(S.items.filter(i => i.lang === lang).map(i => norm(i.term)));
    let found;
    if (lang === 'ja') {
      found = [...new Set(raw.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g) || [])].filter(w => !known.has(norm(w)));
    } else {
      found = [...new Set((raw.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || []))].filter(w => !known.has(w));
    }
    document.getElementById('pd-result').innerHTML = found.length
      ? `<p><b>${found.length} palavra(s) fora da sua base:</b></p>
         <div class="chiprow">${found.slice(0, 40).map(w =>
           `<button class="chip" data-action="add-item" data-lang="${lang}" data-term="${esc(w)}">+ ${esc(w)}</button>`).join('')}</div>
         <p style="color:var(--muted)">Toque numa palavra para adicionar com a tradução.</p>`
      : '<p style="color:var(--muted)">Nada novo por aqui — ou o trecho está vazio.</p>';
  };
}

/* ---------------- onboarding / exemplo ---------------- */
function showOnboarding() {
  if (document.querySelector('.onboard')) return;
  const el = document.createElement('div');
  el.className = 'onboard';
  el.innerHTML = `<div class="box">
    <img src="icon.svg" alt="">
    <h1>My Lexico</h1>
    <p><b style="color:var(--mint-bright)">By Berg.</b> Seu dicionário pessoal de inglês e japonês:
    um dicionário-caderno onde você guarda palavras, expressões e textos com áudio —
    e revisa <b>manualmente</b>, no seu ritmo.</p>
    <div class="feats">
      <div class="feat"><b>Base sua, vazia no começo.</b> Nada de conteúdo pronto: cada pessoa monta a própria.</div>
      <div class="feat"><b>Texto com áudio de verdade.</b> Destaque o que não sabe, ouça, aprenda, avance.</div>
      <div class="feat"><b>Você no comando.</b> Sem algoritmo agendando revisão por você.</div>
    </div>
    <div class="actions">
      <button class="btn coral" data-action="onboard-empty">Começar com a base vazia</button>
      <button class="btn ghost" data-action="onboard-example">Explorar com um exemplo removível</button>
    </div>
  </div>`;
  document.body.appendChild(el);
}
function loadExample() {
  const now = Date.now();
  const mk = (lang, cat, term, base, meaning, pron, definition, example, examplePt, related, learned) =>
    ({ id: uid(), lang, cat, term, base, meaning, pron, definition, example, examplePt, related,
       learned: !!learned, created: now, updated: now, reviews: 0, lastReviewed: null, isExample: true });
  S.items.push(
    mk('en', 'palavras', 'realm', '', 'reino', '/relm/', 'a kingdom or area of activity',
      'The king rules the realm.', 'O rei governa o reino.', 'contested realm\nfantasy realm'),
    mk('en', 'palavras', 'nerve', '', 'coragem, sangue-frio', '/nɜːv/', 'courage in a difficult situation',
      'It takes nerve to attack first.', 'É preciso coragem para atacar primeiro.', 'lose your nerve', true),
    mk('en', 'collocations', 'kitchen table', 'kitchen', 'mesa da cozinha', '/ˈkɪtʃɪn ˈteɪbl/', 'a table in a kitchen',
      'We play cards at the kitchen table.', 'Jogamos cartas na mesa da cozinha.', ''),
    mk('en', 'chunks', 'a variety of', 'variety', 'uma variedade de', '', 'many different kinds',
      'There is a variety of cards.', 'Há uma variedade de cartas.', ''),
    mk('en', 'phrasal', 'give up', 'give', 'desistir', '', 'to stop trying',
      'Never give up.', 'Nunca desista.', ''),
    mk('en', 'idioms', 'break the ice', 'break', 'quebrar o gelo', '', 'to ease initial social awkwardness',
      'A joke can break the ice.', 'Uma piada pode quebrar o gelo.', ''),
    mk('ja', 'hiragana', 'さくら', '', 'flor de cerejeira', 'sakura', '', 'さくらがさきます。', 'As flores de cerejeira florescem.', ''),
    mk('ja', 'katakana', 'コーヒー', '', 'café', 'kōhī', '', 'コーヒーをのみます。', 'Eu bebo café.', '', true),
    mk('ja', 'kanji', '猫', '', 'gato', 'ねこ', '', '猫がいます。', 'Há um gato.', ''),
    mk('ja', 'expressoes', 'ありがとうございます', '', 'muito obrigado(a)', 'arigatō gozaimasu', '', '', '', ''),
  );
  S.texts.push({ id: uid(), lang: 'en', title: 'Exemplo — The Little Explorer', example: true,
    body: 'The little explorer crossed the wide valley at dawn. A brave heart and a simple map were all she needed.\n\nBy noon she reached the river. The water was cold, but the bridge was strong, and the village lights were already shining.',
    newWords: ['explorer', 'valley', 'brave', 'bridge'], learnedWords: ['brave'],
    studied: false, highlights: [], created: now, updated: now });
  S.texts.push({ id: uid(), lang: 'ja', title: '例 — さくらの日', example: true,
    body: 'これはてすとです。さくらがさきます。\nかわがながれます。とりがうたいます。',
    newWords: ['さくら', 'かわ'], learnedWords: [], studied: false, highlights: [], created: now, updated: now });
  log('example', 'Exemplo de teste carregado');
  save();
}
function removeExample() {
  S.items = S.items.filter(i => !i.isExample);
  S.texts = S.texts.filter(t => !t.example);
  if (S.lastOpen && ![...S.items,...S.texts].some(x=>x.id===S.lastOpen.id)) S.lastOpen=null;
  log('remove', 'Exemplo de teste removido');
  save(); toast('Exemplo removido. Sua base continua intacta.');
}

/* ---------------- áudio ---------------- */
function speak(text, lang) {
  if (!text) return;
  if (window.AndroidTTS && AndroidTTS.speak) { AndroidTTS.speak(text, LANGS[lang].speech, S.settings.rate); return; }
  if (!('speechSynthesis' in window)) { toast('Este aparelho/navegador não tem voz disponível.'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANGS[lang].speech; u.rate = S.settings.rate;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith(lang === 'ja' ? 'ja' : 'en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
function stopSpeech() {
  if (window.AndroidTTS && AndroidTTS.stop) AndroidTTS.stop();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (reader) reader.playing = false;
}
function playFrom(idx) {
  const t = S.texts.find(x => x.id === reader.textId);
  if (!t || idx >= reader.sentences.length) { stopSpeech(); if (reader) reader.idx = -1; render(); return; }
  reader.idx = idx; reader.playing = true; render();
  const sent = reader.sentences[idx];
  if (window.AndroidTTS && AndroidTTS.speak) {
    AndroidTTS.speak(reader.sentences.slice(idx).join(t.lang === 'ja' ? '' : ' '), LANGS[t.lang].speech, S.settings.rate);
    return;
  }
  if (!('speechSynthesis' in window)) { toast('Sem voz neste navegador.'); reader.playing = false; render(); return; }
  const u = new SpeechSynthesisUtterance(sent);
  u.lang = LANGS[t.lang].speech; u.rate = S.settings.rate;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith(t.lang === 'ja' ? 'ja' : 'en'));
  if (v) u.voice = v;
  u.onend = () => { if (reader && reader.playing) playFrom(idx + 1); };
  speechSynthesis.speak(u);
}

/* ---------------- backup ---------------- */
function exportBackup() {
  const payload = JSON.stringify({ app: 'my-lexico-conceito', exportedAt: new Date().toISOString(), state: S }, null, 2);
  const name = 'my-lexico-conceito-backup-' + todayKey() + '.json';
  if (window.AndroidBridge && AndroidBridge.saveFile) { AndroidBridge.saveFile(name, payload); toast('Backup salvo nos Downloads.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Backup exportado.');
}
function importBackup(file) {
  file.text().then(txt => {
    try {
      const data = JSON.parse(txt);
      const st = data.state || data;
      if (!Array.isArray(st.items) || !Array.isArray(st.texts)) throw new Error('formato');
      confirmModal('Importar backup?',
        `Isso substitui a base atual por ${st.items.length} itens e ${st.texts.length} textos do arquivo.`,
        'Importar', () => {
          S = Object.assign(blankState(), st);
          S.settings = Object.assign(blankState().settings, st.settings || {});
          S.onboarded = true; save(); applyPrefs(); go({ name: 'home' });
          toast('Backup importado. 🎉');
        });
    } catch { toast('Arquivo inválido. Confira se é um backup do My Lexico Conceito.'); }
  });
}

/* ---------------- ações ---------------- */
document.addEventListener('click', e => {
  const back = e.target.closest('.modal-back');
  if (back && e.target === back) { closeModal(); return; }
  const el = e.target.closest('[data-action]');
  // seleção manual no leitor
  if (route.name === 'reader' && !el) {
    setTimeout(() => {
      const sel = String(window.getSelection() || '').trim();
      if (sel && sel.length <= 80) { selection = sel; render(); }
    }, 30);
  }
  if (!el) return;
  const a = el.dataset.action;
  const t = reader ? S.texts.find(x => x.id === reader.textId) : null;
  switch (a) {
    case 'nav': review = route.name === 'review' && el.dataset.route !== 'review' ? review : review;
      go({ name: el.dataset.route, lang: route.lang, focus: el.dataset.route === 'search' }); break;
    case 'set-lang': route.lang = el.dataset.lang; render(); break;
    case 'open-lang': go({ name: 'library', lang: el.dataset.lang }); break;
    case 'open-cat': {
      const c = catOf(el.dataset.lang, el.dataset.cat);
      go({ name: c.kind === 'texts' ? 'texts' : 'category', lang: el.dataset.lang, cat: el.dataset.cat });
      break; }
    case 'set-letter': route.letter = el.dataset.letter || null; route.base = null; render(); break;
    case 'set-base': route.base = route.base === el.dataset.base ? null : el.dataset.base; render(); break;
    case 'open-entry': go({ name: 'entry', id: el.dataset.id }); break;
    case 'open-text': go({ name: 'reader', id: el.dataset.id }); break;
    case 'continue': {
      const last = S.lastOpen;
      if (last?.kind === 'text') go({ name: 'reader', id: last.id });
      else if (last?.kind === 'item') go({ name: 'entry', id: last.id });
      break; }
    case 'add-menu': addMenu(); break;
    case 'add-item': closeModal(); itemForm({ lang: el.dataset.lang, cat: el.dataset.cat, term: el.dataset.term }); break;
    case 'edit-item': itemForm({ id: el.dataset.id }); break;
    case 'add-text': closeModal(); textForm({ lang: el.dataset.lang }); break;
    case 'edit-text': textForm({ id: el.dataset.id }); break;
    case 'paste-detect': pasteDetect(); break;
    case 'close-modal': closeModal(); break;
    case 'speak': speak(el.dataset.text, el.dataset.lang); break;
    case 'toggle-learned': {
      const i = S.items.find(x => x.id === el.dataset.id);
      i.learned = !i.learned; i.updated = Date.now();
      if (i.learned) log('learned', i.term, i.lang);
      save(); render(); toast(i.learned ? '✓ Aprendida!' : 'Voltou para p/ aprender.');
      break; }
    case 'delete-item': {
      const i = S.items.find(x => x.id === el.dataset.id);
      confirmModal('Apagar item?', `“${i.term}” sai da sua base. Isso não tem volta.`, 'Apagar', () => {
        S.items = S.items.filter(x => x.id !== i.id);
        log('remove', i.term, i.lang); save();
        go({ name: 'category', lang: i.lang, cat: i.cat }); toast('Item apagado.');
      });
      break; }
    case 'delete-text': {
      const tx = S.texts.find(x => x.id === el.dataset.id);
      confirmModal('Apagar texto?', `“${tx.title}” sai da sua base. Isso não tem volta.`, 'Apagar', () => {
        S.texts = S.texts.filter(x => x.id !== tx.id);
        log('remove', tx.title, tx.lang); save();
        go({ name: 'texts', lang: tx.lang }); toast('Texto apagado.');
      });
      break; }
    case 'toggle-studied': {
      const tx = S.texts.find(x => x.id === el.dataset.id);
      tx.studied = !tx.studied; tx.updated = Date.now();
      if (tx.studied) log('studied', tx.title, tx.lang);
      save(); render(); toast(tx.studied ? '✓ Texto estudado!' : 'Marcado como não estudado.');
      break; }
    case 'learn-word': case 'unlearn-word': {
      const tx = S.texts.find(x => x.id === el.dataset.id);
      const w = el.dataset.word;
      if (a === 'learn-word') {
        if (!tx.learnedWords.some(x => norm(x) === norm(w))) tx.learnedWords.push(w);
        const item = S.items.find(i => i.lang === tx.lang && norm(i.term) === norm(w));
        if (item) item.learned = true;
        log('learned', w, tx.lang); toast('✓ “' + w + '” aprendida!');
      } else {
        tx.learnedWords = tx.learnedWords.filter(x => norm(x) !== norm(w));
        toast('“' + w + '” voltou para p/ aprender.');
      }
      tx.updated = Date.now(); save(); render();
      break; }
    case 'reader-mode': reader.mode = el.dataset.mode; render();
      if (reader.mode !== 'ler') toast('Toque num trecho para destacar / tocar de novo remove.');
      break;
    case 'player-toggle':
      if (reader.playing) { stopSpeech(); render(); }
      else playFrom(reader.idx >= 0 ? reader.idx : 0);
      break;
    case 'player-stop': stopSpeech(); reader.idx = -1; render(); break;
    case 'sel-clear': selection = ''; window.getSelection()?.removeAllRanges(); render(); break;
    case 'sel-speak': speak(selection, t.lang); break;
    case 'sel-highlight':
      if (t && selection) {
        const exists = t.highlights.some(h => norm(h.text) === norm(selection));
        t.highlights = exists ? t.highlights.filter(h => norm(h.text) !== norm(selection))
          : [...t.highlights, { kind: selection.includes(' ') || selection.length > 12 ? 'frase' : 'palavra', text: selection }];
        save(); selection = ''; render(); toast(exists ? 'Destaque removido.' : 'Destacado. ✨');
      }
      break;
    case 'sel-add': {
      const term = selection; selection = '';
      itemForm({ lang: t.lang, term, fromText: t.id });
      break; }
    case 'review-start': {
      const lang = document.getElementById('rv-lang').value;
      const scope = document.getElementById('rv-scope').value;
      let pool = S.items.filter(i => (!lang || i.lang === lang) &&
        (scope === 'all' || (scope === 'pending' ? !i.learned : i.learned)));
      pool = pool.sort(() => Math.random() - 0.5);
      if (!pool.length) { toast('Nada nesse filtro. Ajusta e tenta de novo.'); break; }
      review = { queue: pool.map(i => i.id), idx: 0, revealed: false, learned: 0, again: 0 };
      render(); break; }
    case 'review-reveal': review.revealed = true; render(); break;
    case 'review-grade': {
      const i = S.items.find(x => x.id === review.queue[review.idx]);
      if (i) {
        i.reviews = (i.reviews || 0) + 1; i.lastReviewed = Date.now();
        if (el.dataset.grade === 'learned') { i.learned = true; review.learned++; log('learned', i.term, i.lang); }
        else if (el.dataset.grade === 'again') { i.learned = false; review.again++; }
        log('review', i.term, i.lang);
      }
      review.idx++; review.revealed = false; save(); render(); break; }
    case 'review-end': review = null; render(); break;
    case 'review-again': review = null; render(); break;
    case 'history-filter': route.filter = el.dataset.filter; render(); break;
    case 'setting': {
      const g = el.dataset.group; let v = el.dataset.value;
      if (g === 'font') v = parseFloat(v);
      S.settings[g] = v; save(); render(); break; }
    case 'export': exportBackup(); break;
    case 'import': document.getElementById('import-file').click(); break;
    case 'load-example': loadExample(); render(); toast('Exemplo carregado. Dá pra remover em Configurações.'); break;
    case 'remove-example':
      confirmModal('Remover exemplo?', 'Só os itens de demonstração saem. O que você criou fica.', 'Remover',
        () => { removeExample(); render(); });
      break;
    case 'reset':
      confirmModal('Apagar tudo?', 'Base, histórico e preferências deste aparelho serão zerados.', 'Apagar tudo', () => {
        S = blankState(); S.onboarded = true; save(); review = null; go({ name: 'home' });
        toast('Tudo zerado. Base nova, do seu jeito.');
      });
      break;
    case 'onboard-empty': case 'onboard-example': {
      S.onboarded = true;
      if (a === 'onboard-example') loadExample();
      save(); document.querySelector('.onboard')?.remove(); render();
      toast(a === 'onboard-example' ? 'Exemplo carregado. Explore à vontade!' : 'Base vazia pronta. Bora estudar!');
      break; }
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'import-file' && e.target.files[0]) importBackup(e.target.files[0]);
  if (e.target.dataset.actionChange === 'rate') {
    S.settings.rate = parseFloat(e.target.value); save(); toast('Velocidade ' + e.target.value + '×');
  }
});
/* cliques de destaque no leitor (palavra/frase/parágrafo) */
document.addEventListener('click', e => {
  if (route.name !== 'reader' || !reader || reader.mode === 'ler') return;
  const t = S.texts.find(x => x.id === reader.textId);
  if (!t) return;
  let kind = null, text = '';
  if (reader.mode === 'paragrafo') {
    const p = e.target.closest('[data-para]');
    if (p) { kind = 'paragrafo'; text = p.dataset.para; }
  } else if (reader.mode === 'frase') {
    const s = e.target.closest('[data-sent]');
    if (s) { kind = 'frase'; text = s.dataset.text; }
  } else if (reader.mode === 'palavra') {
    const sel = String(window.getSelection() || '').trim();
    const unk = e.target.closest('[data-unknown]');
    text = sel || (unk ? unk.dataset.unknown : '');
    if (text) kind = 'palavra';
  }
  if (!kind || !text) return;
  const exists = t.highlights.some(h => h.kind === kind && norm(h.text) === norm(text));
  t.highlights = exists ? t.highlights.filter(h => !(h.kind === kind && norm(h.text) === norm(text)))
    : [...t.highlights, { kind, text }];
  save(); render();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal(); if (selection) { selection = ''; render(); } }
});
window.__conceito = { get state() { return S; }, save, loadExample, removeExample, go };
applyPrefs();
render();
