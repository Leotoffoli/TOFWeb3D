// The application: choose a part, mark where it is held and pushed, get the optimized part.
// Everything runs on this device. After the first result, a moved mark or a new amount of material
// restarts the calculation from the current design.
import {readStl,weld,analyse,patches,faceOf,pick,displayMesh,writeStl} from './src/stl.js';
import {FILE_AXES,makeGrid,toVoxelMesh,voxelize,cover,around,wholePlane,buildProblem,binaryDesign,checkDesign,carve,loadCases} from './src/voxel.js';
import {parseTopVoxel,topVoxelProblem,designTopVoxel,occupancyFrom} from './src/topvoxel.js';
import {memoryOf} from './src/band.js';
import {Studio} from './src/estudio.js';
import {surfaceNets} from './src/malha.js';
import {Vista3D} from './vista3d.js';
import {BASES,ORDER,READY,SAMPLE,baseStl} from './bases.js';
import {TEXTOS,idioma,guardaIdioma,escuro,tema} from './textos.js';

const $=id=>document.getElementById(id),all=q=>[...document.querySelectorAll(q)],set=(id,t)=>{$(id).textContent=t};
const el=(tag,props={},...kids)=>{const x=Object.assign(document.createElement(tag),props);x.append(...kids);return x};
const NS='http://www.w3.org/2000/svg',svg=(tag,at={})=>{const x=document.createElementNS(NS,tag);for(const k in at)x.setAttribute(k,at[k]);return x};
const icon=k=>{const s=svg('svg',{width:20,height:20,'aria-hidden':'true'});s.append(svg('use',{href:'#i-'+k}));return s};
let lang=idioma();
const T=()=>TEXTOS[lang];
const fmt=(x,n=2)=>x.toLocaleString(T().locale,{minimumFractionDigits:n,maximumFractionDigits:n}),fmtInt=x=>x.toLocaleString(T().locale),fmtSize=x=>x.toLocaleString(T().locale,{maximumSignificantDigits:3});
const fmtMem=b=>b<1e9?fmtInt(Math.ceil(b/1e7)*10)+' MB':fmt(b/1e9,1)+' GB';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const why=e=>e.message.startsWith('keep:')?T().err.keep(e.message.slice(5)):T().err[e.message]??e.message;

const TINTS=[[.0,.56,.46],[.86,.27,.18],[.93,.62,.10],[.36,.40,.50]],LABEL={sup:2,load:3,keep:4,void:5},KINDS=['sup','load','keep','void'],DETAIL=[48,64,96,128,192,256,384];
const beforeColor=()=>escuro()?[.50,.62,.74]:[.60,.70,.79],afterColor=()=>escuro()?[.28,.63,.97]:[.10,.44,.82];

let step='part',views=[],frame,view=0,device=null,fail='',studio=null,gpuName='';
let body=null,grid=null,vox=null,occ=null;        // file mesh; grid; voxel mesh; solid voxels without the passages
let regions=[],nextId=1,sel=null,tool='sup',mode='face',moving=null,past=[];
let res=64,effort=30,oneByOne=false;
let drag=null,sliding=false,want=null,working=false,halt=false,done=null,dirty=true,opening=false;

// ---- texts
function applyLang(){
  const t=T();document.documentElement.lang=t.locale;document.title=t.title;
  for(const x of all('[data-t]'))x.textContent=t[x.dataset.t];
  for(const x of all('[data-t-title]')){x.title=t[x.dataset.tTitle];x.setAttribute('aria-label',x.title)}nameFull();
  $('lang').textContent=t.lang;$('lang').title=t.langTitle;$('lang').setAttribute('aria-label',t.langTitle);
  all('[data-go] span').forEach((x,i)=>{x.textContent=t.steps[i]});$('steps').setAttribute('aria-label',t.stepsLbl);
  for(const b of all('[data-view]'))b.textContent=t.views[[0,2,1][b.dataset.view]];
  for(const b of all('[data-tog]'))b.textContent=t.tog[b.dataset.tog];
  [...$('res').children].forEach((b,i)=>{b.textContent=t.details[i]});[...$('effort').children].forEach((b,i)=>{b.textContent=t.efforts[i]});
  $('a').setAttribute('aria-label',t.canvas);$('mode').setAttribute('aria-label',t.touch);$('split').setAttribute('aria-label',t.views[1]);$('graph').setAttribute('aria-label',t.curve);
  $('aboutBody').replaceChildren(...t.about.map(x=>el('p',{},x)));
  drawTools();cards();describe();listRegions();refresh();if(done)showResult();
}
$('lang').onclick=()=>{lang=lang==='en'?'pt':'en';guardaIdioma(lang);applyLang()};
$('theme').onclick=()=>{tema(!escuro());views.forEach((v,i)=>{v.cor=i?afterColor():beforeColor();v.desenha()})};
$('help').onclick=()=>$('about').showModal();$('aboutClose').onclick=()=>$('about').close();
$('about').onclick=e=>{if(e.target===$('about'))$('about').close()};

// ---- step 1: the part
function cards(){
  for(const c of all('.card:not(.own)'))c.remove();
  for(const key of [...ORDER,'balancim']){
    const [name,text]=T().parts[key];
    $('cards').append(el('button',{type:'button',className:'card',onclick:()=>key==='balancim'?openSample():openBase(key)},
      el('span',{className:'pic'},el('img',{src:'./img/'+key+'.webp',alt:'',loading:'lazy',width:320,height:200})),el('b',{},name),el('small',{},text)));
  }
}
const busyText=t=>{$('wait').hidden=!t;$('waitText').textContent=t||''};
async function openPart(read,name,base=null){
  if(opening)return false;
  opening=true;cancel();$('chooseMsg').hidden=true;document.body.classList.add('busy');go('marks',true);busyText(T().reading);await wait(30);
  let err='';
  try{
    const m=weld(readStl(await read()));let a=analyse(m);
    if(a.volume<0){for(let i=0;i<m.T.length;i+=3)[m.T[i+1],m.T[i+2]]=[m.T[i+2],m.T[i+1]];a=analyse(m)}
    const next={m,a,seg:patches(m,a),name,base:base?.key,box:base?.box},r=base?.res??res,g=voxels(next,r);   // throws before replacing the current part
    body=next;regions=[];past=[];sel=moving=null;done=null;dirty=true;oneByOne=false;res=r;tool='sup';mode='face';
    $('volume').value=base?.vol??35;$('ring').value=base?.ring??2;grid=null;useGrid(g);home();
  }catch(e){err=why(e)}
  opening=false;document.body.classList.remove('busy');busyText('');
  if(err){if(body){go('marks');say(err)}else{go('part');$('chooseMsg').textContent=err;$('chooseMsg').hidden=false}}
  return !err;
}
const openFile=f=>{if(f)openPart(()=>f.arrayBuffer(),f.name.replace(/\.stl$/i,'')).then(ok=>{if(ok){history.replaceState(null,'',location.pathname);refresh()}})};
$('own').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';openFile(f)};
let over=0;
window.addEventListener('dragenter',e=>{e.preventDefault();over++;$('drop').hidden=false});
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('dragleave',()=>{if(--over<=0){over=0;$('drop').hidden=true}});
window.addEventListener('drop',e=>{e.preventDefault();over=0;$('drop').hidden=true;openFile(e.dataTransfer?.files[0])});
async function openSample(){
  const ok=await openPart(async()=>{const r=await fetch('./exemplo-balancim.stl');if(!r.ok)throw Error('format');return r.arrayBuffer()},'balancim',{vol:SAMPLE.vol,ring:Math.round(SAMPLE.ring*res/64)});
  if(!ok)return;
  // the pivot bore is held; the other two bores receive the forces
  for(const [type,o,dir] of [['sup',[28,12,30]],['load',[142,12,24],'-Z'],['load',[40,12,104],'-X']]){
    const hit=pick(vox.w,grid.toVoxel(o),[1,0,0]);if(hit)addRegion(type,'face',hit,{dir});
  }
  ready('balancim');
}
async function openBase(key,mid){
  const b=BASES[key],base={key,vol:b.vol,ring:b.ring};
  if(!await openPart(async()=>{const s=baseStl(key,mid);base.box=s.box;base.res=s.res;return s.stl},key,base))return;
  for(const m of b.marks(mid)){const hit=pick(vox.w,m.o,m.d);if(hit)addRegion(m.type,m.how,hit,m)}
  ready(key);
}
function ready(key){tool='load';mode='area';sel=null;past=[];body.sample=key;history.replaceState(null,'','?base='+key);marked();home()}

function voxels(b,r){
  const g=makeGrid(b.m.V,r,b.box),w=toVoxelMesh(b.m,g),o=voxelize(w,g.dims,b.a.open===0);let n=0;for(const v of o)n+=v;
  if(!n)throw Error('void');
  const N=new Float64Array(b.a.N.length);
  for(let i=0;i<N.length;i+=3){N[i]=b.a.N[i];N[i+1]=b.a.N[i+2];N[i+2]=-b.a.N[i+1]}
  return {grid:g,vox:{w,N,occ:o,n,A:b.a.A}};
}
function useGrid(g){
  const ring=+$('ring').value;if(grid&&ring>2)$('ring').value=Math.round(ring*grid.h/g.grid.h);   // the thickness stays the same when the level of detail changes
  ({grid,vox}=g);frame=[[0,0,0],[...grid.dims]];recover();
  views[0].malha(displayMesh(vox.w,{N:vox.N,A:vox.A}),frame,beforeColor());views[1].quadro=frame;
  describe();marked();warmUp();
}
const padded=()=>grid.dims.map(n=>Math.max(16,Math.ceil(n/16)*16));
const fits=()=>!device||memoryOf(...padded()).largest<=Math.min(device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize);
// programs of the graphics device, compiled while the person looks at the part
function warmUp(){if(!device||!vox||!fits())return;studio??=new Studio(device);return studio.warm(...padded(),{coarse:vox.n>=12000}).catch(()=>{})}
function describe(){
  if(!body)return;
  const t=T(),dev=Math.abs(vox.n*grid.h**3/Math.abs(body.a.volume)-1)*100,warn=!fits()?t.wGpu:body.a.open?t.wOpen:dev>10?t.wVol(fmtInt(Math.round(dev))):'';
  set('gridinfo',t.grid(fmtInt(vox.n),fmtSize(grid.h),fmtMem(1.15*memoryOf(...padded()).total))+(warn?' '+warn:''));$('gridinfo').classList.toggle('warn',!!warn);
  for(const b of $('res').children){b.setAttribute('aria-pressed',+b.dataset.r===res)}
}

// ---- step 2: the marks
function drawTools(){
  $('tools').replaceChildren(...KINDS.map(k=>{const b=el('button',{type:'button',className:'tool '+k,onclick:()=>{tool=k;moving=null;refresh()}},icon(k),el('span',{},el('b',{},T().tools[k][0]),el('small',{},T().tools[k][1])));b.dataset.tool=k;return b}));
}
const longest=()=>Math.max(...grid.size),radius=()=>+$('brush').value/100*longest(),chosen=()=>regions.find(r=>r.id===sel);
const normalAt=t=>[0,1,2].map(c=>vox.N[3*t+c]);
function coverOf(r,o=occ){
  if(!r.center){const c=cover(r,vox.w,vox.N,o,grid.dims);return body.base&&r.flat?wholePlane(c,o,grid.dims):c}
  const center=grid.toVoxel(r.center),q=r.radius/grid.h;
  return cover({tris:around(center,q,r.n,vox.w,vox.N),center,radius:q},vox.w,vox.N,o,grid.dims);
}
// solid voxels without the passages, and what lies under every mark
function recover(){
  const open=regions.filter(r=>r.type==='void');
  occ=open.length?carve(vox.occ,grid.dims,open.map(r=>({center:grid.toVoxel(r.center),n:r.n,radius:r.radius/grid.h}))):vox.occ;
  for(const r of regions)r.cov=coverOf(r,r.type==='void'?vox.occ:occ);
  regions=regions.filter(r=>r.cov.nodes.size);
}
const keep=()=>{past.push(regions.map(r=>({...r})));if(past.length>40)past.shift()};
$('undo').onclick=()=>{if(!past.length)return;regions=past.pop();sel=moving=null;recover();touched()};
window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!e.shiftKey&&step!=='part'&&past.length){e.preventDefault();$('undo').click()}
  if(e.key==='Escape'){if(moving){moving=null;refresh()}else full(false)}});
function addRegion(type,how,hit,{dir,center,radius:q,all:whole}={}){
  const round=how==='area'||type==='void',face=round?{kind:'area',center:grid.toFile(center??hit.point),n:whole?null:normalAt(hit.tri),radius:q?q*grid.h:radius()}:faceOf(hit.tri,body.seg);
  const same=face.center?null:regions.find(r=>!r.center&&r.tris[0]===face.tris[0]&&r.tris.length===face.tris.length);
  if(same?.type===type){sel=same.id;return true}
  const r={id:nextId++,type,mag:1,...face};r.cov=coverOf(r,type==='void'?vox.occ:occ);if(!r.cov.nodes.size)return false;
  if(type==='load')r.dir=dir||(Math.hypot(...r.cov.mean)>.2?'in':'-Z');
  keep();if(same)regions=regions.filter(x=>x!==same);regions.push(r);sel=r.id;if(type==='void')recover();return true;
}
function place(r,hit){ // a mark on a new spot; a whole face becomes a round area
  const next={...r,kind:'area',flat:undefined,tris:undefined,center:grid.toFile(hit.point),n:normalAt(hit.tri),radius:r.radius??radius()};
  next.cov=coverOf(next,r.type==='void'?vox.occ:occ);if(!next.cov.nodes.size)return false;
  Object.assign(r,next);if(r.type==='void')recover();return true;
}
// after any change of the marks: draw them and, when a result is on the screen, calculate again
function touched(){dirty=true;marked();if(step==='result')ask()}
function marked(){listRegions();paintMarks();refresh()}
const forceOf=r=>{
  const s=Math.max(0,r.mag)||0;
  if(r.dir!=='in'&&r.dir!=='out')return FILE_AXES[r.dir].map(q=>q*s);
  const l=Math.hypot(...r.cov.mean)||1,g=r.dir==='in'?-s/l:s/l;return r.cov.mean.map(q=>q*g);
};
function paintMarks(){
  if(!vox)return;
  const lab=Uint8Array.from(vox.occ);if(occ!==vox.occ)for(let e=0;e<lab.length;e++)if(lab[e]&&!occ[e])lab[e]=LABEL.void;
  for(const type of ['keep','sup','load'])for(const r of regions)if(r.type===type)for(const e of r.cov.voxels.keys())lab[e]=LABEL[type];
  views[0].rotulos(grid.dims,lab,TINTS);markers();
}
const nameOf=r=>{const same=regions.filter(x=>x.type===r.type);return T().names[r.type]+(same.length>1?' '+(same.indexOf(r)+1):'')};
function listRegions(){
  const t=T(),many=regions.filter(r=>r.type==='load').length>1;
  $('regions').replaceChildren(...regions.map(r=>{
    const name=nameOf(r),on=r.id===sel,li=el('li',{className:r.type+(on?' on':'')});
    li.append(el('button',{type:'button',className:'name',ariaPressed:String(on),onclick:()=>{sel=on?null:r.id;moving=null;marked()}},icon(r.type),el('b',{},name)));
    if(r.type==='load'){
      const s=el('select',{ariaLabel:t.dirLbl+', '+name,onchange:()=>{keep();r.dir=s.value;touched()}});
      for(const [k,v] of Object.entries(t.dirs))if((k!=='in'&&k!=='out')||Math.hypot(...r.cov.mean)>.2)s.append(el('option',{value:k,selected:k===r.dir},v));
      li.append(s);
      if(many){const q=el('input',{type:'number',min:.1,step:.1,value:r.mag,title:t.magLbl,ariaLabel:t.magLbl+', '+name,onchange:()=>{keep();r.mag=Math.max(.01,+q.value||1);touched()}});li.append(q)}
    }
    const move=el('button',{type:'button',className:'mini',title:t.move,ariaLabel:t.move+' '+name,onclick:()=>{moving=moving===r.id?null:r.id;sel=r.id;marked()}},icon('move'));move.setAttribute('aria-pressed',moving===r.id);
    li.append(move,el('button',{type:'button',className:'mini',title:t.remove,ariaLabel:t.remove+' '+name,onclick:()=>{keep();regions=regions.filter(x=>x!==r);if(sel===r.id)sel=null;if(r.type==='void')recover();touched()}},icon('x')));
    return li;
  }));
}
const SYMBOL=40;
function markers(){
  const v=views[0];if(!v?.project||!vox)return;
  const out=[],loads=regions.filter(r=>r.type==='load'),light=vox.w.T.length<6e5;
  const behind=p=>{const {o,d}=v.raio(...v.project(...p)),h=light&&step==='marks'?pick(vox.w,o,d):null;if(!h)return '';const far=(p[0]-o[0])*d[0]+(p[1]-o[1])*d[1]+(p[2]-o[2])*d[2],hit=(h.point[0]-o[0])*d[0]+(h.point[1]-o[1])*d[1]+(h.point[2]-o[2])*d[2];return far-hit>1.5?' far':''};
  const angle=(p,d)=>{const s=Math.max(...grid.dims)/16,a=v.project(...p),b=v.project(...p.map((q,i)=>q+s*d[i]));return {a,len:Math.hypot(b[0]-a[0],b[1]-a[1]),deg:Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI-90}};
  for(const r of regions){
    r.symbol=null;const m=r.cov.mean,c=r.center&&r.type!=='load'&&!r.n?grid.toVoxel(r.center):r.cov.centre,on=(r.id===sel?' on':'')+(Math.hypot(...m)>.2?behind(c):'');
    if(r.type==='load'){
      const f=forceOf(r),l=Math.hypot(...f)||1,d=f.map(q=>q/l),{a,len,deg}=angle(c,d),pull=d[0]*m[0]+d[1]*m[1]+d[2]*m[2]>.1;
      if(len<.5)continue;
      const q=(deg+90)*Math.PI/180,k=pull?1:-1,b=[a[0]+k*SYMBOL*Math.cos(q),a[1]+k*SYMBOL*Math.sin(q)];r.symbol={a,b,at:a,seen:!!r.center};
      out.push(svg('path',{d:'M-4.5 -40H4.5V-18H12L0 0 -12 -18H-4.5Z',class:'arrow-load'+on,transform:`translate(${a}) rotate(${deg})${pull?' translate(0 40)':''}`}));
      if(loads.length>1){const n=svg('text',{x:a[0]+k*(SYMBOL+11)*Math.cos(q),y:a[1]+k*(SYMBOL+11)*Math.sin(q)+5,class:'tag'});n.textContent=loads.indexOf(r)+1;out.push(n)}
    }else if(r.type==='sup'){
      const n=Math.hypot(...m)>.2?m:[0,-1,0],{a,deg}=angle(c,n),q=(deg+90)*Math.PI/180;r.symbol={a,b:[a[0]+18*Math.cos(q),a[1]+18*Math.sin(q)],at:a,seen:!!r.center};
      out.push(svg('path',{d:'M0 0L-12 16H12ZM-13 17.5H13V21.5H-13Z',class:'arrow-sup'+on,transform:`translate(${a}) rotate(${deg})`}));
    }else{
      const a=v.project(...c);r.symbol={a,b:a,at:a,seen:!!r.center};out.push(svg('circle',{cx:a[0],cy:a[1],r:7,class:'dot-'+r.type+on}));
    }
  }
  $('marks').replaceChildren(...out);
  const o=v.project(...grid.dims.map(n=>n/2)),H=$('a').clientHeight,s=Math.max(...grid.dims)/2,kids=[],base=[44,H-44-(isFull()?innerHeight<=480?10:72:0)];
  const q=Object.entries({X:'+X',Y:'+Y',Z:'+Z'}).map(([k,d])=>{const e=v.project(...grid.dims.map((n,i)=>n/2+s*FILE_AXES[d][i]));return [k,e[0]-o[0],e[1]-o[1]]}),big=Math.max(...q.map(e=>Math.hypot(e[1],e[2])),1);
  q.forEach(([k,x,y],i)=>{
    const col=['#d64834','#2a8a3e','#1674c8'][i],X=base[0]+26*x/big,Y=base[1]+26*y/big,t=svg('text',{x:X+(X-base[0])*.32-4,y:Y+(Y-base[1])*.32+4,fill:col});t.textContent=k;
    kids.push(svg('line',{x1:base[0],y1:base[1],x2:X,y2:Y,stroke:col}),t);
  });
  $('axes').replaceChildren(...kids);
}
// A mark is taken by its symbol or, if it is a round area, also by its colour.
function grab(x,y){
  if(!body||opening||step==='part'||(step==='result'&&done?.ready))return false;
  drag=null;let near=18;
  for(const r of regions){const s=r.symbol;if(!s)continue;
    const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],t=Math.min(1,Math.max(0,((x-s.a[0])*dx+(y-s.a[1])*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(x-s.a[0]-t*dx,y-s.a[1]-t*dy);
    if(d<near){near=d;drag={r,x,y,dx:s.at[0]-x,dy:s.at[1]-y,seen:s.seen}}}
  if(!drag&&step==='marks'){
    const {o,d}=views[0].raio(x,y),hit=pick(vox.w,o,d);if(!hit)return false;
    const n=normalAt(hit.tri),r=regions.findLast(r=>r.center&&Math.hypot(...grid.toVoxel(r.center).map((q,i)=>q-hit.point[i]))<r.radius/grid.h&&(!r.n||n[0]*r.n[0]+n[1]*r.n[1]+n[2]*r.n[2]>.3));
    if(r){const c=views[0].project(...grid.toVoxel(r.center));drag={r,x,y,dx:c[0]-x,dy:c[1]-y,seen:true}}
  }
  return !!drag;
}
let frameId=0;
function slide(x,y){
  if(!drag||(!drag.moved&&Math.hypot(x-drag.x,y-drag.y)<5))return;
  if(!drag.moved){drag.moved=true;keep();moving=null;sel=drag.r.id;if(!drag.r.center&&!drag.seen)drag.dx=drag.dy=0;$('stage').classList.add('dragging');coach()}
  drag.to=[x+drag.dx,y+drag.dy];
  frameId||=requestAnimationFrame(()=>{
    frameId=0;if(!drag?.to)return;
    const {o,d}=views[0].raio(...drag.to),hit=pick(vox.w,o,d);if(!hit||!place(drag.r,hit))return;
    dirty=true;paintMarks();if(step==='result')ask();
  });
}
function release(){
  if(!drag)return;const {moved,x,y}=drag;
  if(!moved&&moving){drag=null;return tap(x,y)}                         // the new place may be next to a symbol
  if(!moved)sel=sel===drag.r.id?null:drag.r.id;
  drag=null;$('stage').classList.remove('dragging');if(moved)touched();else marked();
}
function tap(x,y){
  if(!body||opening||step!=='marks'){if(step==='result'&&moving&&!done?.ready){const {o,d}=views[0].raio(x,y),hit=pick(vox.w,o,d);const r=regions.find(q=>q.id===moving);if(hit&&r){keep();moving=null;if(place(r,hit))touched()}}return}
  const {o,d}=views[0].raio(x,y),hit=pick(vox.w,o,d);if(!hit)return;
  if(moving){const r=regions.find(q=>q.id===moving);keep();moving=null;if(place(r,hit))touched();else{past.pop();say(T().err.mark)}return}
  if(!addRegion(tool,mode,hit)){say(T().err.mark);return}
  if(tool==='sup'&&!regions.some(r=>r.type==='load'))tool='load';       // the next thing to show
  touched();
}
for(const b of $('mode').children)b.onclick=()=>{mode=b.dataset.mode;refresh()};
$('brush').oninput=()=>{
  const r=chosen();if(r?.center){const old={radius:r.radius,cov:r.cov};r.radius=radius();r.cov=coverOf(r,r.type==='void'?vox.occ:occ);if(!r.cov.nodes.size)Object.assign(r,old);else{dirty=true;if(r.type==='void')recover();paintMarks()}}
  set('sizeVal',fmtSize(radius()));
};
$('brush').onpointerdown=$('brush').onfocus=()=>{if(chosen()?.center)keep()};
for(const b of all('[data-tog]'))b.onclick=()=>{const v=b.dataset.tog==='1';if(v===oneByOne)return;oneByOne=v;dirty=true;refresh();if(step==='result')ask()};
for(const b of $('effort').children)b.onclick=()=>{effort=+b.dataset.n;dirty=true;refresh()};
$('skin').onchange=$('ring').oninput=()=>{dirty=true;refresh()};
async function detail(r){
  if(opening||!body||r===res)return false;
  opening=true;cancel();busyText(T().building);await wait(30);let err='';
  try{const g=voxels(body,r);res=r;done=null;dirty=true;useGrid(g)}catch(e){err=why(e)}
  opening=false;busyText('');refresh();if(err)say(err);return !err;
}
for(const b of $('res').children)b.onclick=()=>detail(+b.dataset.r);
$('volume').oninput=()=>{sliding=true;dirty=true;refresh();if(step==='result')ask()};
$('volume').onchange=()=>{sliding=false;if(step==='result')ask()};

// ---- view
function orbit(az,ele,dist,shift){views.forEach(v=>v.angulos(az,ele,dist,shift));markers()}
// the first view shows the side of the part with the marks, forces first
function home(){
  const a=$('a').clientWidth/$('a').clientHeight;let best=-1,az=-.52;
  for(const t of [-.52,.52,Math.PI-.52,Math.PI+.52]){let s=0;for(const r of regions){const m=r.cov.mean;s+=(r.type==='load'?1.5:1)*Math.max(0,m[0]*Math.sin(t)*.94+m[1]*.35+m[2]*Math.cos(t)*.94)}if(s>best+.05){best=s;az=t}}
  if(isFull())fill(az,.36);else orbit(az,.36,Math.max(2.75,3.3/a));
}
function resize(){
  const r=Math.min(devicePixelRatio,2),w=$('a').clientWidth,h=$('a').clientHeight;if(!w)return;
  for(const v of views){v.cv.width=Math.round(w*r);v.cv.height=Math.round(h*r);v.desenha()}
  const v=views[0];if(isFull()&&v.dist===fit)fill(v.az,v.el);else markers();
}
// The part on the whole screen. Where the browser gives no full screen to a page (some phones), it fills the page.
let fit=0,before=0;
// left, top, right and bottom room for the hint and the buttons
const room=()=>innerHeight<=480?[18,44,76,62]:innerWidth<innerHeight?[18,74,18,142]:[24,66,80,84];
function fill(az,el){const f=views[0].cabe(az,el,room());fit=f.dist;orbit(az,el,f.dist,f.shift)}
const isFull=()=>document.body.classList.contains('full');
function full(on){
  if(on===isFull()||(on&&!body))return;
  const v=views[0],root=document.documentElement;if(on)before=v.dist;
  document.body.classList.toggle('full',on);for(const x of [document.querySelector('.bar'),$('panel')])x.inert=on;
  if(on){fit=v.dist;root.requestFullscreen?.({navigationUI:'hide'}).then(()=>{if(!isFull())document.exitFullscreen()},()=>{})}
  else{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});orbit(v.az,v.el,before,[0,0])}
  resize();nameFull();
}
function nameFull(){const b=$('full');b.title=T()[isFull()?'fullExit':'full'];b.setAttribute('aria-label',b.title)}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)full(false)});
$('full').onclick=()=>full(!isFull());
function show(m){
  view=m;for(const b of all('[data-view]'))b.setAttribute('aria-pressed',+b.dataset.view===m);
  const p=m===2?+$('split').value:m===1?0:100;
  $('a').style.clipPath=m===1?'':'inset(0 '+(100-p)+'% 0 0)';$('b').style.clipPath='inset(0 0 0 '+p+'%)';
  $('stage').classList.toggle('after',m===1);$('line').style.left=p+'%';$('line').hidden=$('split').hidden=m!==2;$('b').hidden=m===0;coach();
}
$('split').oninput=()=>show(2);
for(const b of all('[data-view]'))b.onclick=()=>show(+b.dataset.view);
$('reset').onclick=()=>{if(body)home()};
for(const [id,f] of [['plus',.84],['minus',1.19]])$(id).onclick=()=>{const v=views[0];if(body)orbit(v.az,v.el,Math.min(8,Math.max(1.2,v.dist*f)))};
$('a').onkeydown=e=>{const v=views[0],d={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,-.12],ArrowDown:[0,.12]}[e.key];if(d&&body){e.preventDefault();orbit(v.az+d[0],Math.max(-1.4,Math.min(1.4,v.el+d[1])),v.dist)}};

// ---- flow
function go(to,force=false){
  if(!force&&((to!=='part'&&!body)||(to==='result'&&!done&&!working)))return;
  if(to==='marks'&&working)cancel();
  if(to==='part')full(false);
  step=to;document.body.dataset.step=to;sel=null;if(to!=='result')moving=null;
  show(to==='result'&&done?1:0);requestAnimationFrame(resize);if(body)marked();else refresh();
  $('panel').scrollTop=0;
}
for(const b of all('[data-go]'))b.onclick=()=>{if(opening)return;const to=b.dataset.go;if(to==='result'&&body&&dirty&&!missing()){start();return}go(to)};
$('edit').onclick=()=>go('marks');
const missing=()=>!regions.some(r=>r.type==='sup')?T().need.sup:!regions.some(r=>r.type==='load')?T().need.load:!device?fail||T().prep:!fits()?T().wGpu:'';
const say=(t,bad=true)=>{set('msg',t);$('msg').classList.toggle('warn',bad&&!!t)};
function coach(){
  const c=T().coach;let t='';
  if(body&&!opening&&!(fail&&step==='marks')){
    if(moving)t=T().moving;
    else if(step==='marks')t=!regions.some(r=>r.type==='sup')?c.sup:!regions.some(r=>r.type==='load')?c.load:past.length||!body.sample?(done?'':c.ready):c.base;
    else if(step==='result'&&done&&!done.ready)t=view===2?c.compare:view===1&&!past.length?c.live:'';
  }
  if($('stage').classList.contains('dragging'))t='';
  set('coach',t);$('coach').hidden=!t;
}
function refresh(){
  const t=T(),run=step==='result'&&working&&!done,has=step==='result'&&!!done,loads=regions.filter(r=>r.type==='load').length,need=body?missing():'';
  all('[data-go]').forEach(b=>{const k=b.dataset.go;b.setAttribute('aria-current',k===step?'step':'false');b.disabled=k==='marks'?!body:k==='result'?!body||(!done&&!working&&!!need):false});
  $('pMarks').hidden=step!=='marks';$('pRun').hidden=!run;$('pResult').hidden=!has;
  $('pForce').hidden=loads<2||run||!!done?.ready&&has;$('pVol').hidden=run||(has&&!!done.ready);
  $('again').hidden=!has||!!done?.ready;$('options').hidden=step!=='marks';$('numbers').hidden=!has||!!done?.ready;$('tip').hidden=!has||!!done?.ready;
  for(const b of $('tools').children)b.setAttribute('aria-pressed',b.dataset.tool===tool);
  for(const b of $('mode').children)b.setAttribute('aria-pressed',b.dataset.mode===mode);$('modeRow').hidden=tool==='void';
  for(const b of $('effort').children)b.setAttribute('aria-pressed',+b.dataset.n===effort);
  for(const b of all('[data-tog]'))b.setAttribute('aria-pressed',(b.dataset.tog==='1')===oneByOne);
  const r=chosen();if(r?.center)$('brush').value=Math.round(100*r.radius/longest());$('sizeRow').hidden=!(r?.center||mode==='area'||tool==='void');if(grid)set('sizeVal',fmtSize(r?.center?r.radius:radius()));
  set('amount',$('volume').value+'%');$('ringRow').hidden=!$('skin').checked;if(grid)set('ringSize',fmtSize($('ring').value*grid.h));
  $('undo').hidden=!past.length||step!=='marks';
  $('compare').hidden=!has;$('stage').classList.toggle('live',has&&!done.ready);
  $('finer').disabled=DETAIL.indexOf(res)===DETAIL.length-1||!DETAIL.includes(res);
  const m=$('main');m.classList.toggle('stop',run);m.disabled=step==='marks'&&!!need;
  m.textContent=run?t.stop:has?t.save:done&&!done.ready?t.update:t.run;
  const g=$('go');g.hidden=has;g.disabled=m.disabled;g.textContent=m.textContent;g.classList.toggle('stop',run);   // the same action on the whole screen
  $('ready').hidden=!(step==='marks'&&fail&&body?.sample&&READY[body.sample]);
  if(step==='marks')say(need,!!fail);else if(run)say('');
  coach();
}
$('go').onclick=()=>$('main').click();
$('main').onclick=()=>{if(step==='marks')start();else if(working&&!done)go('marks');else if(done)saveStl()};
function start(){if(missing())return;done=moving=null;go('result',true);ask({fresh:true})}

// ---- calculation
const cancel=()=>{want=null;if(working)halt=true};
function ask(w={}){if(!device||!body)return;want={...w,refine:w.refine||0};halt=false;if(!working)work()}
function setup(){
  const of=t=>regions.filter(r=>r.type===t),v=+$('volume').value/100;
  const b=buildProblem({occ,dims:grid.dims,supports:of('sup').map(r=>r.cov),loads:of('load').map(r=>({cover:r.cov,force:forceOf(r)})),keep:of('keep').map(r=>r.cov),ring:+$('ring').value,keepInterfaces:$('skin').checked});
  const used=b.nPassive/b.nSolid;if(used>v-.05)throw Error('keep:'+Math.ceil((used+.05)*20)*5);
  const p=topVoxelProblem(parseTopVoxel(b.text),{v0Active:v});if(oneByOne&&b.byLoad.length>1)p.cases=loadCases(p,b.byLoad,grid.dims);
  return {raw:b.text,p,dropped:b.dropped};
}
function shell(o,p,crop,scale=1,iso=.5){ // smooth surface of a design, in voxels of the whole grid
  const m=surfaceNets([p.nx,p.ny,p.nz],o,{blur:1,keep:scale===1&&iso===.5,iso}),{x0,y0,z0}=crop;
  for(let i=0;i<m.pos.length;i+=3){m.pos[i]=m.pos[i]*scale+x0;m.pos[i+1]=m.pos[i+1]*scale+y0;m.pos[i+2]=m.pos[i+2]*scale+z0}
  return m;
}
// density level above which the design has its amount of material
function levelOf(p,x){
  const h=new Uint32Array(257);for(let e=0;e<p.nel;e++)if(p.type[e])h[Math.min(256,Math.max(0,x[e]*256|0))]++;
  let left=p.vfFree*p.nFree+p.nPas,i=256;while(i>0&&(left-=h[i])>0)i--;return Math.min(.5,Math.max(.02,.96*i/256));
}
let lastFrame=0,frameCost=20;
const LEAST=4;   // steps of a layout that a newer request waits for
async function preview({prob,opt,level},crop,must=false){
  const now=performance.now();if(!must&&now-lastFrame<2.5*frameCost)return;
  const x=await opt.readX('xPhys');if((want&&!must)||halt)return;
  const t=performance.now(),m=shell(x,prob,crop,2**level,levelOf(prob,x));views[1].malha(m,frame,afterColor());if(view===0&&step==='result')show(1);
  lastFrame=performance.now();frameCost=lastFrame-t+5;
}
async function work(){
  if(working)return;working=true;refresh();
  while(want&&!halt){
    const w=want;want=null;const stale=()=>!!want||halt,t0=performance.now(),live=!!drag?.moved||sliding;let job=done&&!done.ready?done:null;
    try{
      if(!done)set('phase',T().prep);await warmUp();
      const crop=()=>job.p.crop,onStep=async s=>{
        if(fail)throw Error('gpu');
        if(!done){$('bar').value=s.k/s.total;set('phase',s.level?T().runA:T().runB)}
        if(!w.fresh&&!live&&!w.refine&&s.k<=12)return;                     // the first steps of a new layout stay behind the current one
        await preview(s,crop(),live&&s.k===LEAST);                         // a slow device shows at least one shape per move
      };
      let r;
      if(w.refine&&job&&!dirty)r=await studio.refine(w.refine,{onStep,stale});
      else{
        if(!done){$('bar').value=0;set('phase',T().prep);await wait(20)}
        job={...setup(),time:0};dirty=false;
        r=await studio.design(job.p,{coarse:w.fresh?40:30,fine:effort||60,most:effort||live?undefined:0,keep:live?.6:0,least:LEAST,   // a mark in motion follows the current design; once released, a new one is calculated
          onStep,stale,hold:()=>!!drag?.moved||sliding});
      }
      if(!r){if(!want)dirty=true;continue}
      const x=await r.opt.readX('xPhys');if(fail||!x.every(Number.isFinite))throw Error(fail?'gpu':'nan');if(stale())continue;
      const text=designTopVoxel(job.raw,job.p,x),tv=parseTopVoxel(text),o=occupancyFrom(job.p,tv),mesh=shell(o,job.p,crop());
      views[1].malha(mesh,frame,afterColor());
      done={...job,text,mesh,o,kept:tv.solid.length,check:checkDesign(job.p,o),hist:[...r.hist],misses:r.relres>1e-3?1:0,change:r.change,relres:r.relres,time:(w.refine?job.time:0)+(performance.now()-t0)/1000,stiff:null};
      say('');refresh();showResult();if(view===0)show(1);
      const st=await studio.stiffness(o,stale);if(st&&!stale()){done.stiff=st.share;done.checked=st.checked;showResult()}
    }catch(e){
      if(fail||e.message==='gpu'){cancel();done=null;break}
      if(done)say(why(e));else{working=false;halt=false;go('marks',true);say(why(e));dirty=true;return}
      dirty=true;
    }
  }
  working=false;halt=false;if(step==='result'&&!done)go('marks',true);
  const text=$('msg').textContent;refresh();if(done&&step==='result'&&text)say(text);
}
// distance between the two limits of the check, as a share of the compliance
const margin=c=>{const e=100*(c.high/c.compliance-1);return e<.01?'< '+fmt(.01,2)+'%':'+'+fmt(e,2)+'%'};
function showResult(){
  const t=T(),d=done,c=d.check;set('lighter',fmtInt(Math.round(100*(1-d.kept/vox.n)))+'%');
  $('readyNote').hidden=!d.ready;$('stiffBox').hidden=$('stiffNote').hidden=!!d.ready;
  const sure=!d.checked||d.checked.holds&&d.checked.high<=1.01*d.checked.compliance;   // false: the check could not confirm the compliance
  set('stiff',!d.stiff?'…':sure?fmtInt(Math.round(100*d.stiff))+'%':'–');
  const rows=[[!c.detached,c.detached?t.ck.linkBad:t.ck.link],[!c.loose,c.loose?t.ck.looseBad:t.ck.loose]];
  if(!d.ready){rows.push([!d.misses,d.misses?t.ck.solveBad:t.ck.solve],[d.change<=.05||'tip',d.change<=.05?t.ck.steady:t.ck.steadyBad]);if(!sure)rows.push([false,t.ck.checkBad]);if(d.dropped)rows.push([false,t.ck.dropped])}
  $('checks').replaceChildren(...rows.map(([ok,x])=>el('li',{className:ok==='tip'?'info':ok?'':'bad'},x)));
  if(d.ready)return;
  const n=t.num,rowsN=[[n.comp,d.hist.at(-1).toLocaleString(t.locale,{maximumSignificantDigits:5})],[n.part,d.checked?d.checked.compliance.toLocaleString(t.locale,{maximumSignificantDigits:5}):'…'],[n.sure,d.checked?(sure?margin(d.checked):n.unsure):'…'],[n.steps,fmtInt(d.hist.length)],[n.dx,fmt(d.change,3)],[n.res,d.relres.toExponential(1)],[n.vox,fmtInt(d.kept)+' / '+fmtInt(vox.n)],[n.time,fmt(d.time,1)+' s'],[n.gpu,gpuName||'–']];
  $('nums').replaceChildren(...rowsN.flatMap(([a,b])=>[el('dt',{},a),el('dd',{},b)]));
  const h=d.hist,max=Math.max(...h);$('curve').setAttribute('points',h.map((y,i)=>[(1+298*i/Math.max(1,h.length-1)).toFixed(1),(61-57*y/max).toFixed(1)].join()).join(' '));
}
$('refine').onclick=()=>{if(done&&!done.ready)ask({refine:30})};
$('finer').onclick=async()=>{const next=DETAIL[DETAIL.indexOf(res)+1];if(!next)return;const ok=await detail(next);if(!ok)return;if(missing()){go('marks');return}start()};
// a design computed beforehand, for browsers that cannot calculate
$('ready').onclick=async()=>{
  const key=body.sample;opening=true;busyText(T().reading);
  try{
    const r=await fetch('./'+READY[key]+'.txt');if(!r.ok)throw Error('format');
    const text=await r.text(),part=BASES[key].make(),end=s=>s.indexOf('\nPassive elements:'),p=topVoxelProblem(parseTopVoxel(part.slice(0,end(part))+text.slice(end(text)))),tv=parseTopVoxel(text),o=occupancyFrom(p,tv),mesh=shell(o,p,p.crop);
    views[1].malha(mesh,frame,afterColor());done={ready:true,text,mesh,kept:tv.solid.length,check:checkDesign(p,o)};
  }catch{}
  opening=false;busyText('');if(done){showResult();go('result',true)}
};
function save(data,type,ext){
  const a=el('a',{href:URL.createObjectURL(new Blob([data],{type})),download:'TOFWeb3D_'+(body.name.replace(/[^\p{L}\p{N}_-]+/gu,'_')||'part')+'_'+Math.round(100*done.kept/vox.n)+'pct.'+ext});
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function saveStl(){save(writeStl(done.mesh,grid.toFile),'model/stl','stl');set('main',T().saved+' ✓');setTimeout(refresh,1800)}
$('saveTv').onclick=()=>{if(done)save(done.text,'text/plain','TopVoxel')};

async function init(){
  try{
    views=['a','b'].map(id=>new Vista3D($(id)));
    views.forEach((v,i)=>{v.onOrbit=(az,ele,dist)=>{views[1-i].angulos(az,ele,dist??v.dist);markers()};v.onClique=tap;v.onPega=grab;v.onArrasta=slide;v.onSolta=release});
    new ResizeObserver(resize).observe($('a'));
  }catch{applyLang();$('own').disabled=true;$('chooseMsg').textContent=T().noGl;$('chooseMsg').hidden=false;return}
  applyLang();
  const lost=t=>{device=null;studio=null;fail=t;halt=true;refresh()};
  const gpu=(async()=>{try{
    const ad=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});if(!ad)throw Error('WebGPU');
    // ask for the largest buffers this GPU offers: the default limit is too small for detailed parts
    device=await ad.requestDevice({requiredLimits:{maxStorageBufferBindingSize:ad.limits.maxStorageBufferBindingSize,maxBufferSize:ad.limits.maxBufferSize}});
    device.lost.then(()=>lost(T().lost));device.addEventListener('uncapturederror',e=>{console.error(e.error);lost(T().lost)});
    gpuName=[ad.info?.vendor,ad.info?.architecture].filter(Boolean).join(' · ');describe();refresh();warmUp();
  }catch{fail=T().noGpu;refresh()}})();
  const q=new URLSearchParams(location.search),key=(q.get('base')??q.get('peca')??'').split('-').pop();   // also the links shared before
  if(key==='balancim')await openSample();else if(Object.hasOwn(BASES,key))await openBase(key,q.has('pilar'));
  await gpu;
}
init();
