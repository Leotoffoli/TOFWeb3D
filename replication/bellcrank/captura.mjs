// Usage: node captura.mjs <devtools port> <out dir> : runs the bell crank of the page live, three times per schedule, and records captures, runs and exported files
import fs from 'node:fs';import path from 'node:path';
const [port,out]=process.argv.slice(2),W=ms=>new Promise(r=>setTimeout(r,ms));fs.mkdirSync(out,{recursive:true});
const tab=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json(),ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let n=0;const p=new Map(),errors=[];const send=(method,params={})=>new Promise((ok,bad)=>{const id=++n;p.set(id,{ok,bad,method});ws.send(JSON.stringify({id,method,params}))});
ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const w=p.get(m.id);p.delete(m.id);m.error?w.bad(Error(w.method+': '+m.error.message)):w.ok(m.result);return}
 if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))errors.push(m.params.args.map(a=>a.value??a.description).join(' '))};
const run=async code=>{const r=await send('Runtime.evaluate',{expression:`(async()=>{const $=i=>document.getElementById(i),w=ms=>new Promise(r=>setTimeout(r,ms));${code}})()`,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value};
const until=async(c,ms,what)=>{const t=Date.now();while(!(await run('return '+c))){if(Date.now()-t>ms)throw Error('tempo esgotado: '+what);await W(100)}};
const view=async(w,h,s)=>{await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:s,mobile:false});await W(700)};
const shot=async name=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(s.data,'base64'))};
await send('Page.enable');await send('Runtime.enable');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('tof_lang','en');localStorage.setItem('tof_theme','light');window.__b=[];{const o=URL.createObjectURL;URL.createObjectURL=x=>{window.__b.push(x);return o.call(URL,x)};HTMLAnchorElement.prototype.click=function(){}}`});
const log=[];const [w,h]=(process.env.WH??'1000x700').split('x').map(Number);
try{for(const [mode,eff] of [['two',30],['single',0]])for(let k=1;k<=3;k++){
 await view(w,h,3);await send('Page.navigate',{url:'http://localhost:8792/app.html'});await W(1500);await until(`document.querySelectorAll('.card:not(.own)').length===7`,20000,'página');
 const names=await run(`return [...document.querySelectorAll('.card:not(.own) b')].map(x=>x.textContent)`),i=names.findIndex(x=>/crank/i.test(x));if(i<0)throw Error('sem balancim: '+names);
 await run(`document.querySelectorAll('.card:not(.own)')[${i}].click()`);await until(`document.body.dataset.step==='marks'&&!$('main').disabled&&$('wait').hidden`,60000,'abrir');
 await run(`$('options').open=true;document.querySelector('[data-r="128"]').click()`);await W(1500);await until(`!$('main').disabled&&$('wait').hidden`,60000,'detalhe');
 await run(`document.querySelector('#effort [data-n="${eff}"]').click();const v=$('volume');v.value=40;v.dispatchEvent(new Event('input',{bubbles:true}));v.dispatchEvent(new Event('change',{bubbles:true}))`);await W(4000);
 const setup=await run(`const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});return {volume:$('amount').textContent,detail:$('options').innerText,marks:$('regions').innerText,gpu:[a.info.vendor,a.info.architecture],ua:navigator.userAgent}`);
 if(k===1){if(mode==='two'){await run(`$('options').open=false`);await view(1000,620,3);await shot('marcas_tela');await view(1000,900,3);await shot('marcas_painel');await view(w,h,3)}}
 const ms=await run(`const t=performance.now();$('main').click();await w(50);while(!(document.body.dataset.step==='result'&&!$('pResult').hidden&&/\\d/.test($('stiff').textContent)))await w(20);return performance.now()-t`);await W(1200);
 const r=await run(`return {lighter:$('lighter').textContent,stiff:$('stiff').textContent,numbers:[...document.querySelectorAll('#nums dt')].map(x=>x.textContent+': '+x.nextElementSibling.textContent),checks:[...document.querySelectorAll('#checks li')].map(x=>(x.className||'ok')+': '+x.textContent)}`);
 const ex=await run(`window.__b=[];$('main').click();await w(1500);$('saveTv').click();await w(1000);const o=[];for(const b of window.__b){const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));o.push(btoa(s))}return o`);
 const files=ex.map(x=>Buffer.from(x,'base64')),tv=files.find(b=>b.subarray(0,400).toString('latin1').includes('Resolution')),stl=files.find(b=>b!==tv);
 const f=path.join(out,mode+'_design');if(k===1){if(tv)fs.writeFileSync(f+'.TopVoxel',tv);if(stl)fs.writeFileSync(f+'.stl',stl);await view(1000,620,3);await shot('resultado_'+mode+'_tela');await run(`$('numbers').open=true;$('tip').hidden=false`);await view(1000,900,3);await shot('resultado_'+mode+'_painel');await run(`$('numbers').scrollIntoView()`);await W(400);await shot('resultado_'+mode+'_numeros')}
 const o={mode,run:k,when:new Date().toISOString(),click_to_result_s:+(ms/1e3).toFixed(2),...setup,...r,files:files.map(b=>b.length),sameDesign:!!tv&&tv.equals(fs.readFileSync(f+'.TopVoxel')),errors:[...errors]};log.push(o);console.log(JSON.stringify({...o,detail:undefined,ua:undefined}));
}}catch(e){console.log('FALHOU',e.message);await shot('falha')}finally{fs.writeFileSync(path.join(out,'runs.json'),JSON.stringify(log,null,1));await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(()=>{})}
process.exit(0);
