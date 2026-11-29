import fs from 'fs'; import {spawn} from 'child_process'; import path from 'path';
const dir=path.dirname(new URL(import.meta.url).pathname), F=dir+'/frames';
fs.rmSync(F,{recursive:true,force:true}); fs.rmSync(dir+'/profile',{recursive:true,force:true}); fs.mkdirSync(F);
const W=1120,H=630,DSF=1920/1120,PORT=9377;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+dir+'/profile','--hide-scrollbars','--force-device-scale-factor=2','--no-first-run','--window-size='+W+','+H,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let tgt; for(let i=0;i<40&&!tgt;i++){await sleep(250);try{tgt=(await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t=>t.type==='page');}catch{}}
const ws=new WebSocket(tgt.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map(); ws.onmessage=m=>{const d=JSON.parse(m.data); if(d.id&&pend.has(d.id)){pend.get(d.id)(d.result||d);pend.delete(d.id);}};
const cdp=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}));});
const ev=async e=>(await cdp('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true})).result?.value;
const view=async w=>{await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:Math.round(w*9/16),deviceScaleFactor:2,mobile:false});await new Promise(r=>setTimeout(r,250));};
await view(W);
await cdp('Emulation.setFocusEmulationEnabled',{enabled:true});
await cdp('Page.enable');
// --- スクリーンキャスト ---
const frames=[]; let capturing=false;
ws.addEventListener('message',m=>{const d=JSON.parse(m.data); if(d.method!=='Page.screencastFrame')return; ws.send(JSON.stringify({id:++id,method:'Page.screencastFrameAck',params:{sessionId:d.params.sessionId}})); if(!capturing)return; const t=d.params.metadata.timestamp*1000; const f=`${F}/${String(frames.length).padStart(5,'0')}.jpg`; fs.writeFileSync(f,Buffer.from(d.params.data,'base64')); const prev=frames[frames.length-1]; if(prev&&prev.dur===null) prev.dur=Math.max((t-prev.t)/1000,0.001); frames.push({f,t,dur:null}); });
const rec=async()=>{capturing=true;await cdp('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:1920,maxHeight:1080,everyNthFrame:1});};
const cut=async()=>{capturing=false;await cdp('Page.stopScreencast');const l=frames[frames.length-1]; if(l&&l.dur===null) l.dur=Math.max((Date.now()-l.t)/1000,1/30);};
const nav=async u=>{await cdp('Page.navigate',{url:u});await sleep(600);};
const key=async(k,extra={})=>{const base=k.length===1?{key:k,text:k}:{key:k,code:k,windowsVirtualKeyCode:{Enter:13,Escape:27}[k]||0};await cdp('Input.dispatchKeyEvent',{type:'keyDown',...base,...extra});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:k,...extra});};
const click=(sel,txt)=>ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(b=>b.textContent.trim().toUpperCase().includes(${JSON.stringify(txt)}));if(!b)return 'NOTFOUND '+${JSON.stringify(txt)};b.click();return 'ok'})()`);
const caption=t=>ev(`(()=>{let c=document.getElementById('promo-cap');if(!c){c=document.createElement('div');c.id='promo-cap';c.style.cssText='position:fixed;left:0;right:0;bottom:26px;text-align:center;z-index:9999;pointer-events:none;font:600 22px "Hiragino Sans",sans-serif;color:#fff;transition:opacity .3s';document.body.appendChild(c);}c.style.opacity=${t?1:0};if(${JSON.stringify(t)})c.innerHTML='<span style="background:#000c;border:1px solid #58a6ff88;border-radius:8px;padding:8px 20px">'+${JSON.stringify(t)}+'</span>';})()`);
const cur=()=>ev(`(()=>{const g=document.getElementById('game-screen');if(!g||g.hidden)return null;const c=g.querySelector('.current');if(!c)return null;return {ch:c.textContent,n:g.querySelectorAll('.cleared').length}})()`);
async function waitStart(){for(let i=0;i<200;i++){if(await cur())return;await sleep(50);}throw new Error('game did not start');}
// ms だけ打つ。delay は 1 打の間隔、think は問題の頭での間
async function type(ms,delay,think){const end=performance.now()+ms;let words=0;while(performance.now()<end){const c=await cur();if(!c){await sleep(30);continue;}if(c.n===0){words++;await sleep(think);}const ch=(c.ch===''||c.ch===' ')?' ':c.ch;await key(ch);await sleep(delay*(0.6+Math.random()*0.8));}return words;}
const abort=async()=>{await key('c',{modifiers:2,key:'c',text:''});await sleep(400);};
const log=[];
// 1. タイトル
await nav('file://'+dir+'/card.html'); await rec(); await sleep(4200); await cut();
// 2. メニュー → CSS / BASICS / EDITOR
await view(1300); await nav('http://127.0.0.1:8765/'); await sleep(800);
log.push(await ev(`document.getElementById('version-label').textContent+' h='+document.getElementById('game-container').getBoundingClientRect().height`));
// 宣伝用: CSS は、改行のある問題だけを出す（この録画のページの中だけ）
log.push(await ev(`(()=>{const l=Codtec.get('css');let n=0;for(const k in l.sets){l.sets[k]=l.sets[k].filter(i=>i.breaks&&i.breaks.length);n+=l.sets[k].length;}return 'css multi-line '+n})()`));
await rec(); await sleep(700); await caption('入力のしかたで EDITOR を選ぶと…');
log.push(await click('#lang-selector button','CSS')); await sleep(500);
log.push(await click('#course-selector button','ALL')); await sleep(500);
log.push(await click('#input-selector button','EDITOR')); await sleep(1100);
log.push(await ev(`[...document.querySelectorAll('#input-selector button')].map(b=>b.textContent+':'+b.className).join('|')`));
await cut(); await caption(''); await view(960); await click('#start-btn','MISSION'); await waitStart();
await caption('問題画面が VS Code 風のエディタに'); await rec(); await sleep(500);
await type(4500,75,450); await caption('括弧は自動で閉じ、改行と字下げも自動で入る'); await type(5500,75,450); await cut(); await abort();
// 3. ALL LANGS
await caption(''); log.push(await click('#lang-selector button','ALL LANGS')); log.push(await click('#course-selector button','ALL')); await sleep(200);
await click('#start-btn','MISSION'); await waitStart();
await caption('タブ名は「コース.拡張子」、解説は 1 行目のコメントに'); await rec(); await sleep(400);
await type(6000,60,450); await caption('24 言語・2900 問以上'); await type(5000,60,450); await cut(); await abort();
await caption('');
// 6. エンドカード
await view(W); await nav('file://'+dir+'/card.html#end'); await rec(); await sleep(5200); await cut();
fs.writeFileSync(dir+'/list.txt',frames.map(x=>`file '${x.f}'\nduration ${Math.max(x.dur,0.005).toFixed(4)}`).join('\n')+`\nfile '${frames.at(-1).f}'\n`);
const total=frames.reduce((s,x)=>s+x.dur,0); console.log(log.map(x=>String(x).replace(/\n/g,' / ')).join('\n')); console.log('frames',frames.length,'seconds',total.toFixed(1),'fps',(frames.length/total).toFixed(1));
ws.close(); chrome.kill(); process.exit(0);
