'use strict';
/* Paridade conceito-1.2: todas as melhorias do My Lexico atual,
   adaptadas ao visual atlas. Revisão continua manual. */
const APP_VERSION_CONCEITO = 'conceito-1.2';
const ELEVEN_KEY_CONCEITO = 'my-lexico-conceito-elevenlabs-v1';
const CAT_ID_MAP = { texto:'texto-com-audio', palavras:'palavras-soltas', collocations:'collocations', chunks:'chunks', phrasal:'phrasal-verbs', idioms:'idioms', hiragana:'hiragana', katakana:'katakana', kanji:'kanji', expressoes:'expressoes' };
const CAT_ID_REVERSE = Object.fromEntries(Object.entries(CAT_ID_MAP).map(([a,b])=>[b,a]));
const cloneP = v => JSON.parse(JSON.stringify(v));
const foldP = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const asArrayP = v => Array.isArray(v) ? v : [];
const asTextP = (v,max=20000) => String(v ?? '').slice(0,max);
const nowIsoP = () => new Date().toISOString();
const fmtDateTimeP = v => v ? new Date(v).toLocaleString('pt-BR',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}) : 'nunca';
function defaultSettingsP(){return {theme:'system',font:1,motion:'auto',rate:.95,voiceEn:'',voiceJa:'',audioProvider:'system',repeatSentence:false,reviewLimit:30,reminders:false,backupReminder:true,driveAuto:false};}
function defaultMetaP(){return {lastBackupAt:null,lastExportAt:null,lastSharedAt:null,lastChangeAt:null,recentSearches:[],snapshots:[],backupHistory:[],tombstones:[],reviewSession:null,drive:{connected:false,account:'',lastUploadAt:null,lastDownloadAt:null,lastRevision:0,lastHash:'',state:'manual',lastError:null},lastError:null};}
function normalizeItemP(i){
  i.id=asTextP(i.id||uid(),200); i.lang=i.lang==='ja'?'ja':'en';
  i.cat=CAT_ID_REVERSE[i.cat]||i.cat||(i.lang==='ja'?'hiragana':'palavras');
  if(!catOf(i.lang,i.cat)||i.cat==='texto') i.cat=i.lang==='ja'?'hiragana':'palavras';
  i.term=asTextP(i.term,1000).trim(); i.base=asTextP(i.base||i.headword,1000).trim();
  i.meaning=asTextP(i.meaning,10000); i.definition=asTextP(i.definition,10000);
  i.pron=asTextP(i.pron||i.pronunciation,1000); i.reading=asTextP(i.reading,1000);
  i.type=asTextP(i.type,200); i.note=asTextP(i.note,10000); i.fromText=asTextP(i.fromText,1000);
  i.example=asTextP(i.example||i.sentence,20000); i.examplePt=asTextP(i.examplePt||i.sentenceTranslation||i.sentenceMeaning,20000);
  i.collocations=asArrayP(i.collocations).map(x=>asTextP(x,1000)).filter(Boolean);
  i.chunks=asArrayP(i.chunks).map(x=>asTextP(x,1000)).filter(Boolean);
  if(!i.related) i.related=[...i.collocations,...i.chunks].join('\n');
  i.tags=[...new Set(asArrayP(i.tags).map(x=>asTextP(x,80).trim()).filter(Boolean))];
  i.favorite=!!i.favorite; i.learned=!!i.learned; i.anki=!!i.anki;
  i.created=Number(i.created)||Date.parse(i.createdAt||'')||Date.now();
  i.updated=Number(i.updated)||Date.parse(i.updatedAt||'')||i.created;
  i.reviews=Number(i.reviews)||0; i.lastReviewed=i.lastReviewed||null;
  i.gradeHistory=asArrayP(i.gradeHistory).slice(-50);
  return i;
}
function normalizeTextP(t){
  t.id=asTextP(t.id||uid(),200); t.lang=t.lang==='ja'?'ja':'en';
  t.title=asTextP(t.title,1000).trim().replace(/\s+/g,' ');
  t.body=normalizeStudyP(t.body||t.text||'',t.lang);
  t.newWords=[...new Set(asArrayP(t.newWords).map(x=>asTextP(x,1000).trim()).filter(Boolean))];
  t.learnedWords=[...new Set(asArrayP(t.learnedWords).map(x=>asTextP(x,1000).trim()).filter(Boolean))];
  const kindMap={palavra:'word',frase:'phrase',paragrafo:'paragraph',word:'word',phrase:'phrase',paragraph:'paragraph'};
  t.highlights=asArrayP(t.highlights).filter(h=>h&&kindMap[h.kind]&&String(h.text||'').trim())
    .map(h=>({kind:kindMap[h.kind],text:asTextP(h.text,20000).trim()}));
  t.studied=!!t.studied; t.anki=!!t.anki; t.example=!!(t.example||t.isExample);
  t.created=Number(t.created)||Date.parse(t.createdAt||'')||Date.now();
  t.updated=Number(t.updated)||Date.parse(t.updatedAt||'')||t.created;
  t.lastStudied=t.lastStudied||null;
  return t;
}
function normalizeStudyP(value,lang){
  if(window.LexicoCore?.normalizeStudyText) return LexicoCore.normalizeStudyText(value,lang);
  const raw=String(value??'').replace(/\r\n?/g,'\n').replace(/\\r\\n|\\n|\\r/g,'\n');
  const jp=(raw.match(/[\u3040-\u30ff\u3400-\u9fff]/g)||[]).length, latin=(raw.match(/[A-Za-zÀ-ÿ]/g)||[]).length;
  if(lang==='ja'||(/[\u3040-\u30ff]/.test(raw)&&jp>=latin))
    return raw.split(/\n+/).map(p=>p.replace(/[ \t]+/g,' ').trim()).filter(Boolean).join('\n\n');
  return raw.split(/\n[ \t]*\n+/).map(p=>p.replace(/\n/g,' ').replace(/[ \t]+/g,' ').trim()).filter(Boolean).join('\n\n');
}
function migrateStateP(){
  S.version=2; S.items=asArrayP(S.items).map(normalizeItemP).filter(i=>i.term);
  S.texts=asArrayP(S.texts).map(normalizeTextP).filter(t=>t.title);
  S.history=asArrayP(S.history).map(h=>({id:h.id||uid(),ts:Number(h.ts)||Date.parse(h.at||'')||Date.now(),
    type:h.type||'edit',label:asTextP(h.label,300),detail:asTextP(h.detail,300),lang:h.lang||'',
    cat:h.cat||h.categoryId||'',targetId:h.targetId||h.itemId||'',targetKind:h.targetKind||'',
    study:h.study!==undefined?!!h.study:['add','learned','review','studied'].includes(h.type)}))
    .sort((a,b)=>b.ts-a.ts).slice(0,5000);
  S.settings=Object.assign(defaultSettingsP(),S.settings||{});
  if(S.settings.font==='xsmall'||S.settings.font==='very-small')S.settings.font=.84; if(S.settings.font==='small')S.settings.font=.92; if(S.settings.font==='large')S.settings.font=1.12;
  if(typeof S.settings.font!=='number'||!Number.isFinite(S.settings.font))S.settings.font=1; S.settings.font=Math.min(1.12,Math.max(.84,S.settings.font));
  if(S.settings.reduceMotion!==undefined)S.settings.motion=S.settings.reduceMotion?'reduced':'auto';
  if(S.settings.audioRate)S.settings.rate=Number(S.settings.audioRate)||S.settings.rate;
  S.meta=Object.assign(defaultMetaP(),S.meta||{});
  S.meta.drive=Object.assign(defaultMetaP().drive,S.meta.drive||{});
  S.lastOpen=S.lastOpen||S.meta.lastOpened||null;
}
migrateStateP();
function save(){try{localStorage.setItem(KEY,JSON.stringify(S));return true;}catch(e){S.meta.lastError='Falha ao salvar localmente';setTimeout(()=>toast('Não consegui salvar neste aparelho. Exporta um backup e libera espaço.'),0);return false;}}
function touchChangeP(){S.meta.lastChangeAt=nowIsoP();}
function log(type,label,lang,opts={}){
  const study=opts.study!==undefined?opts.study:['add','learned','review','studied'].includes(type);
  S.history.unshift({id:uid(),ts:Date.now(),type,label:asTextP(label,300),detail:asTextP(opts.detail,300),
    lang:lang||'',cat:opts.cat||'',targetId:opts.targetId||'',targetKind:opts.targetKind||'',study});
  S.history=S.history.slice(0,5000); touchChangeP();
}
function studyHistoryP(){return S.history.filter(h=>h.study);}
function heatCells(weeks){
  const byDay={}; studyHistoryP().forEach(h=>{const k=todayKey(new Date(h.ts));byDay[k]=(byDay[k]||0)+1;});
  const cells=[];const start=new Date();start.setDate(start.getDate()-(weeks*7-1));start.setDate(start.getDate()-start.getDay());
  for(let i=0;i<weeks*7;i++){const d=new Date(start);d.setDate(start.getDate()+i);const k=todayKey(d),n=byDay[k]||0;
    const lvl=n===0?0:n<3?1:n<6?2:n<10?3:4;
    cells.push(`<button type="button" class="heat-cell ${lvl?'l'+lvl:''}" data-action="history-day" data-day="${k}" title="${d.toLocaleDateString('pt-BR')}: ${n} registros" aria-label="${d.toLocaleDateString('pt-BR')}, ${n} registros"></button>`);}
  return `<div class="heat" role="group" aria-label="Calendário de dias estudados">${cells.join('')}</div>`;
}
function streakStatsP(){
  const days=[...new Set(studyHistoryP().map(h=>todayKey(new Date(h.ts))))].sort();
  const set=new Set(days);let cur=0;const d=new Date();if(!set.has(todayKey(d)))d.setDate(d.getDate()-1);
  while(set.has(todayKey(d))){cur++;d.setDate(d.getDate()-1);}
  let longest=0,run=0,prev=null;
  for(const day of days){const dt=new Date(day+'T12:00:00');run=prev&&((dt-prev)/86400000===1)?run+1:1;longest=Math.max(longest,run);prev=dt;}
  return {current:cur,longest,total:days.length};
}
function streak(){return streakStatsP().current;}
function lastActivityP(lang){const h=S.history.find(x=>x.lang===lang);return h?fmtDate(h.ts):'sem atividade';}
function wordOfDayP(){
  if(!S.items.length)return null;const pool=S.items.filter(i=>!i.learned);const list=pool.length?pool:S.items;
  let h=0;for(const c of todayKey())h=(h*31+c.charCodeAt(0))>>>0;return list[h%list.length];
}
function statusLineP(i){return `${i.learned?'✓ aprendida':'p/ aprender'} · criado ${fmtDate(i.created)} · editado ${fmtDate(i.updated)}${i.lastReviewed?' · última revisão '+fmtDate(i.lastReviewed):' · ainda sem revisão'} · revisão manual, sem retorno automático`;}
function itemRow(i,opts={}){
  const batch=route.batchMode;
  return `<div class="row-wrap">${batch?`<label class="batch-check"><input type="checkbox" data-batch-id="${i.id}" ${route.selected?.includes(i.id)?'checked':''} aria-label="Selecionar ${esc(i.term)}"></label>`:''}
  <button class="row-item" data-action="open-entry" data-id="${i.id}">
    <span class="grow"><span class="term">${i.favorite?'★ ':''}${esc(i.term)}${i.reading?` <small>(${esc(i.reading)})</small>`:''}</span><br>
    <span class="mean">${esc(i.meaning||'sem tradução ainda')}</span>
    ${i.tags?.length?`<span class="tagline">${i.tags.map(t=>'#'+esc(t)).join(' ')}</span>`:''}</span>
    <span class="badge ${i.learned?'':'pending'}">${i.learned?'aprendida':'p/ aprender'}</span></button></div>`;
}

/* ---------- navegação, deep links, voltar, scroll ---------- */
let navStackP=[]; let scrollMapP={}; let lastFocusP=null; let settingsOriginP=null;
function routeHashP(r){
  const q=new URLSearchParams();
  if(r.lang)q.set('lang',r.lang); if(r.cat)q.set('cat',r.cat); if(r.id)q.set('id',r.id);
  if(r.query)q.set('q',r.query); if(r.page)q.set('page',r.page); if(r.day)q.set('day',r.day);
  return '#/'+(r.name||'home')+(q.toString()?'?'+q.toString():'');
}
function parseHashP(){
  const m=location.hash.match(/^#\/([a-z-]+)(?:\?(.*))?$/); if(!m)return null;
  const q=new URLSearchParams(m[2]||'');
  return {name:m[1],lang:q.get('lang')||route.lang||'en',cat:q.get('cat')||undefined,id:q.get('id')||undefined,
    query:q.get('q')||'',page:q.get('page')||undefined,day:q.get('day')||undefined};
}
function go(r,opts={}){
  stopSpeech(); reader=null; selection='';
  const next=Object.assign({lang:route.lang||'en'},r);
  if(!opts.replace&&JSON.stringify(next)!==JSON.stringify(route)){
    scrollMapP[routeHashP(route)]=window.scrollY; navStackP.push(cloneP(route)); navStackP=navStackP.slice(-60);
  }
  route=next;
  if(route.name==='settings'&&!opts.fromSettings)settingsOriginP=navStackP[navStackP.length-1]||{name:'home',lang:route.lang};
  const hash=routeHashP(route);
  if(location.hash!==hash){history[opts.replace?'replaceState':'pushState']({route},'',hash);}
  render();
  requestAnimationFrame(()=>window.scrollTo(0,opts.restoreScroll?scrollMapP[hash]||0:0));
}
function backP(){
  const modal=document.querySelector('.modal-back');
  if(modal){closeModal();return true;}
  if(selection){selection='';window.getSelection()?.removeAllRanges();render();return true;}
  if(route.name==='info'){go({name:'settings',lang:route.lang},{fromSettings:true});return true;}
  const prev=navStackP.pop();
  if(prev){stopSpeech();reader=null;route=prev;history.pushState({route},'',routeHashP(route));render();
    requestAnimationFrame(()=>window.scrollTo(0,scrollMapP[routeHashP(route)]||0));return true;}
  if(route.name!=='home'){go({name:'home',lang:route.lang},{replace:true});return true;}
  return false;
}
window.__lexicoBack=backP;
window.addEventListener('hashchange',()=>{const r=parseHashP();if(r&&JSON.stringify(r)!==JSON.stringify(route)){route=r;render();}});
function shell(content){
  const tab=route.name;
  const navBtn=(name,icon,label)=>`<button class="${tab===name?'on':''}" data-action="nav" data-route="${name}" aria-current="${tab===name?'page':'false'}">${ico(icon)}<span>${label}</span></button>`;
  return `<div class="shell"><aside class="rail">
    <div class="brand"><img src="icon.svg" alt=""><div><b>My Lexico</b><span>Conceito · By Berg</span></div></div>
    <nav aria-label="Principal">${navBtn('home','home','Início')}${navBtn('library','book','Biblioteca')}
    ${navBtn('review','review','Revisar')}${navBtn('history','chart','Histórico')}${navBtn('settings','gear','Configurações')}</nav>
    <div class="spacer"></div><button class="add-btn" data-action="add-menu">+ Adicionar</button></aside>
    <main class="main" id="main"><div class="topbar">
      <div class="brand-mini"><img src="icon.svg" alt=""><b>My Lexico</b></div>
      <label class="searchbox ${tab==='search'?'show':''}">${ico('search')}
      <input id="global-search" type="search" placeholder="Buscar palavra, expressão ou texto…" value="${esc(route.name==='search'?route.query||'':'')}" aria-label="Busca global"></label>
      <button class="icon-btn" data-action="nav" data-route="search" aria-label="Buscar">${ico('search')}</button>
      <button class="icon-btn" data-action="nav" data-route="settings" aria-label="Configurações">${ico('gear')}</button></div>
      ${content}</main>
    <button class="fab" data-action="add-menu" aria-label="Adicionar">+</button>
    <nav class="tabbar" aria-label="Principal">${navBtn('home','home','Início')}${navBtn('library','book','Biblioteca')}
    <span class="tab-gap"></span>${navBtn('review','review','Revisar')}${navBtn('history','chart','Histórico')}</nav></div>`;
}
function render(){
  applyPrefs();
  const views={home:vHome,library:vLibrary,category:vCategory,entry:vEntry,texts:vTexts,reader:vReader,
    review:vReview,history:vHistory,settings:vSettings,search:vSearch,progress:vProgressP,info:vInfoP};
  document.getElementById('app').innerHTML=shell((views[route.name]||vHome)());
  const gs=document.getElementById('global-search');
  if(gs){gs.addEventListener('input',()=>{const q=gs.value;
      if(route.name!=='search'){route={name:'search',lang:route.lang,query:q,focus:true};history.replaceState({route},'',routeHashP(route));render();}
      else{route.query=q;history.replaceState({route},'',routeHashP(route));const r=document.getElementById('search-results');if(r)r.innerHTML=searchResults(q);}
      const n=document.getElementById('global-search');if(n&&document.activeElement!==n){n.focus();n.setSelectionRange(q.length,q.length);}});
    if(route.name==='search'&&route.focus){gs.focus();route.focus=false;}}
  document.querySelectorAll('.heat').forEach(h=>{h.scrollLeft=h.scrollWidth;});
  if(!S.onboarded)showOnboarding();
  checkSharedTextP();
}
function openModal(html){
  lastFocusP=document.activeElement;
  document.getElementById('modal-root').innerHTML=`<div class="modal-back" data-action="modal-back"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">${html}</div></div>`;
  const modal=document.querySelector('.modal'),heading=modal.querySelector('h2');if(heading)heading.id='modal-title';
  modal.querySelectorAll('.field').forEach((field,idx)=>{const label=field.querySelector('label'),control=field.querySelector('input,select,textarea');
    if(label&&control){if(!control.id)control.id='modal-field-'+idx;label.htmlFor=control.id;}});
  const f=modal.querySelector('input:not([type=checkbox]),textarea,select,button');
  if(f)setTimeout(()=>f.focus(),40);
}
function closeModal(){document.getElementById('modal-root').innerHTML='';if(lastFocusP?.focus)lastFocusP.focus();}
function choiceModalP(title,html,buttons){
  return new Promise(resolve=>{openModal(`<h2>${esc(title)}</h2><div class="modal-body">${html}</div>
    <div class="modal-actions wrap">${buttons.map(b=>`<button class="btn ${b.primary?'primary':'ghost'}" data-choice="${esc(b.value)}">${esc(b.label)}</button>`).join('')}</div>`);
    document.querySelectorAll('[data-choice]').forEach(btn=>btn.onclick=()=>{
      const full=document.getElementById('import-full')?.checked;
      closeModal();resolve({value:btn.dataset.choice,full});});});
}

/* ---------- home / progresso ---------- */
function vHome(){
  const total=S.items.length,learned=S.items.filter(i=>i.learned).length;
  const pending=pendingCount('en')+pendingCount('ja');const stats=streakStatsP();
  const recent=[...S.items].sort((a,b)=>b.updated-a.updated).slice(0,5);
  const spotlight=wordOfDayP();const last=S.lastOpen&&[...S.items,...S.texts].some(x=>x.id===S.lastOpen.id)?S.lastOpen:null;
  const today=todayKey();const todayCount=studyHistoryP().filter(h=>todayKey(new Date(h.ts))===today).length;
  const backupWarn=(S.items.length||S.texts.length)&&S.settings.backupReminder&&S.meta.lastChangeAt&&(!S.meta.lastBackupAt||S.meta.lastChangeAt>S.meta.lastBackupAt);
  return `<section class="hero"><div class="kicker">Seu atlas de línguas · By Berg</div><h1>My Lexico</h1>
    <p>Um dicionário-caderno pessoal de inglês e japonês. Você monta a base, você decide o que revisar. Sem algoritmo mandando no seu estudo.</p>
    <div class="row">${total?`<button class="btn coral" data-action="nav" data-route="review">Revisar manualmente${pending?` · ${pending} pendente${pending>1?'s':''}`:''}</button>
    <button class="btn ghost" data-action="add-menu">+ Adicionar algo novo</button>`:`<button class="btn coral" data-action="add-menu">+ Adicionar a primeira palavra ou texto</button>
    <button class="btn ghost" data-action="load-example">Ver exemplo removível</button>`}</div></section>
  ${backupWarn?`<div class="notice" role="status">Há alterações sem backup confirmado. <button data-action="export">Exportar agora</button></div>`:''}
  <div class="stat-row"><div class="stat"><b>${total}</b><span>itens na sua base</span></div>
    <div class="stat"><b>${learned}</b><span>já aprendidos</span></div>
    <div class="stat"><b>${stats.current}🔥</b><span>dias seguidos · maior ${stats.longest}</span></div></div>
  ${last?`<div class="section-title"><h2>Continuar de onde parou</h2></div>
    <button class="row-item" data-action="continue"><span class="grow"><span class="term">${esc(last.label)}</span><br>
    <span class="mean">${esc(last.sub||'')}</span></span><span class="badge">abrir →</span></button>`:''}
  <div class="section-title"><h2>Hoje</h2><button data-action="nav" data-route="progress">progresso →</button></div>
  <div class="card study-today"><div><b>${todayCount}</b><span>registros de estudo hoje</span></div>
    <div><b>${pending}</b><span>p/ aprender</span></div><div><b>${stats.total}</b><span>dias estudados</span></div>
    <div class="chiprow"><button class="btn primary small" data-action="nav" data-route="review">Revisão de hoje</button>
    <button class="btn ghost small" data-action="nav" data-route="progress">Progresso</button>
    <button class="btn ghost small" data-action="nav" data-route="history">Histórico</button></div></div>
  <div class="section-title"><h2>Escolha o idioma</h2></div><div class="grid cols2">
    ${['en','ja'].map(l=>`<button class="card cat-tile" data-action="open-lang" data-lang="${l}">
      <div class="top"><h3>${l==='en'?'🇬🇧 English':'🇯🇵 日本語'}</h3><span class="count">${itemsOf(l).length} itens · ${textsOf(l).length} textos</span></div>
      <div class="mean" style="color:var(--muted)">${pendingCount(l)} p/ aprender · última atividade ${lastActivityP(l)}</div>
      <div class="progress"><i style="width:${itemsOf(l).length?Math.round(itemsOf(l).filter(i=>i.learned).length/itemsOf(l).length*100):0}%"></i></div></button>`).join('')}</div>
  <div class="section-title"><h2>Dias estudados</h2><button data-action="nav" data-route="history">ver histórico →</button></div>
  <div class="card">${heatCells(16)}<p style="color:var(--muted);margin:12px 0 0">Cada quadradinho é um dia. Só abrir o app não conta.</p></div>
  ${spotlight?`<div class="section-title"><h2>Palavra do dia da sua base</h2></div>
    <div class="card" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
      <div style="flex:1;min-width:200px"><div style="font-size:1.7rem;font-weight:850">${esc(spotlight.term)}</div>
      <div style="color:var(--muted)">${esc(spotlight.meaning)}</div></div>
      <button class="btn ghost" data-action="speak" data-text="${esc(spotlight.term)}" data-lang="${spotlight.lang}">${ico('sound')} Ouvir</button>
      <button class="btn primary" data-action="open-entry" data-id="${spotlight.id}">Abrir verbete</button></div>`
    :`<div class="card empty" style="margin-top:26px"><div class="big">🧭</div><h3>Sua base está vazia — e isso é bom</h3>
      <p>Adicione a primeira palavra ou texto, ou carregue um exemplo removível.</p>
      <div class="chiprow" style="justify-content:center"><button class="btn primary" data-action="add-menu">Adicionar o primeiro item</button>
      <button class="btn ghost" data-action="load-example">Carregar exemplo de teste</button></div></div>`}
  ${recent.length?`<div class="section-title"><h2>Recentes</h2></div><div class="list">${recent.map(i=>itemRow(i)).join('')}</div>`:''}`;
}
function vProgressP(){
  const stats=streakStatsP();const byCat=[];
  for(const lang of ['en','ja'])for(const c of CATS[lang]){if(c.kind==='texts')continue;const list=itemsOf(lang,c.id);
    if(list.length)byCat.push({lang,title:c.title,total:list.length,learned:list.filter(i=>i.learned).length});}
  const reviews=S.items.reduce((n,i)=>n+(i.reviews||0),0);
  return `<button class="btn ghost small" data-action="back">${ico('back')} Voltar</button>
  <h1 class="page" style="margin-top:14px">Progresso</h1><p class="sub">Manual, no seu ritmo. Nenhum agendamento automático.</p>
  <div class="stat-row"><div class="stat"><b>${S.items.filter(i=>i.learned).length}/${S.items.length}</b><span>itens aprendidos</span></div>
  <div class="stat"><b>${reviews}</b><span>revisões registradas</span></div>
  <div class="stat"><b>${stats.current}🔥</b><span>sequência · maior ${stats.longest} · ${stats.total} dias</span></div></div>
  <div class="card" style="margin-top:14px">${heatCells(20)}</div>
  <div class="section-title"><h2>Por categoria</h2></div>
  ${byCat.length?`<div class="list">${byCat.map(c=>`<div class="card"><div class="top" style="display:flex;justify-content:space-between"><b>${c.lang==='en'?'English':'日本語'} · ${esc(c.title)}</b><span>${c.learned}/${c.total}</span></div>
    <div class="progress" style="margin-top:10px"><i style="width:${Math.round(c.learned/c.total*100)}%"></i></div></div>`).join('')}</div>`
    :'<div class="card empty"><h3>Sem itens ainda</h3><p>Seu progresso aparece quando sua base crescer.</p></div>'}
  <div class="chiprow" style="margin-top:18px"><button class="btn primary" data-action="nav" data-route="review">Revisar manualmente</button>
  <button class="btn ghost" data-action="nav" data-route="history">Histórico</button></div>`;
}

/* ---------- categoria / verbete ---------- */
function vCategory(){
  const {lang,cat}=route;const c=catOf(lang,cat);
  let items=itemsOf(lang,cat).sort((a,b)=>(a.base||a.term).localeCompare(b.base||b.term,lang==='ja'?'ja':'en'));
  const letters=lang==='ja'?GOJUON:'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const present=new Set(items.map(initialOf));
  const letter=route.letter&&present.has(route.letter)?route.letter:null;
  if(letter)items=items.filter(i=>initialOf(i)===letter);
  if(route.filter==='favorite')items=items.filter(i=>i.favorite);
  if(route.filter==='pending')items=items.filter(i=>!i.learned);
  if(route.filter==='learned')items=items.filter(i=>i.learned);
  if(route.tag)items=items.filter(i=>i.tags.includes(route.tag));
  const tags=[...new Set(itemsOf(lang,cat).flatMap(i=>i.tags))].sort();
  let baseHtml='',shown=items;
  if(c.kind==='expr'){
    const bases=[...new Set(items.map(i=>i.base||i.term))].sort();
    const base=route.base&&bases.includes(route.base)?route.base:null;
    baseHtml=`<p style="color:var(--muted)">1) letra · 2) palavra base pura · 3) expressão completa</p>
      <div class="chiprow" style="margin-bottom:16px">${bases.map(b=>`<button class="chip ${base===b?'on':''}" data-action="set-base" data-base="${esc(b)}">${esc(b)}</button>`).join('')||'<span style="color:var(--muted)">Sem palavras base ainda.</span>'}</div>`;
    shown=base?items.filter(i=>(i.base||i.term)===base):(letter?[]:items);
  }
  return `<button class="btn ghost small" data-action="nav" data-route="library">${ico('back')} Biblioteca</button>
  <h1 class="page" style="margin-top:14px">${c.icon} ${c.title}</h1>
  <p class="sub">${LANGS[lang].label} · ${itemsOf(lang,cat).length} itens</p>
  <div class="toolbar"><div class="chiprow">
    ${[['','Tudo'],['pending','P/ aprender'],['learned','Aprendidas'],['favorite','★ Favoritos']].map(([v,l])=>`<button class="chip ${(route.filter||'')===v?'on':''}" data-action="cat-filter" data-filter="${v}">${l}</button>`).join('')}
    ${tags.map(t=>`<button class="chip ${route.tag===t?'on':''}" data-action="cat-tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}
  </div><button class="btn ghost small" data-action="batch-toggle">${route.batchMode?'Cancelar seleção':'Selecionar vários'}</button></div>
  ${route.batchMode?`<div class="notice">Selecionados: ${(route.selected||[]).length}
    <button data-action="batch-learned">Marcar aprendidos</button><button data-action="batch-favorite">Favoritar</button>
    <button data-action="batch-delete">Excluir lote</button></div>`:''}
  <div class="letter-rail" aria-label="Índice">${letters.map(l=>`<button class="${letter===l?'on':''}" ${present.has(l)?'':'disabled'} data-action="set-letter" data-letter="${l}">${l}</button>`).join('')}
    ${letter?'<button data-action="set-letter" data-letter="" style="width:auto;padding:0 14px">todas</button>':''}</div>
  ${baseHtml}
  ${shown.length?`<div class="list">${shown.map(i=>itemRow(i)).join('')}</div>`
    :`<div class="card empty"><div class="big">${c.icon}</div><h3>${itemsOf(lang,cat).length?'Nada neste filtro / escolha a base':'Nada em '+c.title+' ainda'}</h3>
      <p>Adicione um item ou limpe os filtros.</p><button class="btn primary" data-action="add-item" data-lang="${lang}" data-cat="${cat}">+ Adicionar</button></div>`}`;
}
function vEntry(){
  const i=S.items.find(x=>x.id===route.id);if(!i)return '<div class="card empty"><h3>Item não encontrado</h3></div>';
  S.lastOpen={kind:'item',id:i.id,label:i.term,sub:catOf(i.lang,i.cat).title+' · '+LANGS[i.lang].label};
  const related=[...new Set([...(i.collocations||[]),...(i.chunks||[]),...String(i.related||'').split('\n').map(x=>x.trim()).filter(Boolean)])];
  return `<button class="btn ghost small" data-action="back">${ico('back')} Voltar</button>
  <section class="entry-head" style="margin-top:14px">
    <span class="badge ${i.learned?'':'pending'}">${i.learned?'✓ aprendida':'p/ aprender'}</span>
    ${i.favorite?'<span class="badge">★ favorito</span>':''}${i.anki?'<span class="badge">Está no Anki: Sim</span>':''}
    <div class="term" style="margin-top:10px">${esc(i.term)}</div>
    ${i.reading?`<div class="pron">${esc(i.reading)}</div>`:''}${i.pron?`<div class="pron">${esc(i.pron)}</div>`:''}
    ${i.type?`<div class="pron">${esc(i.type)}</div>`:''}
    <div class="row"><button class="btn primary" data-action="speak" data-text="${esc(i.term)}" data-lang="${i.lang}">${ico('sound')} Ouvir</button>
      <button class="btn ghost light-outline" data-action="toggle-learned" data-id="${i.id}">${i.learned?'↩ Voltar p/ aprender':'✓ Já aprendi'}</button>
      <button class="btn ghost light-outline" data-action="toggle-favorite" data-id="${i.id}">${i.favorite?'★ Favorito':'☆ Favoritar'}</button></div>
  </section><div class="card" style="margin-top:14px">
    <div class="kv"><div class="k">Significado</div><div class="v">${esc(i.meaning||'sem tradução ainda')}</div></div>
    ${i.definition?`<div class="kv"><div class="k">Definição</div><div class="v">${esc(i.definition)}</div>
      <button class="btn ghost small" data-action="speak" data-text="${esc(i.definition)}" data-lang="${i.lang}">${ico('sound')} Ouvir definição</button></div>`:''}
    ${i.example?`<div class="kv"><div class="k">Exemplo</div><div class="example">${esc(i.example)}
      ${i.examplePt?`<div class="pt">${esc(i.examplePt)}</div>`:''}
      <div style="margin-top:10px"><button class="btn ghost small" data-action="speak" data-text="${esc(i.example)}" data-lang="${i.lang}">${ico('sound')} Ouvir exemplo</button></div></div></div>`:''}
    ${related.length?`<div class="kv"><div class="k">Collocations / chunks</div><div class="chiprow">${related.map(r=>`<span class="chip">${esc(r)}</span>`).join('')}</div></div>`:''}
    ${i.tags.length?`<div class="kv"><div class="k">Etiquetas</div><div class="chiprow">${i.tags.map(t=>`<span class="chip">#${esc(t)}</span>`).join('')}</div></div>`:''}
    ${i.note?`<div class="kv"><div class="k">Nota</div><div class="v">${esc(i.note)}</div></div>`:''}
    ${i.fromText?`<p style="color:var(--muted)">Veio do texto: ${esc(i.fromText)}</p>`:''}
    <p style="color:var(--muted);font-size:.88rem">${esc(statusLineP(i))} · revisado ${i.reviews||0}x</p>
    <div class="modal-actions"><button class="btn ghost" data-action="edit-item" data-id="${i.id}">Editar</button>
    <button class="btn danger" data-action="delete-item" data-id="${i.id}">Apagar</button></div></div>`;
}

/* ---------- textos / leitor ---------- */
function vTexts(){
  const lang=route.lang||'en';const texts=textsOf(lang).sort((a,b)=>b.updated-a.updated);
  return `<button class="btn ghost small" data-action="nav" data-route="library">${ico('back')} Biblioteca</button>
  <h1 class="page reader-title" style="margin-top:14px">Texto com áudio</h1>
  <p class="sub">${LANGS[lang].label} · leia, ouça e marque o que ainda não sabe.</p>
  ${texts.length?`<div class="list">${texts.map(t=>{const pend=t.newWords.filter(w=>!t.learnedWords.some(x=>foldP(x)===foldP(w))).length;
    return `<button class="row-item" data-action="open-text" data-id="${t.id}"><span class="grow">
      <span class="term">${esc(t.title)}</span><br><span class="mean">${pend} p/ aprender · ${t.learnedWords.length} aprendida(s) · editado ${fmtDate(t.updated)}</span></span>
      <span class="badge ${t.studied?'':'pending'}">${t.studied?'✓ estudado':'não estudado'}</span></button>`;}).join('')}</div>`
    :`<div class="card empty"><div class="big">🎧</div><h3>Nenhum texto ainda</h3><p>Cole um texto e marque as palavras novas.</p>
      <button class="btn primary" data-action="add-text" data-lang="${lang}">+ Adicionar texto</button></div>`}`;
}
function splitSentences(body,lang){
  return normalizeStudyP(body,lang).split(/\n\n+/).filter(Boolean).map(p=>{
    const parts=p.match(/[^.!?。！？]+[.!?。！？]+["'”’)]?\s*|[^.!?。！？]+$/g)||[p];
    return parts.map(s=>s.trim()).filter(Boolean);});
}
function translationForP(t,word){
  const item=S.items.find(i=>i.lang===t.lang&&foldP(i.term)===foldP(word));
  return item?.meaning||'';
}
function markUnknown(sentence,t){
  let html=esc(sentence);
  const words=t.newWords.filter(w=>!t.learnedWords.some(x=>foldP(x)===foldP(w))).sort((a,b)=>b.length-a.length);
  for(const w of words){const safe=w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=t.lang==='ja'?new RegExp(safe,'gi'):new RegExp('\\b('+safe+')\\b','gi');
    html=html.replace(re,m=>`<mark class="unknown" data-unknown="${esc(w)}" title="Palavra p/ aprender">${m}</mark>`);}
  return html;
}
function applyWordHighlightsP(html,t){
  for(const h of t.highlights.filter(x=>x.kind==='word')){
    if(t.learnedWords.some(w=>foldP(w)===foldP(h.text)))continue;
    const safe=h.text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=t.lang==='ja'?new RegExp('(?<!<[^>]*)('+safe+')','gi'):new RegExp('(?<!<[^>]*)\\b('+safe+')\\b','gi');
    try{html=html.replace(re,m=>m.includes('unknown')?m:`<span class="hl-word">${m}</span>`);}catch{}
  }return html;
}
function vReader(){
  const t=S.texts.find(x=>x.id===route.id);if(!t)return '<div class="card empty"><h3>Texto não encontrado</h3></div>';
  if(!reader||reader.textId!==t.id)reader={textId:t.id,mode:'ler',playing:false,paused:false,idx:-1,sentences:splitSentences(t.body,t.lang).flat()};
  S.lastOpen={kind:'text',id:t.id,label:t.title,sub:'Texto com áudio · '+LANGS[t.lang].label};
  const paras=splitSentences(t.body,t.lang);let sIdx=-1;
  const bodyHtml=paras.map(p=>{const pText=p.join(t.lang==='ja'?'':' ');
    const pHl=t.highlights.some(h=>h.kind==='paragraph'&&foldP(h.text)===foldP(pText));
    return `<p class="${pHl?'hl-para':''}" data-para="${esc(pText)}" tabindex="0">${p.map(s=>{sIdx++;
      const fHl=t.highlights.some(h=>h.kind==='phrase'&&foldP(h.text)===foldP(s));
      const inner=applyWordHighlightsP(markUnknown(s,t),t);
      return `<span class="sent ${fHl?'hl-phrase':''} ${reader.idx===sIdx?'playing':''}" data-sent="${sIdx}" data-text="${esc(s)}" tabindex="0">${inner}</span>`;
    }).join(t.lang==='ja'?'':' ')}</p>`;}).join('');
  const pend=t.newWords.filter(w=>!t.learnedWords.some(x=>foldP(x)===foldP(w)));
  const wordRow=(w,learned)=>{const tr=translationForP(t,w);return `<div class="switch-row"><span class="grow">
    <span class="t">${esc(w)}</span><span class="word-translation">${tr?esc(tr):'sem tradução ainda'}</span></span>
    <span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="speak" data-text="${esc(w)}" data-lang="${t.lang}" aria-label="Ouvir ${esc(w)}">${ico('sound')}</button>
    ${learned?`<button class="btn ghost small" data-action="unlearn-word" data-id="${t.id}" data-word="${esc(w)}">↩ voltar</button>`
      :`<button class="btn primary small" data-action="learn-word" data-id="${t.id}" data-word="${esc(w)}">✓ já aprendi</button>`}</span></div>`;};
  return `<button class="btn ghost small" data-action="back">${ico('back')} Voltar</button>
  <h1 class="page reader-title" style="margin-top:14px">${esc(t.title)}</h1>
  <p class="sub">${LANGS[t.lang].label} · ${t.studied?'✓ estudado':'ainda não estudado'} · criado ${fmtDate(t.created)} · editado ${fmtDate(t.updated)}${t.lastStudied?' · estudado em '+fmtDate(t.lastStudied):''}</p>
  <div class="seg" role="group" aria-label="Destacar" style="max-width:640px;margin-bottom:10px">
    ${[['ler','📖 Ler'],['word','Palavra'],['phrase','Frase'],['paragraph','Parágrafo']].map(([m,l])=>`<button class="${reader.mode===m?'on':''}" data-action="reader-mode" data-mode="${m}">${l}</button>`).join('')}</div>
  <p class="hint-line">Destacar: toque no trecho; toque de novo remove. Clicar no texto não seleciona tudo nem toca áudio. Selecione manualmente para adicionar.</p>
  <div class="legend"><span><i class="sw unknown-sw"></i>p/ aprender</span><span><i class="sw word-sw"></i>palavra</span>
    <span><i class="sw phrase-sw"></i>frase sublinhada</span><span><i class="sw para-sw"></i>parágrafo sublinhado</span></div>
  <article class="card reader" data-mode="${reader.mode}" id="reader-body">${bodyHtml}</article>
  <div class="player" role="group" aria-label="Player do texto">
    <button class="play small-play" data-action="player-toggle" aria-label="${reader.playing?'Pausar':'Ouvir texto'}">${reader.playing?'❚❚':'▶'}</button>
    <button class="player-btn" data-action="player-prev" aria-label="Frase anterior">⏮</button>
    <button class="player-btn" data-action="player-next" aria-label="Próxima frase">⏭</button>
    <div class="meta"><b>${esc(t.title)}</b><span>${reader.playing?'tocando frase '+(reader.idx+1):'toque no play'} · ${reader.sentences.length} frases</span></div>
    <label class="sr-only" for="rate">Velocidade</label><select id="rate" data-action-change="rate">
      ${[.7,.85,.95,1,1.1,1.25].map(r=>`<option value="${r}" ${S.settings.rate===r?'selected':''}>${r}×</option>`).join('')}</select>
    <button class="player-btn ${S.settings.repeatSentence?'on':''}" data-action="player-repeat" aria-pressed="${!!S.settings.repeatSentence}" title="Repetir frase">🔁</button>
    <button class="btn ghost small light-outline" data-action="player-stop">Parar</button></div>
  <div class="grid cols2" style="margin-top:18px">
    <section class="card"><h3 style="margin-top:0">Palavra p/ aprender (${pend.length})</h3>
      ${pend.length?pend.map(w=>wordRow(w,false)).join(''):'<p style="color:var(--muted)">Nenhuma. 🎉</p>'}</section>
    <section class="card"><h3 style="margin-top:0">Palavra aprendida (${t.learnedWords.length})</h3>
      ${t.learnedWords.length?t.learnedWords.map(w=>wordRow(w,true)).join(''):'<p style="color:var(--muted)">As que você aprender aparecem aqui.</p>'}</section></div>
  ${t.highlights.length?`<section class="card" style="margin-top:14px"><h3 style="margin-top:0">Destaques (${t.highlights.length})</h3>
    ${t.highlights.map((h,idx)=>`<div class="switch-row"><span class="grow"><b>${h.kind==='word'?'Palavra':h.kind==='phrase'?'Frase':'Parágrafo'}</b><br>${esc(h.text)}</span>
      <button class="btn ghost small" data-action="highlight-remove" data-id="${t.id}" data-index="${idx}">Remover</button></div>`).join('')}</section>`:''}
  <div class="modal-actions">
    <button class="btn ${t.studied?'primary':'ghost'} studied-btn" data-action="toggle-studied" data-id="${t.id}">${t.studied?'✓ Estudado':'Marcar estudado'}</button>
    <button class="btn ghost" data-action="edit-text" data-id="${t.id}">Editar texto</button>
    <button class="btn danger" data-action="delete-text" data-id="${t.id}">Apagar</button></div>
  ${selection?`<div class="selbar" role="toolbar" aria-label="Ações da seleção"><span class="sel-text">“${esc(selection)}”</span>
    <button data-action="sel-add">1 · Adicionar ao dicionário</button><button data-action="sel-highlight">Destacar</button>
    <button data-action="sel-speak">Ouvir</button><button data-action="sel-clear" aria-label="Limpar seleção">✕</button></div>`:''}`;
}

/* ---------- revisão manual / histórico / busca ---------- */
function vReview(){
  if(!review&&S.meta.reviewSession?.queue?.length)review=cloneP(S.meta.reviewSession);
  if(!review){
    const pend=S.items.filter(i=>!i.learned).length;const tags=[...new Set(S.items.flatMap(i=>i.tags))].sort();
    return `<h1 class="page">Revisar</h1><p class="sub">Revisão <b>manual</b>: você escolhe idioma, escopo e limite. Graus só registram; nada agenda retorno automático.</p>
    <div class="card"><div class="form-grid">
      <div class="field"><label for="rv-lang">Idioma</label><select id="rv-lang"><option value="">English + 日本語</option><option value="en">English</option><option value="ja">日本語</option></select></div>
      <div class="field"><label for="rv-cat">Categoria</label><select id="rv-cat"><option value="">Todas</option>
        ${[...CATS.en,...CATS.ja].filter(c=>c.kind!=='texts').map(c=>`<option value="${c.id}">${c.title}</option>`).join('')}</select></div>
      <div class="field"><label for="rv-scope">O que revisar</label><select id="rv-scope">
        <option value="pending">Só p/ aprender (${pend})</option><option value="all">Tudo (${S.items.length})</option>
        <option value="learned">Só aprendidas</option><option value="favorite">★ Favoritos</option></select></div>
      <div class="field"><label for="rv-tag">Etiqueta</label><select id="rv-tag"><option value="">Todas</option>${tags.map(t=>`<option>${esc(t)}</option>`).join('')}</select></div>
      <div class="field"><label for="rv-limit">Limite desta sessão</label><select id="rv-limit">
        ${[10,20,30,50,100].map(n=>`<option ${S.settings.reviewLimit===n?'selected':''}>${n}</option>`).join('')}</select></div></div>
      <button class="btn coral" style="width:100%;min-height:58px" data-action="review-start" ${S.items.length?'':'disabled'}>Começar revisão manual</button>
      ${S.items.length?'':'<p style="color:var(--muted);text-align:center">Adicione itens primeiro.</p>'}</div>`;
  }
  if(review.idx>=review.queue.length){
    return `<h1 class="page">Revisão concluída 🎉</h1><p class="sub">${review.queue.length} item(ns): ${review.learned} aprendido(s), ${review.again} para continuar.</p>
    <div class="chiprow"><button class="btn primary" data-action="review-again">Revisar de novo</button>
    <button class="btn ghost" data-action="nav" data-route="home">Início</button></div>`;
  }
  const i=S.items.find(x=>x.id===review.queue[review.idx]);if(!i){review.idx++;return vReview();}
  return `<h1 class="page">Revisar</h1><p class="sub">${review.idx+1} de ${review.queue.length} · ${catOf(i.lang,i.cat).title} · manual</p>
  <div class="progress" style="margin-bottom:16px"><i style="width:${Math.round(review.idx/review.queue.length*100)}%"></i></div>
  <section class="review-card"><div class="term">${esc(i.term)}</div>${i.reading?`<div class="pron">${esc(i.reading)}</div>`:''}
    ${i.pron?`<div class="pron">${esc(i.pron)}</div>`:''}
    <div><button class="btn ghost light-outline" data-action="speak" data-text="${esc(i.term)}" data-lang="${i.lang}">${ico('sound')} Ouvir</button></div>
    ${review.revealed?`<div class="answer"><div class="mean">${esc(i.meaning)}</div>${i.definition?`<div>${esc(i.definition)}</div>`:''}
      ${i.example?`<div class="ex">${esc(i.example)}${i.examplePt?'<br>'+esc(i.examplePt):''}</div>`:''}</div>`
      :'<div><button class="btn primary" data-action="review-reveal" style="min-height:56px">Mostrar significado</button></div>'}</section>
  ${review.revealed?`<div class="review-actions grades">
    <button class="btn danger" data-action="review-grade" data-grade="again">Errei</button>
    <button class="btn ghost" data-action="review-grade" data-grade="hard">Difícil</button>
    <button class="btn ghost" data-action="review-grade" data-grade="good">Bom</button>
    <button class="btn primary" data-action="review-grade" data-grade="easy">Fácil</button></div>
    <div class="chiprow" style="margin-top:10px"><button class="btn ghost small" data-action="review-grade" data-grade="skip">Pular sem registrar</button>
    <button class="btn ghost small" data-action="review-pause">Pausar e continuar depois</button></div>`
    :`<div class="review-actions" style="grid-template-columns:1fr 1fr"><button class="btn ghost" data-action="review-pause">Pausar</button>
      <button class="btn ghost" data-action="review-end">Encerrar</button></div>`}`;
}
function vHistory(){
  const typeLabel={add:'Adicionado',edit:'Editado',learned:'Aprendido',review:'Revisado',studied:'Texto estudado',remove:'Removido',example:'Exemplo'};
  const filter=route.filter||'',lang=route.langFilter||'',day=route.day||'';
  let events=S.history.filter(h=>(!filter||h.type===filter)&&(!lang||h.lang===lang)&&(!day||todayKey(new Date(h.ts))===day));
  const byDay={};events.forEach(h=>{const k=fmtDate(h.ts);(byDay[k]=byDay[k]||[]).push(h);});
  const stats=streakStatsP();
  return `<h1 class="page">Histórico</h1><p class="sub">Seu rastro de estudo. Abrir o app não conta; toque num dia ou registro.</p>
  <div class="stat-row"><div class="stat"><b>${stats.current}🔥</b><span>sequência atual</span></div>
  <div class="stat"><b>${stats.longest}</b><span>maior sequência</span></div>
  <div class="stat"><b>${stats.total}</b><span>dias estudados</span></div></div>
  <div class="card" style="margin-top:14px">${heatCells(20)}${day?`<p>Dia selecionado: <b>${esc(day)}</b> <button data-action="history-day" data-day="">limpar</button></p>`:''}</div>
  <div class="chiprow" style="margin:18px 0 6px"><button class="chip ${!filter?'on':''}" data-action="history-filter" data-filter="">Tudo</button>
    ${Object.entries(typeLabel).map(([k,v])=>`<button class="chip ${filter===k?'on':''}" data-action="history-filter" data-filter="${k}">${v}</button>`).join('')}
    <button class="chip ${lang==='en'?'on':''}" data-action="history-lang" data-lang="en">English</button>
    <button class="chip ${lang==='ja'?'on':''}" data-action="history-lang" data-lang="ja">日本語</button></div>
  ${Object.keys(byDay).length?Object.entries(byDay).map(([d,evs])=>`<div class="section-title"><h2>${d}</h2></div>
    <div class="card" style="padding:6px 20px">${evs.map(h=>`<button class="event event-btn" data-action="history-open" data-id="${h.id}">
      <span class="dot ${h.type==='remove'?'coral':''}"></span><span><b>${typeLabel[h.type]||h.type}</b> · ${esc(h.label)}
      ${h.detail?`<br><small>${esc(h.detail)}</small>`:''}<br><time>${new Date(h.ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</time></span></button>`).join('')}</div>`).join('')
    :'<div class="card empty"><div class="big">🗓️</div><h3>Nada neste filtro</h3><p>Estude algo e o registro aparece.</p></div>'}`;
}
function searchScoreP(q,fields){
  if(window.LexicoCore?.searchScore)return LexicoCore.searchScore(q,fields);
  const f=foldP(q);let score=-1,snippet='';
  for(const field of fields){const raw=String(field??''),v=foldP(raw);if(!v)continue;
    const c=v===f?100:v.startsWith(f)?85:v.includes(f)?55:-1;if(c>score){score=c;snippet=raw.slice(0,110);}}
  return score<0?null:{score,snippet};
}
function searchResults(q){
  const raw=String(q||'').trim();
  if(!raw)return `<div class="card empty"><div class="big">🔎</div><h3>Busque na sua base</h3><p>Palavra, significado, etiqueta ou texto.</p>
    ${S.meta.recentSearches.length?`<div class="chiprow" style="justify-content:center">${S.meta.recentSearches.map(x=>`<button class="chip" data-action="search-recent" data-query="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <button class="btn ghost small" data-action="search-clear-recent">Limpar recentes</button>`:''}</div>`;
  const lang=route.langFilter||'',cat=route.catFilter||'',status=route.statusFilter||'';
  let items=S.items.map(i=>({i,m:searchScoreP(raw,[i.term,i.meaning,i.definition,i.base,i.reading,...i.tags,i.example])}))
    .filter(x=>x.m&&(!lang||x.i.lang===lang)&&(!cat||x.i.cat===cat)&&(!status||(status==='favorite'?x.i.favorite:status==='learned'?x.i.learned:!x.i.learned)))
    .sort((a,b)=>b.m.score-a.m.score);
  let texts=S.texts.map(t=>({t,m:searchScoreP(raw,[t.title,t.body,...t.newWords])}))
    .filter(x=>x.m&&(!lang||x.t.lang===lang)&&(!cat||cat==='texto')).sort((a,b)=>b.m.score-a.m.score);
  if(!items.length&&!texts.length)return `<div class="card empty"><div class="big">🤷</div><h3>Nada encontrado para “${esc(raw)}”</h3>
    <button class="btn primary" data-action="add-item" data-term="${esc(raw)}">+ Adicionar “${esc(raw)}”</button></div>`;
  return `${items.length?`<div class="section-title"><h2>Itens (${items.length})</h2></div><div class="list">${items.map(x=>itemRow(x.i)).join('')}</div>`:''}
  ${texts.length?`<div class="section-title"><h2>Textos (${texts.length})</h2></div><div class="list">${texts.map(x=>`<button class="row-item" data-action="open-text" data-id="${x.t.id}">
    <span class="grow"><span class="term">${esc(x.t.title)}</span><br><span class="mean">${esc(x.m.snippet)}</span></span></button>`).join('')}</div>`:''}`;
}
function vSearch(){
  return `<h1 class="page">Buscar</h1><p class="sub">Em toda a sua base, com filtros.</p>
  <div class="toolbar"><div class="chiprow">
    ${[['','Todos'],['en','English'],['ja','日本語']].map(([v,l])=>`<button class="chip ${(route.langFilter||'')===v?'on':''}" data-action="search-lang" data-lang="${v}">${l}</button>`).join('')}
    ${[['','Qualquer status'],['pending','P/ aprender'],['learned','Aprendidas'],['favorite','★ Favoritos']].map(([v,l])=>`<button class="chip ${(route.statusFilter||'')===v?'on':''}" data-action="search-status" data-status="${v}">${l}</button>`).join('')}
  </div><select id="search-cat" aria-label="Categoria"><option value="">Todas categorias</option>
    ${[...CATS.en,...CATS.ja].map(c=>`<option value="${c.id}" ${route.catFilter===c.id?'selected':''}>${c.title}</option>`).join('')}</select></div>
  <div id="search-results">${searchResults(route.query||'')}</div>`;
}

/* ---------- configurações / info ---------- */
function elevenConfigP(){try{return Object.assign({apiKey:'',voiceId:'',model:'eleven_multilingual_v2'},JSON.parse(localStorage.getItem(ELEVEN_KEY_CONCEITO)||'{}'));}catch{return {apiKey:'',voiceId:'',model:'eleven_multilingual_v2'};}}
function saveElevenP(patch){const c=Object.assign(elevenConfigP(),patch);localStorage.setItem(ELEVEN_KEY_CONCEITO,JSON.stringify(c));return c;}
function driveConfigP(){return window.MY_LEXICO_CONCEITO_DRIVE_CONFIG||window.MY_LEXICO_DRIVE_CONFIG||{};}
function driveStatusTextP(){
  const cfg=driveConfigP(),d=S.meta.drive;
  if(d.connected)return `Conectado${d.account?' como '+d.account:''} · manual por padrão`;
  if(window.AndroidLexico&&!cfg.androidClientId)return 'Login direto aguardando novo cliente OAuth Android para com.berg.mylexico.conceito + SHA-1. Manual pelo seletor funciona.';
  if(!window.AndroidLexico)return 'Web: login só em origem autorizada no Google. Neste teste local pode ser recusado; manual por compartilhar/baixar funciona.';
  return 'Desconectado · pasta visível My Lexico · manual por padrão';
}
function settingRowP(title,desc,control,keywords=''){
  return `<div class="switch-row setting-row" data-search="${esc(foldP(title+' '+desc+' '+keywords))}">
    <div class="grow"><div class="t">${title}</div><div class="d">${desc}</div></div>${control}</div>`;
}
function vSettings(){
  const st=S.settings,eleven=elevenConfigP(),voices=voiceOptionsP();
  const seg=(g,v,l,cur,label=l)=>`<button class="chip ${String(cur)===String(v)?'on':''}" data-action="setting" data-group="${g}" data-value="${v}" aria-label="${label}" aria-pressed="${String(cur)===String(v)}">${l}</button>`;
  const sw=(g,on,label)=>`<button class="switch" role="switch" aria-checked="${!!on}" aria-label="${label}" data-action="setting" data-group="${g}" data-value="${on?'false':'true'}"></button>`;
  return `<button class="btn ghost small" data-action="back">${ico('back')} Voltar</button>
  <h1 class="page" style="margin-top:14px">Configurações</h1><p class="sub">Profissional, mas sem complicar. ${APP_VERSION_CONCEITO}</p>
  <div class="field"><label for="settings-search">Buscar nas configurações</label>
    <input id="settings-search" type="search" placeholder="tema, backup, Drive, voz…" value="${esc(route.settingsQuery||'')}"></div>
  <div id="settings-sections">
  <section class="card settings-section"><h3>Aparência</h3>
    ${settingRowP('Tema','Claro, escuro ou sistema',`<div class="chiprow">${seg('theme','light','Claro',st.theme)}${seg('theme','dark','Escuro',st.theme)}${seg('theme','system','Sistema',st.theme)}</div>`)}
    ${settingRowP('Tamanho da letra','Muito pequena, pequena, média ou grande',`<div class="chiprow font-options">${seg('font','.84','Muito pequena',st.font,'Fonte muito pequena')}${seg('font','.92','Pequena',st.font,'Fonte pequena')}${seg('font','1','Média',st.font,'Fonte média')}${seg('font','1.12','Grande',st.font,'Fonte grande')}</div>`,'muito pequena elegante')}
    ${settingRowP('Reduzir animações','Menos movimento',sw('motionReduced',st.motion==='reduced','Reduzir animações'))}
  </section>
  <section class="card settings-section"><h3>Dados e backup</h3>
    <p style="color:var(--muted)">${S.items.length} itens · ${S.texts.length} textos · último backup ${fmtDateTimeP(S.meta.lastBackupAt)} · última exportação ${fmtDateTimeP(S.meta.lastExportAt)}</p>
    ${S.meta.lastChangeAt&&(!S.meta.lastBackupAt||S.meta.lastChangeAt>S.meta.lastBackupAt)?'<p class="warn">Há alterações sem backup confirmado.</p>':''}
    <div class="chiprow">
      <button class="btn ghost" data-action="export">⬇ Backup completo JSON</button>
      <button class="btn ghost" data-action="share-backup">Compartilhar backup</button>
      <button class="btn ghost" data-action="export-notes">Notas legíveis (.md)</button>
      <button class="btn ghost" data-action="share-notes">Compartilhar notas</button>
      <button class="btn ghost" data-action="import">⬆ Importar backup</button>
      <button class="btn ghost" data-action="import-anki">Importar .apkg do Anki</button>
      <input type="file" id="import-file" accept="application/json,.json" class="sr-only" aria-label="Arquivo de backup">
      <input type="file" id="anki-file" accept=".apkg" class="sr-only" aria-label="Arquivo Anki">
      ${S.meta.snapshots.length?'<button class="btn ghost" data-action="restore-snapshot">Desfazer última importação</button>':''}
    </div>
    ${settingRowP('Avisar backup pendente','Mostra aviso quando há alterações sem backup',sw('backupReminder',st.backupReminder,'Avisar backup'))}
    ${settingRowP('Exemplo de teste','Removível; sua base fica',S.items.some(i=>i.isExample)||S.texts.some(t=>t.example)
      ?'<button class="btn danger small" data-action="remove-example">Remover exemplo</button>'
      :'<button class="btn ghost small" data-action="load-example">Carregar exemplo</button>')}
    ${settingRowP('Zerar tudo neste aparelho','Apaga base/config/histórico/snapshots e chave ElevenLabs; não apaga Drive remoto','<button class="btn danger small" data-action="reset">Zerar tudo</button>','reset apagar')}
  </section>
  <section class="card settings-section"><h3>Google Drive</h3>
    <p style="color:var(--muted)">${esc(driveStatusTextP())}</p>
    ${S.meta.drive.lastError?`<p class="warn">Último erro: ${esc(S.meta.drive.lastError)}</p>`:''}
    <div class="chiprow">
      <button class="btn ghost" data-action="drive-manual-save">Salvar manual no Drive</button>
      <button class="btn ghost" data-action="drive-manual-restore">Restaurar manual</button>
      ${S.meta.drive.connected?`<button class="btn primary" data-action="drive-save">Salvar direto</button>
        <button class="btn ghost" data-action="drive-restore">Restaurar direto</button>
        <button class="btn danger" data-action="drive-disconnect">Desconectar</button>`
        :'<button class="btn primary" data-action="drive-connect">Entrar com Google</button>'}
    </div>
    ${settingRowP('Salvar automaticamente','Desligado por padrão; nunca sobrescreve sem conflito ser resolvido',sw('driveAuto',st.driveAuto,'Drive automático'))}
  </section>
  <section class="card settings-section"><h3>Estudo</h3>
    ${settingRowP('Limite padrão da revisão','Você ainda escolhe na sessão',`<div class="chiprow">${[10,20,30,50].map(n=>seg('reviewLimit',n,n,st.reviewLimit)).join('')}</div>`)}
    ${settingRowP('Lembretes','Opt-in; sem agendamento automático de revisão',sw('reminders',st.reminders,'Lembretes'))}
    <div class="chiprow"><button class="btn ghost" data-action="nav" data-route="review">Revisão manual</button>
    <button class="btn ghost" data-action="nav" data-route="progress">Progresso</button>
    <button class="btn ghost" data-action="nav" data-route="history">Histórico</button></div>
  </section>
  <section class="card settings-section"><h3>Áudio</h3>
    ${settingRowP('Provedor','Melhor voz Google/sistema ou ElevenLabs opcional',`<div class="chiprow">${seg('audioProvider','system','Aparelho',st.audioProvider)}${seg('audioProvider','eleven','ElevenLabs',st.audioProvider)}</div>`)}
    ${settingRowP('Velocidade','Palavra, exemplo, frase e texto',`<select id="audio-rate" aria-label="Velocidade do áudio">${[.7,.85,.95,1,1.1,1.25].map(r=>`<option value="${r}" ${st.rate===r?'selected':''}>${r}×</option>`).join('')}</select>`)}
    <div class="form-grid">
      <div class="field"><label for="voice-en">Voz English</label><select id="voice-en"><option value="">Melhor automática</option>${voices.en.map(v=>`<option value="${esc(v.name)}" ${st.voiceEn===v.name?'selected':''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>
      <div class="field"><label for="voice-ja">Voz 日本語</label><select id="voice-ja"><option value="">Melhor automática</option>${voices.ja.map(v=>`<option value="${esc(v.name)}" ${st.voiceJa===v.name?'selected':''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>
    </div>
    <div class="chiprow"><button class="btn ghost small" data-action="test-voice" data-lang="en">Testar English</button>
    <button class="btn ghost small" data-action="test-voice" data-lang="ja">Testar 日本語</button>
    <button class="btn ghost small" data-action="audio-diagnostic">Diagnóstico de voz</button></div>
    <div class="field"><label for="eleven-key">ElevenLabs — sua chave (só neste aparelho)</label>
      <input id="eleven-key" type="password" autocomplete="off" placeholder="${eleven.apiKey?'chave salva ••••••••':'cole sua chave'}">
      <div class="hint">Fora de backup, exportação, Drive e logs. Sem chave/crédito, volta pra voz do aparelho.</div></div>
    <div class="form-grid"><div class="field"><label for="eleven-voice">Voice ID</label><input id="eleven-voice" value="${esc(eleven.voiceId)}"></div>
    <div class="field"><label for="eleven-model">Modelo</label><input id="eleven-model" value="${esc(eleven.model)}"></div></div>
    <div class="chiprow"><button class="btn ghost small" data-action="eleven-save">Salvar ElevenLabs</button>
    <button class="btn ghost small" data-action="eleven-test">Testar ElevenLabs</button>
    <button class="btn danger small" data-action="eleven-remove">Remover chave</button></div>
  </section>
  <section class="card settings-section"><h3>Sobre</h3>
    <p style="color:var(--muted)">My Lexico Conceito · By Berg · ${APP_VERSION_CONCEITO}. Teste paralelo, base própria, revisão manual.</p>
    <div class="chiprow">
      <button class="btn ghost small" data-action="info" data-page="news">Novidades</button>
      <button class="btn ghost small" data-action="info" data-page="help">Ajuda</button>
      <button class="btn ghost small" data-action="info" data-page="privacy">Privacidade</button>
      <button class="btn ghost small" data-action="diagnostics">Diagnóstico</button>
      <button class="btn ghost small" data-action="check-update">Verificar atualização</button>
      <button class="btn ghost small" data-action="install-pwa">Instalar app web</button>
    </div></section></div>`;
}
function vInfoP(){
  const page=route.page||'help';
  const bodies={
    news:`<h1 class="page">Novidades ${APP_VERSION_CONCEITO}</h1><p>Nova fonte Muito pequena, menor que a Pequena e mais elegante, mantendo alvos de toque. Correções do teste profundo: toque maior, toast único, player sem cobrir o título, home vazia guiada e acessibilidade. Paridade completa com as funcionalidades do My Lexico atual dentro do conceito atlas: marcações, histórico/heatmap, backup compatível, Drive manual/direto arquitetado, ElevenLabs opcional, Anki import, PWA e Android ao lado.</p>`,
    help:`<h1 class="page">Ajuda</h1><p>Adicione pelo botão central. Em expressões: letra → palavra base pura → expressão. No texto, selecione manualmente para adicionar com tradução PT obrigatória; destaque palavra/frase/parágrafo tocando no trecho. Revisão é manual: você escolhe quando e o que revisar.</p>`,
    privacy:`<h1 class="page">Privacidade</h1><p>Sua base fica neste aparelho. Backup/Drive/compartilhar só quando você manda. Drive direto usa escopo drive.file e pasta visível My Lexico. Chave ElevenLabs fica só no aparelho e fora de backup/Drive. <a href="privacy.html">Texto completo</a>.</p>`};
  return `<button class="btn ghost small" data-action="back">${ico('back')} Configurações</button><div class="card info-page">${bodies[page]||bodies.help}</div>`;
}

/* ---------- áudio ---------- */
let ttsSeqP=0,currentAudioP=null,pendingSpeechP=null;
function voiceOptionsP(){
  let list=[];
  try{if(window.AndroidLexico?.getVoices)list=JSON.parse(AndroidLexico.getVoices()||'[]');}catch{}
  if(!list.length&&'speechSynthesis' in window)list=speechSynthesis.getVoices().map(v=>({name:v.name,lang:v.lang,quality:0,network:false}));
  return {en:list.filter(v=>String(v.lang).startsWith('en')),ja:list.filter(v=>String(v.lang).startsWith('ja'))};
}
function bestVoiceP(lang){
  const wanted=lang==='ja'?S.settings.voiceJa:S.settings.voiceEn;
  const list=voiceOptionsP()[lang]||[];
  if(wanted){const exact=list.find(v=>v.name===wanted);if(exact)return exact;}
  return list.map(v=>{let score=(v.quality||0)*10+(String(v.lang).toLowerCase()===(lang==='ja'?'ja-jp':'en-us')?40:0)+(v.network?6:2);
    const n=String(v.name).toLowerCase();if(n.includes('google'))score+=50;
    if(/natural|neural|premium/.test(n))score+=45;return {v,score};}).sort((a,b)=>b.score-a.score)[0]?.v||null;
}
window.__lexicoTtsDone=id=>{if(pendingSpeechP&&pendingSpeechP.id===Number(id)){const p=pendingSpeechP;pendingSpeechP=null;p.resolve();}};
function stopSpeech(){
  if(currentAudioP){currentAudioP.pause();currentAudioP=null;}
  try{window.AndroidLexico?.stopSpeak?.();}catch{}
  try{window.AndroidTTS?.stop?.();}catch{}
  if('speechSynthesis' in window)speechSynthesis.cancel();
  if(pendingSpeechP){pendingSpeechP.resolve();pendingSpeechP=null;}
  if(reader)reader.playing=false;
}
async function elevenSpeakP(text){
  const cfg=elevenConfigP();if(!cfg.apiKey||!cfg.voiceId)throw new Error('ElevenLabs sem chave ou voice ID.');
  const res=await fetch('https://api.elevenlabs.io/v1/text-to-speech/'+encodeURIComponent(cfg.voiceId),{
    method:'POST',headers:{'Content-Type':'application/json','xi-api-key':cfg.apiKey},
    body:JSON.stringify({text,model_id:cfg.model||'eleven_multilingual_v2'})});
  if(!res.ok)throw new Error(res.status===401?'ElevenLabs recusou a chave (401).':res.status===429?'ElevenLabs sem crédito/quota.':res.status===422?'ElevenLabs não aceitou voice ID/modelo (422).':'ElevenLabs respondeu '+res.status+'.');
  const url=URL.createObjectURL(await res.blob());currentAudioP=new Audio(url);currentAudioP.playbackRate=S.settings.rate;
  await new Promise((resolve,reject)=>{currentAudioP.onended=resolve;currentAudioP.onerror=reject;currentAudioP.play().catch(reject);});
  URL.revokeObjectURL(url);currentAudioP=null;
}
function systemSpeakP(text,lang){
  return new Promise(resolve=>{
    const id=++ttsSeqP;pendingSpeechP={id,resolve};
    if(window.AndroidLexico?.speakRate){try{AndroidLexico.speakRate(id,text,LANGS[lang].speech,S.settings.rate,bestVoiceP(lang)?.name||'');return;}catch{}}
    if(window.AndroidTTS?.speak){try{AndroidTTS.speak(text,LANGS[lang].speech,S.settings.rate);setTimeout(()=>{if(pendingSpeechP?.id===id){pendingSpeechP=null;resolve();}},Math.max(1200,text.length*90/S.settings.rate));return;}catch{}}
    if(!('speechSynthesis' in window)){pendingSpeechP=null;toast('Este aparelho/navegador não tem voz disponível.');resolve();return;}
    speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=LANGS[lang].speech;u.rate=S.settings.rate;
    const v=bestVoiceP(lang);const native=speechSynthesis.getVoices().find(x=>x.name===v?.name);if(native)u.voice=native;
    u.onend=u.onerror=()=>{if(pendingSpeechP?.id===id)pendingSpeechP=null;resolve();};
    speechSynthesis.speak(u);
  });
}
async function speak(text,lang){
  if(!text)return;stopSpeech();
  if(S.settings.audioProvider==='eleven'){
    try{await elevenSpeakP(text);return;}
    catch(e){toast((e.message||'ElevenLabs falhou.')+' Usando voz do aparelho.');}
  }
  await systemSpeakP(text,lang);
}
async function playFrom(idx){
  const t=S.texts.find(x=>x.id===reader?.textId);if(!t)return;
  if(idx>=reader.sentences.length){stopSpeech();reader.idx=-1;reader.playing=false;render();return;}
  reader.idx=idx;reader.playing=true;render();
  await speak(reader.sentences[idx],t.lang);
  if(reader&&reader.playing)playFrom(S.settings.repeatSentence?idx:idx+1);
}

/* ---------- conversão backup atual <-> conceito ---------- */
function conceptToCurrentDataP(){
  const data={schemaVersion:2,seedMigration:'empty-base-v9.3.0',languages:{}};
  for(const lang of ['en','ja']){
    data.languages[lang]={label:lang==='en'?'Inglês':'Japonês',speechLang:LANGS[lang].speech,
      categories:CATS[lang].map(c=>({id:CAT_ID_MAP[c.id],title:c.title,type:c.kind==='texts'?'texts':'words',
        ...(c.kind==='texts'?{}:{items:S.items.filter(i=>i.lang===lang&&i.cat===c.id).map(i=>({
          id:i.id,term:i.term,reading:i.reading,type:i.type,pronunciation:i.pron,meaning:i.meaning,
          definition:i.definition,sentence:i.example,sentenceTranslation:i.examplePt,headword:i.base,base:i.base,
          collocations:i.collocations?.length?i.collocations:String(i.related||'').split('\n').filter(Boolean),
          chunks:i.chunks||[],tags:i.tags,favorite:i.favorite,learned:i.learned,anki:i.anki,fromText:i.fromText,note:i.note,
          createdAt:new Date(i.created).toISOString(),updatedAt:new Date(i.updated).toISOString()}))})})),
      texts:S.texts.filter(t=>t.lang===lang).map(t=>({id:t.id,title:t.title,text:t.body,newWords:t.newWords,
        learnedWords:t.learnedWords,highlights:t.highlights,studied:t.studied,anki:t.anki,
        createdAt:new Date(t.created).toISOString(),updatedAt:new Date(t.updated).toISOString()}))};
  }
  if(window.LexicoCore?.ensureIds)LexicoCore.ensureIds(data);
  return data;
}
function currentDataToConceptP(data){
  const items=[],texts=[];
  for(const lang of ['en','ja']){const L=data.languages?.[lang]||{categories:[],texts:[]};
    for(const c of L.categories||[])for(const raw of c.items||[])items.push(normalizeItemP({...raw,lang,cat:CAT_ID_REVERSE[c.id]||c.id}));
    for(const raw of L.texts||[])texts.push(normalizeTextP({...raw,lang,body:raw.text||raw.body}));}
  return {items,texts};
}
async function sha256P(text){
  try{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('');}
  catch{return 'fnv-'+(window.LexicoCore?.hash(text)||text.length);}
}
async function buildBackupP(){
  const payload={format:'my-lexico-backup',schemaVersion:2,appVersion:APP_VERSION_CONCEITO,
    exportedAt:nowIsoP(),device:window.AndroidLexico?'Android conceito':'Navegador conceito',
    revision:Number(S.meta.drive.lastRevision||0)+1,data:conceptToCurrentDataP(),
    settings:{theme:S.settings.theme,font:S.settings.font>=1.12?'large':S.settings.font<=.84?'xsmall':S.settings.font<1?'small':'normal',
      reduceMotion:S.settings.motion==='reduced',audioRate:S.settings.rate,voiceEn:S.settings.voiceEn,voiceJa:S.settings.voiceJa,
      audioProvider:S.settings.audioProvider,reviewLimit:S.settings.reviewLimit,reminders:S.settings.reminders,
      backupReminder:S.settings.backupReminder,driveAuto:S.settings.driveAuto,onboardingSeen:true},
    meta:{review:{},studyDays:{},progressHistory:{},recentSearches:S.meta.recentSearches,tombstones:S.meta.tombstones,
      backupHistory:S.meta.backupHistory,activity:S.history.map(h=>({id:h.id,at:new Date(h.ts).toISOString(),
        day:todayKey(new Date(h.ts)),type:{add:'added',edit:'edited',learned:'learned',review:'reviewed',studied:'text-studied',remove:'removed'}[h.type]||'edited',
        lang:h.lang,categoryId:CAT_ID_MAP[h.cat]||h.cat,itemId:h.targetId,label:h.label,detail:h.detail,study:h.study})),
      lastOpened:S.lastOpen,conceito:{settings:S.settings,meta:{...S.meta,snapshots:[]},history:S.history,lastOpen:S.lastOpen}}};
  payload.checksum=await sha256P(JSON.stringify({...payload,checksum:undefined}));
  return payload;
}
async function backupContentP(){return JSON.stringify(await buildBackupP(),null,2)+'\n';}
function stampNameP(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;}
let nativeSeqP=0;const nativeCallbacksP=new Map();
window.__lexicoNativeResult=(id,ok,message)=>{const cb=nativeCallbacksP.get(Number(id));if(cb){nativeCallbacksP.delete(Number(id));cb({ok:!!ok,message:String(message||'')});}};
function nativeCallP(method,args=[],timeout=120000){
  return new Promise(resolve=>{const id=++nativeSeqP;nativeCallbacksP.set(id,resolve);
    setTimeout(()=>{if(nativeCallbacksP.has(id)){nativeCallbacksP.delete(id);resolve({ok:false,message:'Tempo esgotado na ponte Android.'});}},timeout);
    try{window.AndroidLexico[method](id,...args);}catch{nativeCallbacksP.delete(id);resolve({ok:false,message:'Ponte Android falhou.'});}});
}
async function downloadTextP(name,content,mime){
  if(window.AndroidLexico?.saveTextFileV9)return {...await nativeCallP('saveTextFileV9',[name,content,mime]),where:'android'};
  if(window.AndroidBridge?.saveFile){AndroidBridge.saveFile(name,content);return {ok:false,initiated:true,message:'Salvando em Downloads…'};}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}));
  a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  return {ok:false,initiated:true,message:'Download iniciado; confirma na pasta.'};
}
function recordBackupP(kind,confirmed){const at=nowIsoP();if(confirmed)S.meta.lastBackupAt=at;S.meta.lastExportAt=at;
  S.meta.backupHistory=[{at,kind,confirmed},...S.meta.backupHistory].slice(0,20);save();}
async function exportBackup(){
  const name=`my-lexico-conceito-backup-${stampNameP()}.json`;
  const r=await downloadTextP(name,await backupContentP(),'application/json');
  recordBackupP('celular',!!r.ok);toast(r.ok?name+' salvo em Downloads.':r.message);render();
}
async function shareFileP(name,content,mime){
  if(window.AndroidLexico?.shareFileV9){const r=await nativeCallP('shareFileV9',[name,content,mime]);
    if(r.ok){S.meta.lastSharedAt=nowIsoP();save();toast('Compartilhamento aberto; destino não confirmado.');}else toast(r.message);return r;}
  try{const file=new File([content],name,{type:mime});
    if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:name});
      S.meta.lastSharedAt=nowIsoP();save();toast('Compartilhado; destino não confirmado.');return {ok:true};}}
  catch(e){if(e?.name==='AbortError')return {ok:false,message:'Cancelado'};}
  const r=await downloadTextP(name,content,mime);toast(r.ok?'Salvo em Downloads.':r.message);return r;
}
function notesMarkdownP(){
  const out=['# My Lexico Conceito — notas','',`Exportado em ${fmtDateTimeP(nowIsoP())} · By Berg`,''];
  for(const lang of ['en','ja']){out.push(`## ${lang==='en'?'English':'日本語'}`,'');
    for(const c of CATS[lang]){out.push(`### ${c.title}`,'');
      if(c.kind==='texts'){const list=textsOf(lang);if(!list.length)out.push('_Nenhum texto ainda._','');
        for(const t of list)out.push(`#### ${t.title}`,'',t.body,'',`Palavras p/ aprender: ${t.newWords.filter(w=>!t.learnedWords.includes(w)).join(', ')}`,'');
      }else{const list=itemsOf(lang,c.id);if(!list.length)out.push('_Nada aqui ainda._','');
        for(const i of list)out.push(`- **${i.term}**${i.reading?` (${i.reading})`:''}${i.pron?` ${i.pron}`:''}`,
          ...(i.definition?[`  - Definição: ${i.definition}`]:[]),`  - Significado: ${i.meaning}`,
          ...(i.example?[`  - Exemplo: ${i.example}${i.examplePt?' — '+i.examplePt:''}`]:[]),
          `  - Aprendido: ${i.learned?'sim':'não'} · Anki: ${i.anki?'sim':'não'}`);out.push('');}}}
  return out.join('\n');
}
function snapshotP(reason){
  S.meta.snapshots=[{at:nowIsoP(),reason,state:cloneP({...S,meta:{...S.meta,snapshots:[]}})},...S.meta.snapshots].slice(0,5);save();
}
function restoreSnapshotP(){
  const snap=S.meta.snapshots[0];if(!snap){toast('Nenhum snapshot para desfazer.');return false;}
  const rest=S.meta.snapshots.slice(1);S=Object.assign(blankState(),cloneP(snap.state));migrateStateP();S.meta.snapshots=rest;save();render();toast('Desfeito.');return true;
}

async function parseBackupP(text){
  if(String(text).length>25*1024*1024)throw new Error('Arquivo grande demais (máx. 25 MB).');
  let parsed;try{parsed=JSON.parse(String(text).replace(/^\uFEFF/,''));}catch{throw new Error('Arquivo inválido: não é um backup JSON do My Lexico.');}
  if(parsed?.app==='my-lexico-conceito'&&parsed.state){
    const st=parsed.state;if(!Array.isArray(st.items)||!Array.isArray(st.texts))throw new Error('Backup conceito inválido.');
    return {kind:'conceito',state:st,items:st.items.map(normalizeItemP),texts:st.texts.map(normalizeTextP),envelope:null};
  }
  const envelope=parsed?.format==='my-lexico-backup'?parsed:null;
  const data=envelope?envelope.data:parsed;
  if(envelope?.checksum){const expected=await sha256P(JSON.stringify({...envelope,checksum:undefined}));
    if(expected!==envelope.checksum)throw new Error('Checksum não confere; arquivo pode estar corrompido.');}
  if(window.LexicoCore?.validateData){const errors=LexicoCore.validateData(data);if(errors.length)throw new Error(errors.join(' '));}
  else if(!data?.languages)throw new Error('Backup sem languages.');
  const conv=currentDataToConceptP(data);
  return {kind:envelope?'atual-completo':'atual-legado',envelope,...conv};
}
function mergeConceptP(incoming,conflict){
  const itemMap=new Map(S.items.map(i=>[i.id,i])),textMap=new Map(S.texts.map(t=>[t.id,t]));
  for(const i of incoming.items){if(!itemMap.has(i.id))S.items.push(i);
    else if(conflict==='incoming')Object.assign(itemMap.get(i.id),i);}
  for(const t of incoming.texts){if(!textMap.has(t.id))S.texts.push(t);
    else if(conflict==='incoming')Object.assign(textMap.get(t.id),t);}
}
async function importBackupTextP(text){
  try{
    const inc=await parseBackupP(text);
    const localIds=new Set([...S.items.map(i=>i.id),...S.texts.map(t=>t.id)]);
    const incIds=[...inc.items.map(i=>i.id),...inc.texts.map(t=>t.id)];
    const added=incIds.filter(id=>!localIds.has(id)).length,changed=incIds.length-added;
    const choice=await choiceModalP('Prévia da importação',
      `<p><b>${inc.items.length}</b> itens · <b>${inc.texts.length}</b> textos · formato ${esc(inc.kind)}.</p>
       <p>${added} novos · ${changed} já existentes/conflitos · ${localIds.size-changed} só neste aparelho.</p>
       <p>Antes, guardo snapshot para desfazer.</p>
       <label class="checkline"><input type="checkbox" id="import-full" checked> Restaurar configurações/histórico/progresso quando houver</label>`,
      [{value:'merge-local',label:'Mesclar',primary:true},{value:'merge-incoming',label:'Mesclar usando backup nos conflitos'},
       {value:'replace',label:'Substituir tudo'},{value:'cancel',label:'Cancelar'}]);
    if(!choice||choice.value==='cancel')return;
    snapshotP('antes de importar backup');
    if(choice.value==='replace'){S.items=inc.items;S.texts=inc.texts;}
    else mergeConceptP(inc,choice.value==='merge-incoming'?'incoming':'local');
    if(choice.full&&inc.state){S.settings=Object.assign(defaultSettingsP(),inc.state.settings||{});
      if(inc.state.history)S.history=[...inc.state.history,...S.history].filter((h,idx,a)=>a.findIndex(x=>x.id===h.id)===idx).slice(0,5000);}
    if(choice.full&&inc.envelope){
      const c=inc.envelope.meta?.conceito;
      if(c?.settings)S.settings=Object.assign(defaultSettingsP(),c.settings);
      else if(inc.envelope.settings){const s=inc.envelope.settings;S.settings=Object.assign(defaultSettingsP(),S.settings,
        {theme:s.theme||S.settings.theme,font:s.font==='large'?1.12:(s.font==='xsmall'||s.font==='very-small')?.84:s.font==='small'?.92:1,
         motion:s.reduceMotion?'reduced':'auto',rate:Number(s.audioRate)||S.settings.rate,
         voiceEn:s.voiceEn||'',voiceJa:s.voiceJa||'',audioProvider:s.audioProvider||'system',
         reviewLimit:s.reviewLimit||30,reminders:!!s.reminders,backupReminder:s.backupReminder!==false,driveAuto:!!s.driveAuto});}
      const acts=inc.envelope.meta?.activity||[];
      const mapped=acts.map(h=>({id:h.id,ts:Date.parse(h.at||h.day)||Date.now(),
        type:{added:'add',edited:'edit',learned:'learned',reviewed:'review','text-studied':'studied',removed:'remove'}[h.type]||'edit',
        label:h.label||'',detail:h.detail||'',lang:h.lang||'',cat:CAT_ID_REVERSE[h.categoryId]||h.categoryId||'',
        targetId:h.itemId||'',targetKind:'',study:!!h.study}));
      S.history=[...mapped,...S.history].filter((h,idx,a)=>a.findIndex(x=>x.id===h.id)===idx).sort((a,b)=>b.ts-a.ts).slice(0,5000);
      if(inc.envelope.meta?.tombstones)S.meta.tombstones=inc.envelope.meta.tombstones;
      if(inc.envelope.meta?.recentSearches)S.meta.recentSearches=inc.envelope.meta.recentSearches;
    }
    migrateStateP();S.onboarded=true;log('edit','Backup importado','',{study:false,detail:`${inc.items.length} itens, ${inc.texts.length} textos`});
    save();applyPrefs();go({name:'home'},{replace:true});toast('Backup importado.','Desfazer',restoreSnapshotP);
  }catch(e){toast(e.message||'Arquivo inválido.');}
}
function importBackup(file){
  if(file.size>25*1024*1024){toast('Arquivo grande demais (máx. 25 MB).');return;}
  file.text().then(importBackupTextP).catch(()=>toast('Não consegui ler esse arquivo.'));
}
window.__lexicoImportBackup=text=>{if(text)importBackupTextP(text);else toast('Nenhum arquivo escolhido.');};
async function importAnkiP(file){
  if(!window.LexicoAnki){toast('Módulo Anki não carregou.');return;}
  if(file.size>200*1024*1024){toast('Arquivo grande demais (máx. 200 MB).');return;}
  toast('Lendo o .apkg…');
  try{
    const parsed=await LexicoAnki.parseApkg(await file.arrayBuffer());
    const current=conceptToCurrentDataP();const plan=LexicoAnki.planImport(current,parsed);
    const lines=Object.entries(plan.counts).map(([k,n])=>{const [lang,cat]=k.split('|');
      return `<li>${lang==='en'?'English':'日本語'} · ${esc(cat)}: <b>${n}</b></li>`;}).join('');
    const choice=await choiceModalP('Prévia do Anki',
      `<p><b>${parsed.totalNotes}</b> cartões (${esc(parsed.format)}).</p><ul>${lines||'<li>Nenhum item novo</li>'}</ul>
       <p>${plan.duplicates||0} duplicados marcados Está no Anki. Nenhum card é criado.</p>`,
      [{value:'ok',label:`Importar ${plan.toAdd.length}`,primary:true},{value:'cancel',label:'Cancelar'}]);
    if(choice.value!=='ok')return;
    snapshotP('antes de importar Anki');
    const added=LexicoAnki.applyImport(current,plan);
    const conv=currentDataToConceptP(current);S.items=conv.items;S.texts=conv.texts;migrateStateP();
    log('add',`${added} itens importados do Anki`,'',{detail:'Importação .apkg confirmada'});
    save();render();toast(`Anki importado: ${added} itens novos.`,'Desfazer',restoreSnapshotP);
  }catch(e){toast(e.message||'Não consegui ler esse .apkg.');}
}

/* ---------- Drive ---------- */
let driveTokenP=null,driveTokenClientP=null;
function driveErrorP(error){
  const raw=String(error?.message||error||'');
  const code=(raw.match(/\b(redirect_uri_mismatch|invalid_client|invalid_grant|access_denied|origin_mismatch|popup_closed|unauthorized_client)\b/i)?.[1]
    ||raw.match(/\b(400|401|403|404|429|5\d\d)\b/)?.[1]||'sem-código');
  const hints={redirect_uri_mismatch:'Retorno OAuth não cadastrado para este conceito/origem.',
    invalid_client:'Cliente OAuth não reconhecido; conceito precisa cliente próprio.',
    origin_mismatch:'Origem web não autorizada no Google Cloud.',
    access_denied:'Permissão negada no Google.',popup_closed:'Janela de login fechada.'};
  return `${hints[code]||'Falha no Google Drive.'} Código: ${code}.`;
}
async function driveManualSaveP(){
  const name=`my-lexico-conceito-backup-${stampNameP()}.json`,content=await backupContentP();
  if(window.AndroidLexico?.saveDocumentV9){toast('Escolhe Google Drive/pasta no seletor.');
    const r=await nativeCallP('saveDocumentV9',[name,content,'application/json']);
    if(r.ok)recordBackupP('drive-manual',true);toast(r.ok?'Backup salvo no destino escolhido.':r.message);render();return;}
  await shareFileP(name,content,'application/json');toast('No navegador, envia o arquivo ao Drive manualmente.');
}
function driveManualRestoreP(){
  if(window.AndroidLexico?.openBackupFile){AndroidLexico.openBackupFile();toast('Escolhe o backup; pode ser do Drive.');return;}
  document.getElementById('import-file')?.click();
}
async function driveConnectP(){
  const cfg=driveConfigP();
  if(window.AndroidLexico){
    if(!cfg.androidClientId){const msg='Login direto bloqueado: cadastrar novo cliente OAuth Android para package com.berg.mylexico.conceito com SHA-1 da chave do conceito. Manual funciona.';
      S.meta.drive.lastError=msg;save();toast(msg);render();return;}
    const r=await nativeCallP('driveConnectV9',[cfg.androidClientId],600000);
    S.meta.drive.connected=r.ok;S.meta.drive.lastError=r.ok?null:r.message;save();toast(r.ok?'Drive conectado.':driveErrorP(r.message));render();return;
  }
  if(!cfg.webClientId){toast('Cliente web OAuth não configurado.');return;}
  try{
    if(!window.google?.accounts?.oauth2)await new Promise((resolve,reject)=>{const s=document.createElement('script');
      s.src='https://accounts.google.com/gsi/client';s.onload=resolve;s.onerror=reject;document.head.appendChild(s);});
    driveTokenClientP=google.accounts.oauth2.initTokenClient({client_id:cfg.webClientId,
      scope:cfg.scope||'https://www.googleapis.com/auth/drive.file',
      callback:resp=>{if(resp.error){S.meta.drive.lastError=driveErrorP(resp.error);save();toast(S.meta.drive.lastError);render();return;}
        driveTokenP=resp.access_token;S.meta.drive.connected=true;S.meta.drive.lastError=null;save();toast('Drive conectado.');render();}});
    driveTokenClientP.requestAccessToken({prompt:'consent'});
  }catch(e){S.meta.drive.lastError=driveErrorP(e);save();toast(S.meta.drive.lastError);render();}
}
async function driveFetchP(path,options={}){
  const res=await fetch('https://www.googleapis.com'+path,{...options,headers:{Authorization:'Bearer '+driveTokenP,...(options.headers||{})}});
  if(!res.ok)throw new Error('HTTP '+res.status+' '+(await res.text()).slice(0,200));return res;
}
async function driveWebFolderFileP(){
  const cfg=driveConfigP(),folderName=cfg.folderName||'My Lexico',fileName=cfg.backupFileName||'my-lexico-backup.json';
  const q=encodeURIComponent(`name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  let list=await (await driveFetchP(`/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`)).json();
  let folder=list.files?.[0]?.id;
  if(!folder){const created=await (await driveFetchP('/drive/v3/files?fields=id,name',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({name:folderName,mimeType:'application/vnd.google-apps.folder'})})).json();folder=created.id;}
  const q2=encodeURIComponent(`name='${fileName}' and '${folder}' in parents and trashed=false`);
  list=await (await driveFetchP(`/drive/v3/files?q=${q2}&fields=files(id,name,modifiedTime)&spaces=drive`)).json();
  return {folder,file:list.files?.[0]||null,fileName};
}
async function driveSaveP(){
  try{const content=await backupContentP();
    if(window.AndroidLexico?.driveSaveV9){const r=await nativeCallP('driveSaveV9',[content]);
      if(!r.ok)throw new Error(r.message);}
    else{if(!driveTokenP)throw new Error('access_denied');
      const {folder,file,fileName}=await driveWebFolderFileP();
      if(file){const remote=await (await driveFetchP(`/drive/v3/files/${file.id}?alt=media`)).text();
        if(remote&&S.meta.drive.lastHash&&await sha256P(remote)!==S.meta.drive.lastHash){
          const c=await choiceModalP('Conflito no Drive','<p>O arquivo remoto mudou desde o último salvamento.</p>',
            [{value:'overwrite',label:'Sobrescrever remoto',primary:true},{value:'cancel',label:'Cancelar'}]);
          if(c.value!=='overwrite')return;}}
      const boundary='conceito'+Date.now();
      const meta={name:fileName,...(file?{}:{parents:[folder]})};
      const body=`--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
      await driveFetchP(file?`/upload/drive/v3/files/${file.id}?uploadType=multipart`:'/upload/drive/v3/files?uploadType=multipart',
        {method:file?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});}
    S.meta.drive.lastUploadAt=nowIsoP();S.meta.drive.lastHash=await sha256P(content);S.meta.drive.lastRevision++;
    recordBackupP('drive-direto',true);toast('Backup salvo no Drive.');render();
  }catch(e){S.meta.drive.lastError=driveErrorP(e);save();toast(S.meta.drive.lastError);render();}
}
async function driveRestoreP(){
  try{let text='';
    if(window.AndroidLexico?.driveRestoreV9){const r=await nativeCallP('driveRestoreV9',[]);if(!r.ok)throw new Error(r.message);text=r.message;}
    else{if(!driveTokenP)throw new Error('access_denied');const {file}=await driveWebFolderFileP();
      if(!file){toast('Nenhum backup na pasta My Lexico.');return;}
      text=await (await driveFetchP(`/drive/v3/files/${file.id}?alt=media`)).text();}
    if(!text){toast('Nenhum backup no Drive.');return;}
    S.meta.drive.lastDownloadAt=nowIsoP();S.meta.drive.lastHash=await sha256P(text);save();
    await importBackupTextP(text);
  }catch(e){S.meta.drive.lastError=driveErrorP(e);save();toast(S.meta.drive.lastError);render();}
}
async function driveDisconnectP(silent=false){
  try{if(window.AndroidLexico?.driveDisconnectV9)await nativeCallP('driveDisconnectV9',[]);
    if(driveTokenP&&window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(driveTokenP,()=>{});}catch{}
  driveTokenP=null;S.meta.drive.connected=false;S.meta.drive.account='';save();
  if(!silent){toast('Drive desconectado. Arquivo remoto não foi apagado.');render();}
}

/* ---------- formulários ---------- */
function itemForm(prefill={}){
  const i=prefill.id?S.items.find(x=>x.id===prefill.id):null;
  const lang=i?.lang||prefill.lang||route.lang||'en';
  const cat=i?.cat||prefill.cat||(lang==='en'?'palavras':'hiragana');
  const existing=!i&&prefill.term?S.items.find(x=>x.lang===lang&&foldP(x.term)===foldP(prefill.term)):null;
  openModal(`<h2>${i?'Editar item':prefill.fromText?'Adicionar ao dicionário':'Novo item'}</h2>
  ${prefill.fromText?`<ol class="steps"><li>Confira o trecho selecionado</li><li>Escolha categoria</li><li>Preencha tradução PT obrigatória</li></ol>
    <div class="notice">Selecionado: <b>${esc(prefill.term||'')}</b>${existing?' · já existe; salvar atualiza sem duplicar':''}</div>`:''}
  <form id="item-form" novalidate><div class="form-grid">
    <div class="field"><label>Idioma</label><select name="lang"><option value="en" ${lang==='en'?'selected':''}>English</option>
      <option value="ja" ${lang==='ja'?'selected':''}>日本語</option></select></div>
    <div class="field"><label>Categoria</label><select name="cat">${CATS[lang].filter(c=>c.kind!=='texts')
      .map(c=>`<option value="${c.id}" ${cat===c.id?'selected':''}>${c.title}</option>`).join('')}</select></div></div>
    <div class="field" id="base-field" style="display:${catOf(lang,cat)?.kind==='expr'?'block':'none'}">
      <label>Palavra base pura</label><input name="base" value="${esc(i?.base||existing?.base||'')}" placeholder="ex.: kitchen">
      <div class="hint">Base sozinha primeiro; expressão completa abaixo.</div></div>
    <div class="field" data-req><label>Palavra / expressão *</label><input name="term" value="${esc(i?.term||prefill.term||'')}">
      <div class="err">Escreve a palavra ou expressão.</div></div>
    <div class="field" data-req><label>Significado em português *</label>
      <input name="meaning" value="${esc(i?.meaning||existing?.meaning||'')}" placeholder="tradução obrigatória">
      <div class="err">Preenche a tradução em português — é obrigatória pra salvar.</div></div>
    <div class="form-grid">
      <div class="field"><label>Leitura</label><input name="reading" value="${esc(i?.reading||'')}"></div>
      <div class="field"><label>Tipo</label><input name="type" value="${esc(i?.type||'')}" placeholder="noun, verb…"></div>
      <div class="field"><label>Pronúncia</label><input name="pron" value="${esc(i?.pron||'')}"></div>
      <div class="field"><label>Definição</label><input name="definition" value="${esc(i?.definition||'')}"></div></div>
    <div class="field"><label>Frase de exemplo</label><textarea name="example" style="min-height:70px">${esc(i?.example||'')}</textarea></div>
    <div class="field"><label>Tradução do exemplo</label><input name="examplePt" value="${esc(i?.examplePt||'')}"></div>
    <div class="form-grid"><div class="field"><label>Collocations (uma por linha)</label><textarea name="collocations" style="min-height:60px">${esc((i?.collocations||[]).join('\n'))}</textarea></div>
    <div class="field"><label>Chunks (um por linha)</label><textarea name="chunks" style="min-height:60px">${esc((i?.chunks||[]).join('\n'))}</textarea></div></div>
    <div class="field"><label>Etiquetas (separadas por vírgula)</label><input name="tags" value="${esc((i?.tags||[]).join(', '))}"></div>
    <div class="field"><label>Nota</label><textarea name="note" style="min-height:60px">${esc(i?.note||'')}</textarea></div>
    <label class="checkline"><input type="checkbox" name="learned" ${i?.learned?'checked':''}> Já aprendi</label>
    <label class="checkline"><input type="checkbox" name="favorite" ${i?.favorite?'checked':''}> ★ Favorito</label>
    <label class="checkline"><input type="checkbox" name="anki" ${i?.anki?'checked':''}> Está no Anki</label>
    <div class="modal-actions"><button type="button" class="btn ghost" data-action="close-modal">Cancelar</button>
    <button class="btn primary">${i?'Salvar':'Adicionar à base'}</button></div></form>`);
  const form=document.getElementById('item-form');
  form.lang.onchange=()=>{const l=form.lang.value;form.cat.innerHTML=CATS[l].filter(c=>c.kind!=='texts')
    .map(c=>`<option value="${c.id}">${c.title}</option>`).join('');document.getElementById('base-field').style.display='none';};
  form.cat.onchange=()=>document.getElementById('base-field').style.display=
    catOf(form.lang.value,form.cat.value)?.kind==='expr'?'block':'none';
  form.onsubmit=e=>{e.preventDefault();let ok=true;
    form.querySelectorAll('[data-req]').forEach(f=>{const inp=f.querySelector('input');const bad=!inp.value.trim();
      f.classList.toggle('invalid',bad);inp.setAttribute('aria-invalid',bad);if(bad){ok=false;inp.focus();}});
    if(!ok)return;const d=Object.fromEntries(new FormData(form));const now=Date.now();
    const target=i||S.items.find(x=>x.lang===d.lang&&x.cat===d.cat&&foldP(x.term)===foldP(d.term));
    const values={lang:d.lang,cat:d.cat,term:d.term.trim(),base:d.base.trim(),meaning:d.meaning.trim(),
      reading:d.reading.trim(),type:d.type.trim(),pron:d.pron.trim(),definition:d.definition.trim(),
      example:d.example.trim(),examplePt:d.examplePt.trim(),
      collocations:d.collocations.split('\n').map(x=>x.trim()).filter(Boolean),
      chunks:d.chunks.split('\n').map(x=>x.trim()).filter(Boolean),
      tags:d.tags.split(',').map(x=>x.trim()).filter(Boolean),note:d.note.trim(),
      learned:!!d.learned,favorite:!!d.favorite,anki:!!d.anki,updated:now};
    values.related=[...values.collocations,...values.chunks].join('\n');
    let item;
    if(target){Object.assign(target,values);item=target;log('edit',item.term,item.lang,{cat:item.cat,targetId:item.id,targetKind:'item'});toast('Item atualizado sem duplicar.');}
    else{item=normalizeItemP({id:uid(),...values,created:now,reviews:0,lastReviewed:null,fromText:prefill.fromTextTitle||''});
      S.items.push(item);log('add',item.term,item.lang,{cat:item.cat,targetId:item.id,targetKind:'item'});toast('Adicionado à sua base. 🎉');}
    if(prefill.fromText){const t=S.texts.find(x=>x.id===prefill.fromText);
      if(t&&!t.newWords.some(w=>foldP(w)===foldP(item.term)))t.newWords.push(item.term);}
    touchChangeP();save();closeModal();render();};
}
function textForm(prefill={}){
  const t=prefill.id?S.texts.find(x=>x.id===prefill.id):null;
  const lang=t?.lang||prefill.lang||route.lang||'en';
  openModal(`<h2>${t?'Editar texto':'Novo texto com áudio'}</h2><form id="text-form" novalidate>
    <div class="form-grid"><div class="field"><label>Idioma</label><select name="lang">
      <option value="en" ${lang==='en'?'selected':''}>English</option><option value="ja" ${lang==='ja'?'selected':''}>日本語</option></select></div>
      <div class="field" data-req><label>Título *</label><input name="title" value="${esc(t?.title||'')}"><div class="err">Dá um título.</div></div></div>
    <div class="field" data-req><label>Texto *</label><textarea name="body" style="min-height:180px"
      placeholder="${lang==='ja'?'Enter separa parágrafos em japonês.':'Linha em branco separa parágrafos.'}">${esc(t?.body||prefill.body||'')}</textarea>
      <div class="err">Cola o texto.</div><div class="hint">Mesmo padrão sempre: título, parágrafos, legenda, p/ aprender/aprendida, player.</div></div>
    <div class="field"><label>Palavras que ainda não sabe (uma por linha)</label>
      <textarea name="newWords" style="min-height:80px">${esc((t?.newWords||[]).join('\n'))}</textarea></div>
    <div class="modal-actions"><button type="button" class="btn ghost" data-action="close-modal">Cancelar</button>
    <button class="btn primary">${t?'Salvar':'Adicionar texto'}</button></div></form>`);
  const form=document.getElementById('text-form');
  form.onsubmit=e=>{e.preventDefault();let ok=true;
    form.querySelectorAll('[data-req]').forEach(f=>{const inp=f.querySelector('input,textarea');const bad=!inp.value.trim();
      f.classList.toggle('invalid',bad);if(bad){ok=false;inp.focus();}});if(!ok)return;
    const d=Object.fromEntries(new FormData(form));const words=[...new Set(d.newWords.split(/[\n,]+/).map(w=>w.trim()).filter(Boolean))];
    const now=Date.now();const body=normalizeStudyP(d.body,d.lang);
    if(t){const oldParas=splitSentences(t.body,t.lang).map(p=>p.join(t.lang==='ja'?'':' '));
      Object.assign(t,{lang:d.lang,title:d.title.trim(),body,newWords:words,updated:now});
      t.learnedWords=t.learnedWords.filter(w=>words.some(x=>foldP(x)===foldP(w)));
      const newParas=splitSentences(body,d.lang).map(p=>p.join(d.lang==='ja'?'':' '));
      t.highlights=t.highlights.map(h=>{if(h.kind!=='paragraph')return h;const idx=oldParas.findIndex(p=>foldP(p)===foldP(h.text));
        return idx>=0&&newParas[idx]?{...h,text:newParas[idx]}:h;}).filter(h=>body.includes(h.text)||h.kind==='word');
      log('edit',t.title,t.lang,{cat:'texto',targetId:t.id,targetKind:'text'});save();closeModal();reader=null;go({name:'reader',id:t.id,lang:t.lang});toast('Texto atualizado.');}
    else{const text=normalizeTextP({id:uid(),lang:d.lang,title:d.title,body,newWords:words,learnedWords:[],studied:false,highlights:[],created:now,updated:now});
      S.texts.push(text);log('add',text.title,text.lang,{cat:'texto',targetId:text.id,targetKind:'text'});save();closeModal();
      go({name:'reader',id:text.id,lang:text.lang});toast('Texto adicionado. 🎧');}};
}
function pasteDetect(prefillText=''){
  openModal(`<h2>Colar e detectar</h2><p style="color:var(--muted)">Candidatas primeiro; nada entra sem você confirmar e traduzir.</p>
  <div class="field"><label>Idioma</label><select id="pd-lang"><option value="en">English</option><option value="ja">日本語</option></select></div>
  <div class="field"><label>Trecho</label><textarea id="pd-text" style="min-height:130px">${esc(prefillText)}</textarea></div>
  <div id="pd-result"></div><div class="modal-actions"><button class="btn ghost" data-action="close-modal">Fechar</button>
  <button class="btn ghost" id="pd-as-text">Guardar como texto</button><button class="btn primary" id="pd-go">Detectar novas</button></div>`);
  document.getElementById('pd-as-text').onclick=()=>{const lang=document.getElementById('pd-lang').value;
    const body=document.getElementById('pd-text').value;closeModal();textForm({lang,body});};
  document.getElementById('pd-go').onclick=()=>{
    const lang=document.getElementById('pd-lang').value,raw=document.getElementById('pd-text').value;
    const known=new Set(S.items.filter(i=>i.lang===lang).map(i=>foldP(i.term)));
    const stop=new Set('the and for with that this from have has are was were will would can could should into about there their they them then than but not you your our out all any each more most other some such only over also back after first well way even new want because these give day man thing woman life child world school state family student group country problem hand part place case week company system program question work government number night point home water room mother area money story fact month lot right study book eye job word business issue side kind head house service friend father power hour game line end member law car city community name team minute idea body information'.split(' '));
    let found=lang==='ja'?[...new Set(raw.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g)||[])]
      :[...new Set(raw.toLowerCase().match(/[a-z][a-z'-]{2,}/g)||[])].filter(w=>!stop.has(w));
    found=found.filter(w=>!known.has(foldP(w))).slice(0,80);
    document.getElementById('pd-result').innerHTML=found.length?`<p><b>${found.length} candidatas fora da base.</b> Toque para confirmar com tradução:</p>
      <div class="chiprow">${found.map(w=>`<button class="chip" data-action="add-item" data-lang="${lang}" data-term="${esc(w)}">+ ${esc(w)}</button>`).join('')}</div>`
      :'<p style="color:var(--muted)">Nada novo ou trecho vazio.</p>';};
}
function removeExample(){
  const ids=new Set([...S.items.filter(i=>i.isExample).map(i=>i.id),...S.texts.filter(t=>t.example).map(t=>t.id)]);
  S.items=S.items.filter(i=>!i.isExample);S.texts=S.texts.filter(t=>!t.example);
  ids.forEach(id=>S.meta.tombstones.push({id,at:nowIsoP(),reason:'example'}));
  if(S.lastOpen&&ids.has(S.lastOpen.id))S.lastOpen=null;if(!S.items.length&&!S.texts.length)S.meta.lastChangeAt=null;
  log('remove','Exemplo de teste removido','',{study:false});save();toast('Exemplo removido. Sua base continua intacta.');
}
async function resetAllP(){
  stopSpeech();await driveDisconnectP(true);
  const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);
    if(k&&(k.startsWith('my-lexico-conceito')||k.startsWith('my-lexico:conceito')))keys.push(k);}
  keys.forEach(k=>localStorage.removeItem(k));
  S=blankState();migrateStateP();S.onboarded=true;review=null;reader=null;selection='';
  save();applyPrefs();go({name:'home'},{replace:true});toast('Tudo zerado neste aparelho. Drive remoto não foi apagado.');
}
let sharedCheckedP=false;
function checkSharedTextP(){
  if(sharedCheckedP||!S.onboarded)return;sharedCheckedP=true;
  try{const text=window.AndroidLexico?.getSharedText?.()||'';
    if(text)setTimeout(()=>pasteDetect(text),300);}catch{}
  const q=new URLSearchParams(location.search);const shared=q.get('text')||q.get('title');
  if(shared)setTimeout(()=>pasteDetect(shared),300);
}
let installPromptP=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPromptP=e;});
window.addEventListener('lexico-conceito:update-available',()=>toast('Atualização do app web pronta.','Atualizar',()=>{
  if(window.__lexicoConceitoBoot?.applyUpdate)window.__lexicoConceitoBoot.applyUpdate();else location.reload();}));
function diagnosticsP(){
  const voices=voiceOptionsP();let storage=0;try{storage=(localStorage.getItem(KEY)||'').length;}catch{}
  openModal(`<h2>Diagnóstico</h2><div class="diag">
    <p><b>Versão:</b> ${APP_VERSION_CONCEITO}</p><p><b>Base:</b> ${S.items.length} itens · ${S.texts.length} textos · ${Math.round(storage/1024)} KB locais</p>
    <p><b>Vozes:</b> English ${voices.en.length} · 日本語 ${voices.ja.length} · melhor EN ${esc(bestVoiceP('en')?.name||'nenhuma')} · JP ${esc(bestVoiceP('ja')?.name||'nenhuma')}</p>
    <p><b>Drive:</b> ${esc(driveStatusTextP())}</p><p><b>ElevenLabs:</b> ${elevenConfigP().apiKey?'chave salva neste aparelho':'sem chave'}</p>
    <p><b>Último erro:</b> ${esc(S.meta.lastError||S.meta.drive.lastError||'nenhum')}</p>
    <p><b>Android:</b> ${window.AndroidLexico?'ponte ativa':'web'} · <b>PWA:</b> ${'serviceWorker' in navigator?'suportado':'não suportado'}</p></div>
    <div class="modal-actions"><button class="btn primary" data-action="close-modal">Fechar</button></div>`);
}

/* ---------- ações (captura: substitui handler antigo) ---------- */
function learnWordP(t,w,learned){
  const before=cloneP({learnedWords:t.learnedWords,items:S.items.filter(i=>i.lang===t.lang&&foldP(i.term)===foldP(w)).map(i=>({id:i.id,learned:i.learned}))});
  if(learned){
    if(!t.newWords.some(x=>foldP(x)===foldP(w)))t.newWords.push(w);
    if(!t.learnedWords.some(x=>foldP(x)===foldP(w)))t.learnedWords.push(w);
    let matches=S.items.filter(i=>i.lang===t.lang&&foldP(i.term)===foldP(w));
    if(!matches.length){const item=normalizeItemP({id:uid(),lang:t.lang,cat:t.lang==='ja'?'hiragana':'palavras',
      term:w,meaning:'',fromText:t.title,created:Date.now(),updated:Date.now()});S.items.push(item);matches=[item];}
    matches.forEach(i=>{i.learned=true;i.updated=Date.now();});
    log('learned',w,t.lang,{cat:'texto',targetId:t.id,targetKind:'text'});
  }else{
    t.learnedWords=t.learnedWords.filter(x=>foldP(x)!==foldP(w));
    S.items.filter(i=>i.lang===t.lang&&foldP(i.term)===foldP(w)).forEach(i=>{i.learned=false;i.updated=Date.now();});
  }
  t.updated=Date.now();touchChangeP();save();render();
  toast(learned?`✓ “${w}” aprendida!`:`“${w}” voltou p/ aprender.`,'Desfazer',()=>{
    t.learnedWords=before.learnedWords;before.items.forEach(x=>{const i=S.items.find(y=>y.id===x.id);if(i)i.learned=x.learned;});
    save();render();});
}
document.addEventListener('click',e=>{
  const back=e.target.closest('.modal-back');
  if(back&&e.target===back){closeModal();e.stopImmediatePropagation();return;}
  const el=e.target.closest('[data-action]');
  if(el?.dataset.action==='modal-back'&&e.target!==el)return;
  if(route.name==='reader'&&reader&&reader.mode!=='ler'&&!el){
    const t=S.texts.find(x=>x.id===reader.textId);let kind=null,text='';
    if(reader.mode==='paragraph'){const p=e.target.closest('[data-para]');if(p){kind='paragraph';text=p.dataset.para;}}
    else if(reader.mode==='phrase'){const s=e.target.closest('[data-sent]');if(s){kind='phrase';text=s.dataset.text;}}
    else{const sel=String(window.getSelection()||'').trim();const unk=e.target.closest('[data-unknown]');
      text=sel||unk?.dataset.unknown||'';if(text)kind='word';}
    if(t&&kind&&text){e.preventDefault();e.stopImmediatePropagation();
      const exists=t.highlights.some(h=>h.kind===kind&&foldP(h.text)===foldP(text));
      t.highlights=exists?t.highlights.filter(h=>!(h.kind===kind&&foldP(h.text)===foldP(text))):[...t.highlights,{kind,text}];
      t.updated=Date.now();touchChangeP();save();render();toast(exists?'Destaque removido.':'Destacado. ✨');return;}
  }
  if(route.name==='reader'&&!el){
    setTimeout(()=>{const sel=String(window.getSelection()||'').trim();
      if(sel&&sel.length<=160){selection=sel;render();}},30);
    return;
  }
  if(!el)return;
  e.stopImmediatePropagation();
  const a=el.dataset.action;const t=reader?S.texts.find(x=>x.id===reader.textId):null;
  switch(a){
    case 'back':backP();break;
    case 'nav':go({name:el.dataset.route,lang:route.lang,focus:el.dataset.route==='search'});break;
    case 'set-lang':route.lang=el.dataset.lang;render();break;
    case 'open-lang':go({name:'library',lang:el.dataset.lang});break;
    case 'open-cat':{const c=catOf(el.dataset.lang,el.dataset.cat);
      go({name:c.kind==='texts'?'texts':'category',lang:el.dataset.lang,cat:el.dataset.cat});break;}
    case 'set-letter':route.letter=el.dataset.letter||null;route.base=null;render();break;
    case 'set-base':route.base=route.base===el.dataset.base?null:el.dataset.base;render();break;
    case 'cat-filter':route.filter=el.dataset.filter;render();break;
    case 'cat-tag':route.tag=route.tag===el.dataset.tag?'':el.dataset.tag;render();break;
    case 'batch-toggle':route.batchMode=!route.batchMode;route.selected=[];render();break;
    case 'batch-learned':case 'batch-favorite':case 'batch-delete':{
      const ids=route.selected||[];if(!ids.length){toast('Selecione itens primeiro.');break;}
      if(a==='batch-delete')confirmModal('Excluir lote?',`${ids.length} itens saem da base.`,'Excluir',()=>{
        ids.forEach(id=>{const i=S.items.find(x=>x.id===id);if(i){log('remove',i.term,i.lang,{study:false,targetId:id});
          S.meta.tombstones.push({id,at:nowIsoP()});}});
        S.items=S.items.filter(i=>!ids.includes(i.id));route.batchMode=false;route.selected=[];save();render();toast('Lote excluído.');});
      else{S.items.filter(i=>ids.includes(i.id)).forEach(i=>{if(a==='batch-learned'){i.learned=true;log('learned',i.term,i.lang,{targetId:i.id});}
        else i.favorite=true;i.updated=Date.now();});save();render();toast('Lote atualizado.');}
      break;}
    case 'open-entry':go({name:'entry',id:el.dataset.id});break;
    case 'open-text':go({name:'reader',id:el.dataset.id});break;
    case 'continue':{const last=S.lastOpen;if(last?.kind==='text')go({name:'reader',id:last.id});
      else if(last?.kind==='item')go({name:'entry',id:last.id});break;}
    case 'add-menu':addMenu();break;
    case 'add-item':closeModal();itemForm({lang:el.dataset.lang,cat:el.dataset.cat,term:el.dataset.term});break;
    case 'edit-item':itemForm({id:el.dataset.id});break;
    case 'add-text':closeModal();textForm({lang:el.dataset.lang});break;
    case 'edit-text':textForm({id:el.dataset.id});break;
    case 'paste-detect':pasteDetect();break;
    case 'close-modal':closeModal();break;
    case 'speak':speak(el.dataset.text,el.dataset.lang);break;
    case 'toggle-favorite':{const i=S.items.find(x=>x.id===el.dataset.id);i.favorite=!i.favorite;i.updated=Date.now();touchChangeP();save();render();break;}
    case 'toggle-learned':{const i=S.items.find(x=>x.id===el.dataset.id);i.learned=!i.learned;i.updated=Date.now();
      if(i.learned)log('learned',i.term,i.lang,{cat:i.cat,targetId:i.id,targetKind:'item'});touchChangeP();save();render();
      toast(i.learned?'✓ Aprendida!':'Voltou p/ aprender.');break;}
    case 'delete-item':{const i=S.items.find(x=>x.id===el.dataset.id);
      confirmModal('Apagar item?',`“${i.term}” sai da base.`,'Apagar',()=>{
        S.items=S.items.filter(x=>x.id!==i.id);S.meta.tombstones.push({id:i.id,at:nowIsoP()});
        log('remove',i.term,i.lang,{study:false,targetId:i.id});save();go({name:'category',lang:i.lang,cat:i.cat});toast('Item apagado.');});break;}
    case 'delete-text':{const tx=S.texts.find(x=>x.id===el.dataset.id);
      confirmModal('Apagar texto?',`“${tx.title}” sai da base.`,'Apagar',()=>{
        S.texts=S.texts.filter(x=>x.id!==tx.id);S.meta.tombstones.push({id:tx.id,at:nowIsoP()});
        log('remove',tx.title,tx.lang,{study:false,targetId:tx.id});save();go({name:'texts',lang:tx.lang});toast('Texto apagado.');});break;}
    case 'toggle-studied':{const tx=S.texts.find(x=>x.id===el.dataset.id);tx.studied=!tx.studied;tx.updated=Date.now();
      tx.lastStudied=tx.studied?Date.now():tx.lastStudied;
      if(tx.studied)log('studied',tx.title,tx.lang,{cat:'texto',targetId:tx.id,targetKind:'text'});
      touchChangeP();save();render();toast(tx.studied?'✓ Texto estudado!':'Não estudado.');break;}
    case 'learn-word':learnWordP(S.texts.find(x=>x.id===el.dataset.id),el.dataset.word,true);break;
    case 'unlearn-word':learnWordP(S.texts.find(x=>x.id===el.dataset.id),el.dataset.word,false);break;
    case 'reader-mode':reader.mode=el.dataset.mode;render();
      if(reader.mode!=='ler')toast('Destacar: toque no trecho; toque de novo remove.');break;
    case 'highlight-remove':{const tx=S.texts.find(x=>x.id===el.dataset.id);
      tx.highlights.splice(Number(el.dataset.index),1);tx.updated=Date.now();save();render();break;}
    case 'player-toggle':if(reader.playing){stopSpeech();render();}else playFrom(reader.idx>=0?reader.idx:0);break;
    case 'player-stop':stopSpeech();reader.idx=-1;render();break;
    case 'player-prev':playFrom(Math.max(0,(reader.idx<0?0:reader.idx)-1));break;
    case 'player-next':playFrom((reader.idx<0?0:reader.idx)+1);break;
    case 'player-repeat':S.settings.repeatSentence=!S.settings.repeatSentence;save();render();break;
    case 'sel-clear':selection='';window.getSelection()?.removeAllRanges();render();break;
    case 'sel-speak':speak(selection,t.lang);break;
    case 'sel-highlight':if(t&&selection){const kind=selection.includes(' ')||selection.length>18?'phrase':'word';
      const exists=t.highlights.some(h=>h.kind===kind&&foldP(h.text)===foldP(selection));
      t.highlights=exists?t.highlights.filter(h=>!(h.kind===kind&&foldP(h.text)===foldP(selection))):[...t.highlights,{kind,text:selection}];
      save();selection='';render();toast(exists?'Destaque removido.':'Destacado. ✨');}break;
    case 'sel-add':{const term=selection;selection='';itemForm({lang:t.lang,term,fromText:t.id,fromTextTitle:t.title});break;}
    case 'review-start':{const lang=document.getElementById('rv-lang').value,cat=document.getElementById('rv-cat').value,
        scope=document.getElementById('rv-scope').value,tag=document.getElementById('rv-tag').value,
        limit=Number(document.getElementById('rv-limit').value)||30;
      let pool=S.items.filter(i=>(!lang||i.lang===lang)&&(!cat||i.cat===cat)&&(!tag||i.tags.includes(tag))&&
        (scope==='all'||(scope==='pending'?!i.learned:scope==='learned'?i.learned:i.favorite)));
      pool=pool.sort(()=>Math.random()-.5).slice(0,limit);
      if(!pool.length){toast('Nada nesse filtro.');break;}
      review={queue:pool.map(i=>i.id),idx:0,revealed:false,learned:0,again:0,startedAt:Date.now()};
      S.meta.reviewSession=cloneP(review);save();render();break;}
    case 'review-reveal':review.revealed=true;S.meta.reviewSession=cloneP(review);save();render();break;
    case 'review-grade':{const i=S.items.find(x=>x.id===review.queue[review.idx]);
      if(i&&el.dataset.grade!=='skip'){i.reviews=(i.reviews||0)+1;i.lastReviewed=Date.now();i.updated=Date.now();
        i.gradeHistory=[...(i.gradeHistory||[]),{grade:el.dataset.grade,at:nowIsoP()}].slice(-50);
        if(el.dataset.grade==='easy'||el.dataset.grade==='good'){if(!i.learned){i.learned=true;review.learned++;}
          log('learned',i.term,i.lang,{cat:i.cat,targetId:i.id,targetKind:'item'});}
        else{i.learned=false;review.again++;}
        log('review',i.term,i.lang,{cat:i.cat,targetId:i.id,targetKind:'item',detail:'Grau: '+el.dataset.grade});}
      review.idx++;review.revealed=false;
      S.meta.reviewSession=review.idx>=review.queue.length?null:cloneP(review);touchChangeP();save();render();break;}
    case 'review-pause':S.meta.reviewSession=cloneP(review);save();review=null;go({name:'home'});toast('Revisão pausada; continua quando você voltar.');break;
    case 'review-end':review=null;S.meta.reviewSession=null;save();render();break;
    case 'review-again':review=null;S.meta.reviewSession=null;save();render();break;
    case 'history-filter':route.filter=el.dataset.filter;render();break;
    case 'history-lang':route.langFilter=route.langFilter===el.dataset.lang?'':el.dataset.lang;render();break;
    case 'history-day':route.day=el.dataset.day||'';if(route.name!=='history')go({name:'history',day:route.day});else render();break;
    case 'history-open':{const h=S.history.find(x=>x.id===el.dataset.id);
      if(h?.targetKind==='text'&&S.texts.some(x=>x.id===h.targetId))go({name:'reader',id:h.targetId,lang:h.lang});
      else if(h?.targetId&&S.items.some(x=>x.id===h.targetId))go({name:'entry',id:h.targetId,lang:h.lang});
      else toast('Registro sem item atual para abrir.');break;}
    case 'search-lang':route.langFilter=el.dataset.lang;render();break;
    case 'search-status':route.statusFilter=el.dataset.status;render();break;
    case 'search-recent':route.query=el.dataset.query;render();break;
    case 'search-clear-recent':S.meta.recentSearches=[];save();render();break;
    case 'setting':{const g=el.dataset.group;let v=el.dataset.value;
      if(g==='font')v=parseFloat(v);if(g==='reviewLimit')v=Number(v);
      if(g==='motionReduced')S.settings.motion=v==='true'?'reduced':'auto';
      else if(['backupReminder','driveAuto','reminders'].includes(g))S.settings[g]=v==='true';
      else S.settings[g]=v;
      save();applyPrefs();render();break;}
    case 'export':exportBackup();break;
    case 'share-backup':backupContentP().then(c=>shareFileP(`my-lexico-conceito-backup-${stampNameP()}.json`,c,'application/json'));break;
    case 'export-notes':downloadTextP(`my-lexico-conceito-notas-${stampNameP()}.md`,notesMarkdownP(),'text/markdown')
      .then(r=>{S.meta.lastExportAt=nowIsoP();save();toast(r.ok?'Notas salvas em Downloads.':r.message);});break;
    case 'share-notes':shareFileP(`my-lexico-conceito-notas-${stampNameP()}.md`,notesMarkdownP(),'text/markdown');break;
    case 'import':document.getElementById('import-file').click();break;
    case 'import-anki':document.getElementById('anki-file').click();break;
    case 'restore-snapshot':restoreSnapshotP();break;
    case 'drive-manual-save':driveManualSaveP();break;
    case 'drive-manual-restore':driveManualRestoreP();break;
    case 'drive-connect':driveConnectP();break;
    case 'drive-save':driveSaveP();break;
    case 'drive-restore':driveRestoreP();break;
    case 'drive-disconnect':driveDisconnectP();break;
    case 'test-voice':speak(el.dataset.lang==='ja'?'こんにちは。日本語の声です。':'Hello. This is your English voice.',el.dataset.lang);break;
    case 'audio-diagnostic':diagnosticsP();break;
    case 'eleven-save':{const key=document.getElementById('eleven-key').value.trim();
      saveElevenP({...(key?{apiKey:key}:{}),voiceId:document.getElementById('eleven-voice').value.trim(),
        model:document.getElementById('eleven-model').value.trim()||'eleven_multilingual_v2'});
      toast('ElevenLabs salvo só neste aparelho.');render();break;}
    case 'eleven-test':{const old=S.settings.audioProvider;S.settings.audioProvider='eleven';
      speak('Hello from My Lexico.','en').finally(()=>{S.settings.audioProvider=old;});break;}
    case 'eleven-remove':localStorage.removeItem(ELEVEN_KEY_CONCEITO);toast('Chave ElevenLabs removida.');render();break;
    case 'info':go({name:'info',page:el.dataset.page,lang:route.lang},{fromSettings:true});break;
    case 'diagnostics':diagnosticsP();break;
    case 'check-update':if('serviceWorker' in navigator)navigator.serviceWorker.getRegistration()
        .then(r=>r?r.update().then(()=>toast('Verificação feita; se houver atualização, aviso aqui.')):toast('App web ainda não instalado/cacheado.'));
      else toast('Atualização pelo APK/site quando publicar.');break;
    case 'install-pwa':const prompt=installPromptP||window.__lexicoConceitoInstallPrompt;if(prompt)prompt.prompt();
      else toast('No navegador: menu ⋮ → Instalar app / Adicionar à tela inicial.');break;
    case 'load-example':loadExample();migrateStateP();save();render();toast('Exemplo carregado.');break;
    case 'remove-example':confirmModal('Remover exemplo?','Só demonstração sai; o que você criou fica.','Remover',()=>{removeExample();render();});break;
    case 'reset':confirmModal('Zerar tudo neste aparelho?','Base, histórico, configurações, snapshots e chave ElevenLabs serão apagados. Drive remoto não é apagado.','Zerar tudo',resetAllP);break;
    case 'onboard-empty':case 'onboard-example':S.onboarded=true;if(a==='onboard-example'){loadExample();migrateStateP();}
      save();document.querySelector('.onboard')?.remove();render();toast(a==='onboard-example'?'Exemplo carregado.':'Base vazia pronta.');break;
  }
},true);
document.addEventListener('change',e=>{
  if(e.target.id==='import-file'&&e.target.files[0]){e.stopImmediatePropagation();importBackup(e.target.files[0]);}
  if(e.target.id==='anki-file'&&e.target.files[0]){e.stopImmediatePropagation();importAnkiP(e.target.files[0]);}
  if(e.target.dataset.actionChange==='rate'||e.target.id==='audio-rate'){e.stopImmediatePropagation();
    S.settings.rate=parseFloat(e.target.value);save();toast('Velocidade '+e.target.value+'×');}
  if(e.target.id==='voice-en'){S.settings.voiceEn=e.target.value;save();}
  if(e.target.id==='voice-ja'){S.settings.voiceJa=e.target.value;save();}
  if(e.target.id==='search-cat'){route.catFilter=e.target.value;render();}
  if(e.target.matches('[data-batch-id]')){const id=e.target.dataset.batchId;route.selected=route.selected||[];
    route.selected=e.target.checked?[...new Set([...route.selected,id])]:route.selected.filter(x=>x!==id);render();}
},true);
document.addEventListener('input',e=>{
  if(e.target.id==='settings-search'){route.settingsQuery=e.target.value;const q=foldP(e.target.value);
    document.querySelectorAll('.setting-row').forEach(row=>row.style.display=!q||row.dataset.search.includes(q)?'':'none');
    document.querySelectorAll('.settings-section').forEach(sec=>{
      const any=[...sec.querySelectorAll('.setting-row')].some(r=>r.style.display!=='none');
      sec.style.display=!q||any||foldP(sec.textContent).includes(q)?'':'none';});}
  if(e.target.id==='global-search'&&e.target.value.trim().length>2){
    const q=e.target.value.trim();clearTimeout(window.__searchRecentTimer);
    window.__searchRecentTimer=setTimeout(()=>{S.meta.recentSearches=[q,...S.meta.recentSearches.filter(x=>foldP(x)!==foldP(q))].slice(0,8);save();},900);}
},true);
document.addEventListener('keydown',e=>{
  const modal=document.querySelector('.modal');
  if(e.key==='Escape'){if(modal)closeModal();else if(selection){selection='';render();}return;}
  if(modal&&e.key==='Tab'){const f=[...modal.querySelectorAll('button,input,select,textarea,[tabindex]')].filter(x=>!x.disabled&&x.offsetParent);
    if(!f.length)return;const first=f[0],last=f[f.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  if(route.name==='reader'&&reader&&reader.mode!=='ler'&&(e.key==='Enter'||e.key===' ')){
    const target=e.target.closest?.('[data-sent],[data-para]');
    if(target){e.preventDefault();target.click();}}
},true);
/* init paridade */
const initialRouteP=parseHashP();if(initialRouteP)route=initialRouteP;
if(location.hash.startsWith('#/add'))setTimeout(addMenu,300);
save();applyPrefs();render();
window.__conceito={get state(){return S;},save,loadExample,removeExample,go,back:backP,
  buildBackup:buildBackupP,parseBackup:parseBackupP,conceptToCurrentData:conceptToCurrentDataP,version:APP_VERSION_CONCEITO};
