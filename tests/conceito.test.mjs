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
await viewport(390, 844);
await send('Page.navigate', { url: 'http://127.0.0.1:8131/' });
await sleep(900);
await ev(`localStorage.clear(); location.reload(); true`);
await sleep(900);
check('onboarding aparece', await ev(`!!document.querySelector('.onboard')`));
await shot('01-onboarding-390.png');
await click('[data-action="onboard-example"]');
await sleep(500);
check('home protótipo redistribuído', await ev(`document.body.innerText.includes('Bom estudo.')&&document.body.innerText.toLowerCase().includes('continuar')&&!document.querySelector('.hero')&&!document.querySelector('.fab')`));
check('base exemplo carregada', await ev(`window.__conceito.state.items.length === 10 && window.__conceito.state.texts.length === 2`));
await shot('02-home-claro-390.png');
// biblioteca + categoria expr fluxo letra->base->expressão
await click('[data-action="nav"][data-route="library"]'); await sleep(300);
await shot('03-biblioteca-390.png');
await click('[data-action="open-cat"][data-cat="collocations"]'); await sleep(300);
check('fluxo base pura visível', await ev(`document.body.innerText.includes('palavra base pura')`));
await click('[data-action="set-base"][data-base="kitchen"]'); await sleep(300);
check('expressão após base', await ev(`document.body.innerText.includes('kitchen table')`));
await shot('04-categoria-collocations-390.png');
await click('.row-item'); await sleep(300);
check('verbete abre', await ev(`document.body.innerText.includes('mesa da cozinha')`));
check('exemplo do verbete não vira true', await ev(`document.body.innerText.includes('We play cards at the kitchen table.')`));
await shot('05-verbete-390.png');
// adicionar item com validação tradução obrigatória
await click('.add-top'); await sleep(300);
await click('[data-action="add-item"]'); await sleep(300);
await ev(`document.querySelector('[name=term]').value='harbor'; document.querySelector('#item-form').requestSubmit(); true`);
await sleep(300);
check('tradução PT obrigatória bloqueia', await ev(`document.body.innerText.includes('obrigatória pra salvar')`));
await ev(`document.querySelector('[name=meaning]').value='porto'; document.querySelector('#item-form').requestSubmit(); true`);
await sleep(400);
check('item adicionado', await ev(`window.__conceito.state.items.some(i=>i.term==='harbor')`));
// texto com áudio: abrir exemplo, aprender palavra, destaque frase, player estado
await ev(`window.__conceito.go({name:'texts',lang:'en'}); true`); await sleep(300);
await click('[data-action="open-text"]'); await sleep(400);
check('leitor Ler sem legenda + desconhecidas', await ev(`document.querySelectorAll('.unknown').length >= 3&&document.body.innerText.includes('Destacar')&&!document.querySelector('.legend')`));
await shot('06-texto-audio-390.png');
await click('[data-action="learn-word"][data-word="explorer"]'); await sleep(400);
check('já aprendi move palavra', await ev(`window.__conceito.state.texts[0].learnedWords.includes('explorer')`));
await click('[data-action="reader-mode"][data-mode="word"]'); await sleep(200); await click('[data-action="reader-mode"][data-mode="phrase"]'); await sleep(300);
await click('[data-sent="0"]'); await sleep(400);
check('destaque frase salva', await ev(`window.__conceito.state.texts[0].highlights.some(h=>h.kind==='phrase')`));
await click('[data-action="toggle-studied"]'); await sleep(300);
check('marcar estudado', await ev(`window.__conceito.state.texts[0].studied === true`));
// texto JP parágrafos
await ev(`window.__conceito.go({name:'reader',id:window.__conceito.state.texts[1].id,lang:'ja'}); true`);
await sleep(400);
check('JP dois parágrafos', await ev(`document.querySelectorAll('#reader-body p').length === 2`));
await shot('07-texto-jp-390.png');
// revisão manual
await click('[data-action="nav"][data-route="review"]'); await sleep(300);
await click('[data-action="review-start"]'); await sleep(400);
check('revisão inicia', await ev(`document.body.innerText.includes('Mostrar significado')`));
await click('[data-action="review-reveal"]'); await sleep(300);
await shot('08-revisao-390.png');
await click('[data-action="review-grade"][data-grade="easy"]'); await sleep(400);
check('revisão avança e registra', await ev(`window.__conceito.state.history.some(h=>h.type==='review')`));
await ev(`document.querySelector('[data-action="review-end"]')?.click(); true`); await sleep(200);
// histórico/heatmap
await click('[data-action="nav"][data-route="history"]'); await sleep(400);
check('histórico + heatmap', await ev(`document.querySelectorAll('.heat .heat-cell').length >= 100 && document.body.innerText.includes('Histórico')`));
await shot('09-historico-390.png');
// busca
await click('[data-action="nav"][data-route="search"]'); await sleep(300);
await ev(`const i=document.querySelector('#global-search'); i.value='harbor'; i.dispatchEvent(new Event('input',{bubbles:true})); true`);
await sleep(400);
check('busca encontra item', await ev(`document.body.innerText.includes('porto')`));
// configurações tema escuro + fonte
await click('[data-action="nav"][data-route="settings"]'); await sleep(300);
await click('[data-action="setting"][data-group="theme"][data-value="dark"]'); await sleep(400);
check('tema escuro aplica', await ev(`document.documentElement.dataset.theme === 'dark'`));
await shot('10-configuracoes-escuro-390.png');
await ev(`window.__conceito.go({name:'home'}); true`); await sleep(400);
await shot('11-home-escuro-390.png');
// remover exemplo mantém item do usuário
await ev(`window.__conceito.removeExample(); window.__conceito.go({name:'home'}); true`); await sleep(400);
check('remover exemplo mantém item próprio', await ev(
  `window.__conceito.state.items.some(i=>i.term==='harbor') && !window.__conceito.state.items.some(i=>i.isExample) && window.__conceito.state.texts.length === 0`));
// persistência
await send('Page.reload'); await sleep(900);
check('persiste após recarregar', await ev(`window.__conceito.state.items.some(i=>i.term==='harbor')`));
// desktop
await viewport(1280, 860);
await ev(`window.__conceito.loadExample(); window.__conceito.go({name:'home'}); true`); await sleep(600);
await shot('12-home-desktop-1280.png');
await ev(`window.__conceito.go({name:'library',lang:'ja'}); true`); await sleep(400);
await shot('13-biblioteca-jp-desktop-1280.png');
check('sem overflow horizontal desktop', await ev(`document.documentElement.scrollWidth <= 1280`));
await viewport(390, 844); await sleep(300);
check('sem overflow horizontal mobile', await ev(`document.documentElement.scrollWidth <= 390`));
check('settings paridade', await ev(`window.__conceito.version==='conceito-1.3'`));
check('backup formato atual', await ev(`window.__conceito.buildBackup().then(b=>b.format==='my-lexico-backup'&&!!b.checksum&&!!b.data.languages.en)`));
check('zero erros JS', errors.length === 0, errors.join(' | ').slice(0, 300));

const failed = checks.filter(c => !c.ok);
fs.writeFileSync(path.join(OUT, 'testes-conceito.json'),
  JSON.stringify({ total: checks.length, passed: checks.length - failed.length, checks, errors }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} checks OK`);
ws.close(); chrome.kill();
process.exit(failed.length ? 1 : 0);
