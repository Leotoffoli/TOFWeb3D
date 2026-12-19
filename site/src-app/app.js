import {bracket,bolts,offsets,grid,padX,padY} from './bracket.mjs';
import {rod,angles} from './rod.mjs';
import {bridge} from './bridge.mjs';
import {dtuCantilever,cantileverGrid,cantileverLoads,dtuMbb,mbbGrid,mbbLoads,dtuLbeam,lbeamGrid,lbeamLoads} from './dtu.mjs';
import {parseTopVoxel,topVoxelProblem,designTopVoxel,occupancyFrom} from './src/topvoxel.js';
import {SimpGPU} from './src/simp.js';
import {surfaceNets} from './src/malha.js';
import {Vista3D,quadroDe} from './vista3d.js';
const $=id=>document.getElementById(id),set=(id,t)=>$(id).textContent=t;
const fmt=(x,n=2)=>x.toLocaleString('pt-BR',{minimumFractionDigits:n,maximumFractionDigits:n});
const parts={
  ponte:{label:'Ponte em arco',title:'Configurar a ponte',volume:35,values:[24,48,72],defaultPos:48,labels:['Esquerda','Centro','Direita'],
    description:['à esquerda','no centro','à direita'],make:bridge,example:'exemplo',dims:[96,32,16],tag:'x',
    about:$('about').textContent},
  biela:{label:'Biela',title:'Configurar a biela',volume:40,values:angles,defaultPos:-30,labels:['Axial','Inclinada','Vertical'],
    description:['axial','inclinada a 30°','vertical'],make:rod,example:'biela',dims:[96,32,16],tag:'ang',
    about:'A biela tem 25.368 voxels em uma malha de 96 × 32 × 16. O furo maior está fixo. O furo menor recebe uma força unitária distribuída em parte da parede interna. Escolha tração axial, uma inclinação de 30° para baixo ou carga vertical para baixo. Os dois anéis são preservados. Este modelo simplificado não simula o contato com os pinos.'},
  suporte:{label:'Suporte em balanço',title:'Configurar o suporte',volume:35,values:offsets,defaultPos:24,labels:['Borda A','Centro','Borda B'],
    description:['na borda A','no centro da ponta','na borda B'],make:bracket,example:'suporte',dims:grid,tag:'z',
    about:'O suporte tem 48.870 voxels em uma malha de 64 × 48 × 48. As regiões em torno dos quatro furos ficam fixas na face traseira. A força vertical unitária atua em 25 nós da ponta. Desloque a carga do centro para uma das bordas para introduzir torção. A otimização preserva os anéis das fixações e a superfície de carga. O modelo não simula o contato ou a pré-carga dos parafusos.'},
  'dtu-cantilever':{label:'DTU · Cantilever',title:'Configurar o Cantilever (DTU)',volume:20,values:cantileverLoads,defaultPos:0,labels:['Base','Centro','Topo'],
    description:['na borda inferior (padrão DTU)','no centro da ponta','na borda superior'],make:dtuCantilever,example:'dtu-cantilever',dims:cantileverGrid,tag:'y',dtu:true,
    about:'Benchmark padrão do DTU TopOpt 3D (razão 2:1:1): malha de 64 × 32 × 32 (65.536 voxels) engastada em toda a face esquerda, com carga vertical unitária na extremidade direita. A faixa de aplicação da carga é preservada.'},
  'dtu-mbb':{label:'DTU · Viga MBB',title:'Configurar a Viga MBB (DTU)',volume:25,values:mbbLoads,defaultPos:32,labels:['Topo','Meio','Base'],
    description:['no topo do plano de simetria (padrão DTU)','no centro da face de simetria','na base da face de simetria'],make:dtuMbb,example:'dtu-mbb',dims:mbbGrid,tag:'y',dtu:true,
    about:'Benchmark MBB com simetria do DTU TopOpt 3D (razão 3:1): meia viga em malha de 96 × 32 × 16 (49.152 voxels), plano de simetria deslizante na face direita (ux = 0), apoio na borda inferior esquerda e carga vertical unitária na face de simetria.'},
  'dtu-lbeam':{label:'DTU · Viga em L',title:'Configurar a Viga em L (DTU)',volume:25,values:lbeamLoads,defaultPos:13,labels:['Topo','Centro','Base'],
    description:['no topo da ponta livre','no centro da ponta livre (padrão DTU)','na base da ponta livre'],make:dtuLbeam,example:'dtu-lbeam',dims:lbeamGrid,tag:'y',dtu:true,
    about:'Benchmark L-Beam do DTU TopOpt 3D (razão 4:4:1): 42.432 voxels ativos em malha de 64 × 64 × 16 com recorte vazio superior direito, topo do braço vertical engastado e carga vertical unitária na extremidade livre.'}
};
let part='ponte',lastDtu='dtu-cantilever',frame;
const current=()=>parts[part];
// Several load positions in one load case: each generator gives a unit resultant,
// so the loads of k positions are scaled by 1/k and the total stays unitary.
// Solid voxels and fixations do not depend on the position; passive sets are joined.
function combine(model,list){
  if(list.length===1)return model.make(list[0]);
  const parts=list.map(c=>model.make(c).split('\n')),k=list.length;
  const block=(lines,name)=>{
    const i=lines.findIndex(l=>l.startsWith(name+':'));
    return [i,+lines[i].split(':')[1]];
  };
  const first=parts[0],[pi]=block(first,'Passive elements');
  const passive=[...new Set(parts.flatMap(L=>{const [i,n]=block(L,'Passive elements');return L.slice(i+1,i+1+n)}))];
  const [fi,fn]=block(first,'Fixations');
  const loads=parts.flatMap(L=>{const [i,n]=block(L,'Loads');
    return L.slice(i+1,i+1+n).map(l=>{const [id,...f]=l.split(' ');return [id,...f.map(v=>+v/k)].join(' ')})});
  return [...first.slice(0,pi),'Passive elements: '+passive.length,...passive,
    ...first.slice(fi,fi+1+fn),'Loads: '+loads.length,...loads,''].join('\n');
}
const single=()=>part==='biela';
const rawPart=()=>combine(current(),centers);
const problem=(raw=rawPart())=>topVoxelProblem(parseTopVoxel(raw),{v0Active:+$('volume').value/100});
const buttonParts=[...document.querySelectorAll('[data-part]')];
const buttonDtu=[...document.querySelectorAll('[data-dtu]')];
const partURL=()=>location.origin+location.pathname+(part==='ponte'?'':'?peca='+part);
function preset(){
  centers=[current().defaultPos??current().values[1]];steps=30;$('volume').value=current().volume;
  choosePos();choose('steps','n',steps);
}
function switchPart(key){
  if(busy)return;
  if(key==='dtu')key=lastDtu;
  if(!Object.hasOwn(parts,key))return;
  part=key;
  const model=current(),isRod=part==='biela',isDtu=!!model.dtu;
  if(isDtu)lastDtu=part;
  for(const btn of buttonParts)btn.setAttribute('aria-pressed',isDtu?btn.dataset.part==='dtu':btn.dataset.part===part);
  $('dtu-parts').hidden=!isDtu;
  for(const btn of buttonDtu)btn.setAttribute('aria-pressed',btn.dataset.dtu===part);
  set('name',model.label);set('about',model.about);
  set('direction',isRod?'Direção da carga':part==='suporte'?'Carga na ponta':isDtu?'Posição vertical da carga':'Posição da carga');
  set('symbol',part==='suporte'?'●':'▲');
  $('scene').classList.toggle('bracket',part==='suporte');
  $('scene').classList.toggle('tall',part==='dtu-lbeam');
  set('support',(isRod||part==='dtu-cantilever'||part==='dtu-lbeam')?'Apoio':'Apoios');
  Array.from($('position').children).forEach((btn,i)=>{
    btn.dataset.pos=model.values[i];btn.textContent=model.labels[i];
  });
  preset();
  const input=mesh(problem().type.map(t=>+!!t));
  frame=quadroDe(input);
  views[0].malha(input,frame,[.43,.58,.71]);
  clear();resize();
  document.title='TOFWeb3D · '+model.label;
}
for(const btn of buttonParts)btn.onclick=()=>{
  const target=btn.dataset.part==='dtu'?lastDtu:btn.dataset.part;
  if(target!==part&&!busy){
    switchPart(target);history.replaceState(null,'',partURL());
  }
};
for(const btn of buttonDtu)btn.onclick=()=>{
  if(btn.dataset.dtu!==part&&!busy){
    switchPart(btn.dataset.dtu);history.replaceState(null,'',partURL());
  }
};
const mesh=occ=>surfaceNets(current().dims??[96,32,16],occ,{blur:1});
let centers=[48],steps=30,device,fail='',busy=false,stop=false,file='',views=[],demo=false;

function markers(){
  if(!views[0]?.project)return;
  const project=views[0].project;
  const pin=(id,[x,y],angle=0)=>$(id).setAttribute('transform','translate('+x+' '+y+') rotate('+angle+')');
  $('left').style.display=part==='suporte'?'none':'';
  $('right').style.display=(part==='ponte'||part==='dtu-mbb')?'':'none';
  $('mounts').style.display=part==='suporte'?'':'none';
  // One red arrow per selected load position; extra arrows are clones of #load.
  const arrows=[$('load'),...document.querySelectorAll('.load-extra')];
  while(arrows.length<centers.length){
    const g=$('load').cloneNode(true);g.removeAttribute('id');g.classList.add('load-extra');
    $('load').after(g);arrows.push(g);
  }
  arrows.forEach((g,i)=>{g.style.display=i<centers.length?'':'none';g.style.visibility='visible'});
  const loadPin=(i,[x,y],angle=0)=>arrows[i].setAttribute('transform','translate('+x+' '+y+') rotate('+angle+')');
  centers.forEach((center,i)=>{
    if(part==='suporte')loadPin(i,project(padX,padY,center));
    else if(part==='biela'){
      const a=center*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
      const [x,y]=project(85,16,8),tip=project(85+5.5*dx,16+5.5*dy,8);
      loadPin(i,tip,Math.atan2(tip[1]-y,tip[0]-x)*180/Math.PI-90);
      arrows[i].style.visibility=Math.hypot(tip[1]-y,tip[0]-x)<1?'hidden':'visible';
    }
    else if(part==='dtu-cantilever')loadPin(i,project(64,center,16));
    else if(part==='dtu-mbb')loadPin(i,project(95,center,8));
    else if(part==='dtu-lbeam')loadPin(i,project(64,center,8));
    else loadPin(i,project(center,32,8));
  });
  if(part==='suporte')bolts.forEach(([y,z],i)=>pin('bolt'+i,project(0,y,z)));
  else if(part==='biela')pin('left',project(16,7,8));
  else if(part==='dtu-cantilever')pin('left',project(0,16,16),90);
  else if(part==='dtu-mbb'){pin('left',project(1,0,8));pin('right',project(96,16,8),-90)}
  else if(part==='dtu-lbeam')pin('left',project(13,64,8),180);
  else {pin('left',project(5,0,8));pin('right',project(91,0,8))}
}
function orbit(az,el,dist){views.forEach(v=>v.angulos(az,el,dist));markers()}
function home(front=false){
  const aspect=$('scene').clientWidth/$('scene').clientHeight;
  if(part==='suporte')return orbit(front?0:.72,front?0:.37,Math.max(front?2.32:2.87,3.46/aspect));
  if(part==='dtu-cantilever')return orbit(front?0:-.52,front?0:.34,Math.max(front?2.15:2.55,3.5/aspect));
  if(part==='dtu-lbeam')return orbit(front?0:-.46,front?0:.30,Math.max(front?2.35:2.75,3.3/aspect));
  orbit(front?0:-.42,front?0:.31,Math.max(front?1.95:2.18,3.65/aspect));
}
function resize(){
  const r=Math.min(devicePixelRatio,2);
  for(const v of views){v.cv.width=Math.round($('scene').clientWidth*r);v.cv.height=Math.round($('scene').clientHeight*r)}
  home()
}
function select(mode){
  for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',+b.dataset.view===mode);
  const p=mode===2?+$('split').value:mode===1?0:100;
  $('a').style.clipPath='inset(0 '+(100-p)+'% 0 0)';
  $('b').style.clipPath='inset(0 0 0 '+p+'%)';
  $('line').style.left=p+'%';
  $('line').hidden=$('split').hidden=mode!==2;
  $('b').hidden=mode===0;
  set('hint',mode===2?'Arraste a barra para comparar e a peça para girar.':'Arraste a peça para girar.');
}
$('split').oninput=()=>select(2);
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>select(+b.dataset.view);
$('reset').onclick=()=>home();
$('front').onclick=()=>home(true);
for(const [id,f] of [['plus',.84],['minus',1.19]])$(id).onclick=()=>{
  const v=views[0];if(v)orbit(v.az,v.el,Math.min(6,Math.max(1.25,v.dist*f)));
};
$('markers').onclick=()=>{
  const on=$('markers').getAttribute('aria-pressed')!=='true';
  $('markers').setAttribute('aria-pressed',on);$('arrows').style.display=on?'':'none';
};
function choose(id,key,x){for(const b of $(id).children)b.setAttribute('aria-pressed',+b.dataset[key]===x)}
function choosePos(){
  for(const b of $('position').children)b.setAttribute('aria-pressed',centers.includes(+b.dataset.pos));
  set('loadnote',single()?'Uma direção por vez.':centers.length>1
    ?centers.length+' cargas no mesmo carregamento. A força total unitária é dividida igualmente entre elas.'
    :'Toque em outra posição para somar uma segunda ou terceira carga.');
}
let paused=null;
function release(){
  paused?.opt.destroy();
  paused=null;
  $('extend').hidden=true;
}
const nextBudget=()=>Array.from($('steps').children,b=>+b.dataset.n).find(n=>n>steps);
function lock(active){
  const more=nextBudget();
  $('extend').hidden=active||!paused||!more||!device;
  if(more)set('extend','Continuar até '+more+' etapas');
  busy=active;
  for(const b of buttonParts)b.disabled=active;
  for(const b of buttonDtu)b.disabled=active;
  $('controls').disabled=active||!device;
  $('controls').hidden=active||!!file||!device;
  $('demo').disabled=active;
  $('demo').hidden=active||demo;
  $('demo').style.background=!device?'#e4f2fc':'';
  $('run').disabled=!active&&!device&&!file;
  $('run').classList.toggle('stop',active);
  set('run',active?'Interromper':file?'Alterar parâmetros':'Otimizar neste aparelho');
  $('run').hidden=!device&&!file&&!active;
  set('title',active?'Otimizando…':file?'Resultado da otimização':current().title);
}
function clear(){
  release();
  file='';demo=false;select(0);
  $('compare').hidden=$('result').hidden=$('save').hidden=true;
  set('amount',$('volume').value+'%');set('warning','');
  set('status',device?'O cálculo usa a GPU deste dispositivo.':fail||'Verificando suporte a WebGPU…');
  lock(false);markers();
}
$('volume').oninput=clear;
for(const b of $('position').children)b.onclick=()=>{
  if(busy)return;
  const c=+b.dataset.pos,values=current().values;
  if(single())centers=[c];
  else if(centers.includes(c)){if(centers.length>1)centers=centers.filter(x=>x!==c)}
  else centers=values.filter(x=>x===c||centers.includes(x));
  choosePos();clear();
};
for(const b of $('steps').children)b.onclick=()=>{steps=+b.dataset.n;choose('steps','n',steps);clear()};
function paint(occ){
  $('b').hidden=false;
  views[1].malha(mesh(occ),frame,[.095,.45,.825]);
  select(1);
}
function metrics(hist,time,misses,change){
  $('deltaRow').hidden=!Number.isFinite(change);
  if(Number.isFinite(change))set('delta',change>0&&change<.00005?'< 0,0001':fmt(change,4));
  $('result').hidden=false;
  $('result').querySelector('progress').value=hist.length/steps;
  set('removed',hist.length?100-+$('volume').value+'%':'–');
  set('elapsed',fmt(time,1)+' s');set('count',hist.length+' / '+steps);
  set('last',hist.length?fmt(hist.at(-1),4):'–');
  const max=Math.max(...hist,1e-9);
  $('curve').setAttribute('points',hist.map((x,i)=>[1+298*i/(steps-1),61-57*x/max].join(',')).join(' '));
  set('warning',misses?'Tolerância do equilíbrio não atingida em '+misses+' etapa(s). Resultado para inspeção.':'');
}
function display(text,p){
  const tv=parseTopVoxel(text);
  if(tv.solid.length!==Math.round(p.nAct*+$('volume').value/100))throw Error('Volume inconsistente.');
  paint(occupancyFrom(p,tv));file=text;
  $('save').hidden=$('compare').hidden=false;$('split').value=50;
  set('status',(demo?'Exemplo salvo no Mac · ':'Calculado neste aparelho · ')+tv.solid.length.toLocaleString('pt-BR')+' de '+p.nAct.toLocaleString('pt-BR')+' voxels mantidos · '+(centers.length>1?centers.length+' cargas: ':'carga ')+centers.map(c=>current().description[current().values.indexOf(c)]).join(' e ')+'.');
}
function fallback(msg){
  release();
  device=null;fail=msg;set('gpu','Modo exemplo');$('gpu').className='';
  if(!busy&&!file){clear();$('demo').disabled=false}
}
async function run(resume=false){
  if(busy){stop=true;set('run','Interrompendo…');return}
  if(!resume&&file){clear();return}
  if(!device||(resume&&(!paused||!nextBudget())))return;
  const prior=paused;
  paused=null;
  if(resume){
    steps=nextBudget();choose('steps','n',steps);
    file='';$('compare').hidden=$('save').hidden=true;
    select(1);
  }else clear();
  lock(true);stop=false;window.scrollTo(0,0);
  const raw=prior?.raw??rawPart(),p=prior?.p??problem(raw),hist=prior?.hist??[];
  let opt=prior?.opt,misses=prior?.misses??0,change=prior?.change;
  const t=performance.now(),clock=()=>(prior?.elapsed??0)+(performance.now()-t)/1000;
  try{
    metrics(hist,clock(),misses,change);
    set('status',resume?'Retomando na etapa '+(hist.length+1)+'…':'Preparando o cálculo na GPU…');
    await new Promise(r=>setTimeout(r,40));
    opt??=new SimpGPU(device,p,{check:2});
    for(let i=hist.length+1;i<=steps&&!stop;i++){
      const r=await opt.step({tol:1e-3,maxit:300});
      if(fail)throw Error(fail);
      if(stop)break;
      if(!(r.c>0&&[r.c,r.relres,r.change].every(Number.isFinite)))throw Error('O cálculo retornou valores inválidos.');
      hist.push(r.c);change=r.change;
      if(r.relres>1e-3)misses++;
      set('status','Etapa '+i+' de '+steps+' · prévia a cada 5 etapas');
      if(i%5===0){
        const xp=await opt.readX('xPhys');
        if(stop)break;
        if(fail||!xp.every(Number.isFinite))throw Error(fail||'Densidades inválidas.');
        const text=designTopVoxel(raw,p,xp);
        if(i===steps)display(text,p);
        else paint(occupancyFrom(p,parseTopVoxel(text)));
      }
      metrics(hist,clock(),misses,change);
    }
    if(stop){clear();set('status','Cálculo interrompido. Você pode recomeçar.')}
    else if(file&&nextBudget()&&device){
      paused={opt,raw,p,hist,misses,change,elapsed:clock()};
    }
  }catch(e){clear();set('status','Não foi possível concluir. '+(fail||e.message)+' Use o exemplo salvo.')}
  finally{if(!paused)opt?.destroy();lock(false)}
}
$('run').onclick=()=>run();
$('extend').onclick=()=>run(true);
$('demo').onclick=async()=>{
  if(busy)return;
  preset();
  clear();demo=true;lock(true);window.scrollTo(0,0);$('run').hidden=true;set('status','Abrindo o exemplo salvo…');
  try{
    const [raw,h]=await Promise.all([fetch('./'+current().example+'.txt').then(r=>r.text()),fetch('./'+current().example+'.json').then(r=>r.json())]);
    display(raw,problem());metrics(h.hist,h.time,h.misses);set('warning','Tempos do Apple M4 com Node.js e Dawn. O exemplo não executa um cálculo neste aparelho.');
  }catch(e){clear();set('status','Falha ao carregar o exemplo. Recarregue a página.')}
  finally{lock(false);if(!device&&file)$('run').hidden=true}
};
$('save').onclick=()=>{
  if(!file||busy)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([file],{type:'text/plain'}));
  a.download='TOFWeb3D-'+part+'-'+$('volume').value+'pct-'+current().tag+centers.join('+')+'-'+steps+(demo?'-exemplo':'')+'.TopVoxel';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
$('share').onclick=async()=>{
  const url=partURL();
  try{
    if(navigator.share)return await navigator.share({title:document.title,url});
    await navigator.clipboard.writeText(url);set('notice','Link copiado');$('notice').hidden=false;setTimeout(()=>$('notice').hidden=true,2200);
  }catch(e){if(e.name!=='AbortError')prompt('Copie o link',url)}
};
async function init(){
  try{
    views=['a','b'].map(id=>new Vista3D($(id)));
    views.forEach((v,i)=>v.onOrbit=(az,el)=>{views[1-i].angulos(az,el,v.dist);markers()});
    const key=new URLSearchParams(location.search).get('peca');
    switchPart(key==='dtu'||Object.hasOwn(parts,key)?key:'ponte');
    window.addEventListener('resize',resize);
  }catch(e){$('no3d').hidden=false;$('arrows').style.display='none';set('gpu','Sem WebGL 2');set('status','Abra no Safari ou Chrome com WebGL 2.');return}
  lock(true);$('run').hidden=true;set('title',current().title);
  try{
    const ad=await navigator.gpu?.requestAdapter({powerPreference:'low-power'});
    if(!ad)throw Error('WebGPU indisponível');
    device=await ad.requestDevice();
    device.lost.then(()=>fallback('Conexão com a GPU perdida. Recarregue a página ou veja o exemplo.'));
    device.addEventListener('uncapturederror',e=>{console.error(e.error);fallback('Falha na GPU. Recarregue ou veja o exemplo.')});
    set('hardware',[ad.info?.vendor,ad.info?.architecture].filter(Boolean).join(' · ')||'GPU não identificada');
    set('gpu','WebGPU ativo');$('gpu').className='ok';clear();
  }catch(e){busy=false;fallback('WebGPU indisponível. Abra no Safari ou Chrome atualizado ou veja o exemplo salvo.')}
}
init();
