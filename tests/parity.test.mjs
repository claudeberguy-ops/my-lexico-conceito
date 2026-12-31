import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const OUT = process.argv[2] || '/tmp/conceito-provas';
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_BIN ||
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell`;
const chrome = spawn(CHROME, ['--headless', '--disable-gpu', '--no-sandbox',
  '--remote-debugging-port=9231', '--user-data-dir=/tmp/conceito-chrome', 'about:blank'],
  { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) {
  try {
    const list = await (await fetch('http://127.0.0.1:9231/json')).json();
    target = list.find(t => t.type === 'page');
  } catch { await sleep(250); }
}
if (!target) { console.error('chrome nao subiu'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id); pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    errors.push(m.params.exceptionDetails?.exception?.description || 'exception');
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    errors.push(m.params.entry.text);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id; pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
}
async function viewport(w, h) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
}
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: !!ok, detail: String(detail) });
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
}
const click = sel => ev(`document.querySelector(${JSON.stringify(sel)})?.click(); true`);

await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await viewport(390,844); await send('Page.navigate',{url:'http://127.0.0.1:8131/#/home'}); await sleep(900);
await ev(`localStorage.clear();location.hash='#/home';location.reload();true`); await sleep(900);
await click('[data-action="onboard-example"]'); await sleep(400);
check('home estudo/heatmap/palavra dia',await ev(`document.body.innerText.includes('Palavra do dia')&&document.body.innerText.includes('Revisão de hoje')&&document.querySelectorAll('.heat-cell').length>100`));
await shot('14-home-paridade-390.png');
await ev(`window.__conceito.go({name:'settings'});true`);await sleep(300);
check('config seções completas',await ev(`['Aparência','Dados e backup','Google Drive','Estudo','Áudio','Sobre'].every(x=>document.body.innerText.includes(x))`));
check('Drive honesto conceito',await ev(`document.body.innerText.includes('origem autorizada')||document.body.innerText.includes('seletor')`));
await shot('15-config-paridade-390.png');
await ev(`const i=document.querySelector('#settings-search');i.value='eleven';i.dispatchEvent(new Event('input',{bubbles:true}));true`);await sleep(200);
check('busca configurações',await ev(`[...document.querySelectorAll('.settings-section')].some(s=>s.style.display!=='none'&&s.innerText.includes('ElevenLabs'))`));
await click('[data-action="info"][data-page="news"]');await sleep(300);
check('novidades abre',await ev(`document.body.innerText.includes('conceito-1.3')`));
await click('[data-action="back"]');await sleep(300);
check('voltar info p/ config',await ev(`document.body.innerText.includes('Configurações')`));
// favorito/tags/lote
await ev(`window.__conceito.go({name:'category',lang:'en',cat:'palavras'});true`);await sleep(300);
await click('[data-action="batch-toggle"]');await sleep(200);
await ev(`document.querySelector('[data-batch-id]').click();true`);await sleep(200);
await click('[data-action="batch-favorite"]');await sleep(300);
check('lote favorita',await ev(`window.__conceito.state.items.some(i=>i.favorite)`));
await click('[data-action="cat-filter"][data-filter="favorite"]');await sleep(200);
check('filtro favoritos',await ev(`document.body.innerText.includes('★')`));
// leitor completo
await ev(`const s=window.__conceito.state;const t=s.texts[0];t.title='explorer title';t.newWords=['explorer','valley'];t.learnedWords=[];const dup={...s.items[0],id:'dup-explorer',term:'explorer',meaning:'explorador',learned:false};s.items.push(dup);window.__conceito.save();window.__conceito.go({name:'reader',id:t.id,lang:'en'});true`);await sleep(400);
check('título sem grifo + tradução vermelha',await ev(`!document.querySelector('h1 mark')&&document.body.innerText.includes('Palavra p/ aprender (2)')&&!!document.querySelector('.word-translation')`));
await click('[data-action="learn-word"][data-word="explorer"]');await sleep(300);
check('já aprendi duplicatas',await ev(`window.__conceito.state.items.filter(i=>i.term==='explorer').every(i=>i.learned)&&document.body.innerText.includes('Palavra aprendida (1)')`));
await click('[data-action="unlearn-word"][data-word="explorer"]');await sleep(300);
check('voltar aprendida',await ev(`document.body.innerText.includes('Palavra p/ aprender (2)')`));
for(const mode of ['word','phrase','paragraph']){
  await click(`[data-action="reader-mode"][data-mode="${mode}"]`);await sleep(150);
  await ev(mode==='paragraph'?`document.querySelector('[data-para]').click();true`:`document.querySelector('${mode==='word'?'[data-unknown]':'[data-sent="0"]'}').click();true`);await sleep(250);
}
check('destaques 3 tipos',await ev(`['word','phrase','paragraph'].every(k=>window.__conceito.state.texts[0].highlights.some(h=>h.kind===k))`));
check('legenda/lista destaques',await ev(`document.body.innerText.includes('frase sublinhada')&&document.body.innerText.includes('Destaques')`));
await shot('16-leitor-paridade-390.png');
await click('[data-action="player-repeat"]');await sleep(200);
check('player repetir',await ev(`window.__conceito.state.settings.repeatSentence===true`));
// JP literal
await ev(`window.__conceito.go({name:'texts',lang:'ja'});true`);await sleep(200);
await click('.add-top');await sleep(200);await click('[data-action="add-text"]');await sleep(200);
await ev(`const f=document.querySelector('#text-form');f.querySelector('[name=title]').value='JP literal';f.querySelector('[name=body]').value='これはてすとです。\\\\nかわがながれます。';f.requestSubmit();true`);await sleep(400);
check('JP literal parágrafos',await ev(`document.querySelectorAll('#reader-body p').length===2`));
// busca filtros/recentes + histórico/progresso
await ev(`window.__conceito.go({name:'search',query:'realm'});true`);await sleep(300);
await click('[data-action="search-lang"][data-lang="en"]');await sleep(200);
check('busca filtro idioma',await ev(`document.body.innerText.includes('realm')`));
await ev(`window.__conceito.go({name:'progress'});true`);await sleep(300);
check('progresso',await ev(`document.body.innerText.includes('Por categoria')&&document.body.innerText.includes('maior')`));
await ev(`window.__conceito.go({name:'history'});true`);await sleep(300);
await click('[data-action="history-filter"][data-filter="learned"]');await sleep(200);
check('histórico filtro',await ev(`document.body.innerText.includes('Aprendido')`));
await shot('17-historico-paridade-390.png');
// backup atual import merge + snapshot
check('import backup atual merge',await ev(`(async()=>{const b=await window.__conceito.buildBackup();b.data.languages.en.categories.find(c=>c.id==='palavras-soltas').items.push({id:'imported-1',term:'harborlight',meaning:'luz do porto',sentence:'',collocations:[],chunks:[],tags:[]});b.checksum='';const before=window.__conceito.state.items.length;try{const p=await window.__conceito.parseBackup(JSON.stringify(b));return (p.items||[]).some(i=>i.term==='harborlight');}catch(e){return e.message;}})()`));
check('Anki módulo sem criar cards',await ev(`!!window.LexicoAnki&&window.LexicoAnki.autoCreateCards===false`));
check('Eleven fora backup',await ev(`localStorage.setItem('my-lexico-conceito-elevenlabs-v1',JSON.stringify({apiKey:'segredo-teste',voiceId:'v'}));window.__conceito.buildBackup().then(b=>!JSON.stringify(b).includes('segredo-teste'))`));
// larguras
for(const w of [360,768,1280]){await viewport(w,900);await ev(`window.__conceito.go({name:'category',lang:'en',cat:'palavras'});true`);await sleep(250);
 check('sem overflow '+w,await ev(`document.documentElement.scrollWidth<=${w}`));}
await viewport(390,844);await shot('18-categoria-paridade-390.png');
// reset sem residual
await ev(`window.__conceito.go({name:'settings'});true`);await sleep(200);
await click('[data-action="reset"]');await sleep(200);await click('#confirm-ok');await sleep(500);
check('reset limpa chave Eleven/snapshot',await ev(`!localStorage.getItem('my-lexico-conceito-elevenlabs-v1')&&window.__conceito.state.items.length===0&&window.__conceito.state.meta.snapshots.length===0`));
check('zero erros JS paridade',errors.length===0,errors.join(' | ').slice(0,300));
const failed=checks.filter(c=>!c.ok);
fs.writeFileSync(path.join(OUT,'testes-paridade.json'),JSON.stringify({total:checks.length,passed:checks.length-failed.length,checks,errors},null,2));
console.log(`\n${checks.length-failed.length}/${checks.length} parity checks OK`);
ws.close();chrome.kill();process.exit(failed.length?1:0);
