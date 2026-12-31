import fs from 'node:fs'; import path from 'node:path'; import {spawn} from 'node:child_process';
const OUT=process.argv[2]||'/tmp/conceito-v13';fs.mkdirSync(OUT,{recursive:true});
const CHROME=process.env.CHROME_BIN||`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell`;
const chrome=spawn(CHROME,['--headless','--disable-gpu','--no-sandbox','--remote-debugging-port=9233','--user-data-dir=/tmp/conceito-v13-chrome','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let target;
for(let i=0;i<40&&!target;i++){try{target=(await(await fetch('http://127.0.0.1:9233/json')).json()).find(t=>t.type==='page')}catch{await sleep(250)}}
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej});
let id=0;const pending=new Map(),errors=[];ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pending.has(d.id)){const p=pending.get(d.id);pending.delete(d.id);d.error?p.reject(new Error(JSON.stringify(d.error))):p.resolve(d.result)}else if(d.method==='Runtime.exceptionThrown')errors.push(d.params.exceptionDetails?.exception?.description||'exception');else if(d.method==='Log.entryAdded'&&d.params.entry.level==='error')errors.push(d.params.entry.text)};
const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
const shot=async n=>{const {data}=await send('Page.captureScreenshot',{format:'png',fromSurface:true});fs.writeFileSync(path.join(OUT,n),Buffer.from(data,'base64'))};
const viewport=(w,h)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
const checks=[];const check=(name,ok,detail='')=>{checks.push({name,ok:!!ok,detail:String(detail)});console.log((ok?'OK  ':'FAIL')+' '+name+(detail?' — '+detail:''))};
await send('Page.enable');await send('Runtime.enable');await send('Log.enable');await viewport(390,844);
await send('Page.navigate',{url:'http://127.0.0.1:8131/'});await sleep(900);
await ev(`localStorage.clear();location.reload();true`);await sleep(900);
await ev(`document.querySelector('[data-action="onboard-example"]')?.click();true`);await sleep(700);
check('home Figma sem hero/FAB/backup inicial',await ev(`document.body.innerText.includes('Bom estudo.')&&!!document.querySelector('.continue-card')&&!!document.querySelector('.today-strip')&&!document.querySelector('.hero,.fab,.notice')`));
await shot('v13-01-inicio-390.png');
await ev(`window.__conceito.go({name:'library',lang:'en'});true`);await sleep(400);
check('biblioteca lista compacta sem emoji/barra',await ev(`document.querySelectorAll('.category-row').length===6&&!document.querySelector('.category-list .progress')&&!document.querySelector('.category-list').innerText.includes('🎧')`));
await shot('v13-02-biblioteca-390.png');
await ev(`window.__conceito.go({name:'reader',id:window.__conceito.state.texts[0].id,lang:'en'});true`);await sleep(400);
check('leitor Ler limpo + resumo + player',await ev(`document.body.innerText.includes('Ler')&&document.body.innerText.includes('Destacar')&&!document.querySelector('.legend')&&!!document.querySelector('.vocab-summary')&&!!document.querySelector('.player')`));
await shot('v13-03-texto-audio-390.png');
await ev(`document.querySelector('[data-action="reader-mode"][data-mode="word"]')?.click();true`);await sleep(300);
check('destacar revela tipos/legenda',await ev(`!!document.querySelector('.highlight-mode')&&!!document.querySelector('.legend')`));
for(const w of [360,390,768,1280]){await viewport(w,w<600?844:900);await ev(`window.__conceito.go({name:'home'});true`);await sleep(300);
 check('sem overflow '+w,await ev(`document.documentElement.scrollWidth<=${w}`));}
await viewport(390,844);
for(const [theme,font] of [['dark',.84],['light',1.12],['dark',1.12]]){
 await ev(`window.__conceito.state.settings.theme='${theme}';window.__conceito.state.settings.font=${font};window.__conceito.go({name:'reader',id:window.__conceito.state.texts[0].id,lang:'en'});true`);await sleep(400);
 check(`tema ${theme} fonte ${font}`,await ev(`document.documentElement.dataset.theme==='${theme}'&&document.documentElement.scrollWidth<=390`));
 await shot(`v13-reader-${theme}-${font}.png`);}
await ev(`window.__conceito.removeExample();window.__conceito.state.settings.theme='light';window.__conceito.state.settings.font=1;window.__conceito.go({name:'home'});true`);await sleep(400);
check('temporários removidos',await ev(`window.__conceito.state.items.length===0&&window.__conceito.state.texts.length===0`));
check('zero erros JS layout',errors.length===0,errors.join(' | ').slice(0,300));
fs.writeFileSync(path.join(OUT,'testes-layout-v13.json'),JSON.stringify({total:checks.length,passed:checks.filter(c=>c.ok).length,checks,errors},null,2));
console.log(`\n${checks.filter(c=>c.ok).length}/${checks.length} layout checks OK`);ws.close();chrome.kill();process.exit(checks.some(c=>!c.ok)?1:0);
