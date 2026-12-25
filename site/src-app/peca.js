// "Your part" page: reads an STL file, lets the user mark supports, loads and preserved
// regions on the surface, and optimizes the part on the local GPU.
import {readStl,weld,analyse,patches,faceOf,pick,displayMesh,writeStl} from './src/stl.js';
import {FILE_AXES,makeGrid,toVoxelMesh,voxelize,cover,around,wholePlane,buildProblem,binaryDesign,checkDesign,memory} from './src/voxel.js';
import {parseTopVoxel,topVoxelProblem,designTopVoxel,occupancyFrom} from './src/topvoxel.js';
import {SimpGPU} from './src/simp.js';
import {surfaceNets} from './src/malha.js';
import {Vista3D} from './vista3d.js';
import {BASES,baseStl} from './bases.js';

const $=id=>document.getElementById(id),set=(id,t)=>$(id).textContent=t;
const I18N={
  en:{
    locale:'en-US',pageTitle:'TOFWeb3D · Your part',tab_ponte:'Bridge',tab_biela:'Conrod',tab_suporte:'Bracket',tab_sua:'Your part',
    recenter:'Recenter',views:['Original','Compare','Optimized'],loads:'Loads',supports:'Supports',yours:'Your part',
    emptyTitle:'Drop an STL file here',emptyText:'or use the buttons on the panel. The file stays on this device.',
    s1:'1 · Part',open:'Open STL file',sample:'Try a sample',s2:'2 · Level of detail',s3:'3 · Mark on the part',s4:'4 · Optimization',
    support:'Support',load:'Load',keep:'Preserve',face:'Whole face',area:'Round area',brush:'Radius',
    vol:'Material to keep',skin:'Keep a two-voxel layer of material at supports and loads',steps:'Optimization steps',
    rem:'Removed',time:'Time',cnt:'Steps',cmp:'Filtered compliance',dx:'Max change (Δx)',saveStl:'Download STL',saveTv:'Download TopVoxel',
    aboutSum:'How it works and limits',lic:'Rights & usage',logout:'Lock / Sign out',copy:'© 2026 Pedrini, Andrade & Ferro · All rights reserved.',
    about1:'The part is converted to cubic voxels on this device. A voxel is solid when its center lies inside the surface, so walls thinner than a voxel can disappear.',
    about2:'Supports hold the marked surface in all directions. Each load is spread evenly over its surface. All loads act together, as one load case, and only their proportions change the design.',
    about3:'The method maximizes stiffness for a given amount of material (SIMP, one linear elastic material). It does not calculate stress, fatigue, buckling or safety factors. Check the part with your own analysis before using it.',
    about4:'The STL result has the position and unit of the original file. Its surface is lightly smoothed, and holes follow the voxel size. Rebuild precise fits in your CAD.',
    titleSet:'Configure your part',titleOpt:'Optimizing…',titleRes:'Optimization result',
    run:'Optimize on this device',stop:'Stop',stopping:'Stopping…',change:'Change parameters',extend:n=>'Continue to '+n+' steps',
    gpuOk:'WebGPU active',gpuNo:'No WebGPU',gpuNoGL:'No WebGL 2',themeTitle:'Toggle night mode',themeBtn:'Night',langBtn:'PT',langTitle:'Mudar para Português',
    hintSet:'Drag to rotate. Tap a surface to mark it. Drag a mark to move it.',
    infoBase:s=>'Ready-made part · '+s+' voxels',bases:{ponte:'Arch bridge',biela:'Connecting rod',suporte:'Cantilever bracket','dtu-cantilever':'DTU · Cantilever','dtu-mbb':'DTU · MBB beam','dtu-lbeam':'DTU · L-beam'},hint:'Drag to rotate the part.',hintCmp:'Drag the slider to compare and the part to rotate.',
    info:(t,s)=>t+' triangles · '+s+' (file units)',
    wOpen:n=>'The mesh has '+n+' open or inconsistent edges. The inside was estimated from three directions: check the shape.',
    wVol:p=>'The voxels differ from the volume of the mesh by '+p+'%. Try more detail; overlapping bodies also cause this.',
    grid:(n,h,g)=>n+' voxels of '+h+' · about '+g+' of GPU memory',
    wGpu:'This level of detail needs more memory than this browser allows on this GPU. Choose a lower one.',
    note:{sup:'Tap where the part is held.',load:'Tap where the force acts, then choose its direction.',keep:'Tap a surface whose material must stay, such as a bore or a mounting pad.'},
    kind:{flat:'flat face',curved:'curved face',area:'round area'},remove:'Remove',dirLbl:'Direction',magLbl:'Relative intensity of the load',
    dirs:{in:'Push the face','out':'Pull the face','-Z':'Down (−Z)','+Z':'Up (+Z)','-X':'−X','+X':'+X','-Y':'−Y','+Y':'+Y'},
    stOpen:'Open an STL file to begin.',stRead:'Reading the file…',stGrid:'Building the voxels…',stNeedSup:'Mark at least one support.',stNeedLoad:'Mark at least one load.',
    stReady:'Ready. The calculation uses this device’s GPU.',stNoGPU:'WebGPU is unavailable. Use an updated Chrome, Edge or Safari.',stLost:'The connection with the GPU was lost. Reload the page and try a lower level of detail.',
    stNoGL:'Open in a browser with WebGL 2.',stPrep:'Preparing the solver…',stResume:n=>'Resuming at step '+n+'…',stStep:(i,n,k)=>'Step '+i+' of '+n+' · preview every '+k+' steps',stStop:'Optimization stopped. You can restart.',stFail:m=>'Could not finish. '+m,
    stDone:(a,b)=>'Computed on this device · '+a+' of '+b+' voxels kept.',
    err:{empty:'The file is empty.',format:'This is not a valid STL file.',large:'The mesh has more than 1 million triangles. Export it with less detail.',flat:'The mesh has no volume.',void:'No voxel fits inside this part. Check whether the mesh is closed, or use more detail.',
      nosupport:'Mark at least one support.',noload:'Mark at least one load.',loose:'A load is on a body that has no support.',overlap:'A load lies on a support. Mark them on different surfaces.',nan:'The solver returned invalid values.'},
    errMark:'No voxel was found under this surface. Use more detail or a larger area.',
    errKeep:(p,v)=>'Preserved regions already use '+p+'% of the part. Keep at least '+v+'% of the material or preserve less.',
    dropped:n=>n+' voxels of bodies without a support were left out.',
    ckSolve:'Equilibrium solved within the tolerance in every step.',ckSolveBad:n=>'Equilibrium missed the tolerance in '+n+' step(s). Treat the result as a draft.',
    ckLink:'Every load is joined to a support by material.',ckLinkBad:p=>p+'% of the loaded points are not joined to a support. Keep more material.',
    ckLoose:'There is no loose material.',ckLooseBad:n=>n+' voxels are loose. Remove them before printing.',
    ckMove:'The design was almost steady at the last step.',ckMoveBad:'Part of the design was still changing at the last step. More steps can refine it.'
  },
  pt:{
    locale:'pt-BR',pageTitle:'TOFWeb3D · Sua peça',tab_ponte:'Ponte',tab_biela:'Biela',tab_suporte:'Suporte',tab_sua:'Sua peça',
    recenter:'Recentrar',views:['Original','Comparar','Otimizada'],loads:'Cargas',supports:'Apoios',yours:'Sua peça',
    emptyTitle:'Solte um arquivo STL aqui',emptyText:'ou use os botões do painel. O arquivo não sai deste aparelho.',
    s1:'1 · Peça',open:'Abrir arquivo STL',sample:'Usar exemplo',s2:'2 · Nível de detalhe',s3:'3 · Marcar na peça',s4:'4 · Otimização',
    support:'Apoio',load:'Carga',keep:'Preservar',face:'Face inteira',area:'Área redonda',brush:'Raio',
    vol:'Material a manter',skin:'Manter uma camada de dois voxels de material nos apoios e nas cargas',steps:'Etapas de otimização',
    rem:'Removido',time:'Tempo',cnt:'Etapas',cmp:'Flexibilidade filtrada',dx:'Variação máxima (Δx)',saveStl:'Baixar STL',saveTv:'Baixar TopVoxel',
    aboutSum:'Como funciona e limites',lic:'Direitos e uso',logout:'Bloquear / Sair',copy:'© 2026 Pedrini, Andrade & Ferro · Todos os direitos reservados.',
    about1:'A peça é convertida em voxels cúbicos neste aparelho. Um voxel é sólido quando o seu centro está dentro da superfície; por isso, paredes mais finas que um voxel podem sumir.',
    about2:'Os apoios prendem a superfície marcada em todas as direções. Cada carga é distribuída por igual na sua superfície. Todas as cargas atuam juntas, como um único caso, e só a proporção entre elas muda o resultado.',
    about3:'O método busca a maior rigidez para uma dada quantidade de material (SIMP, um material elástico linear). Ele não calcula tensão, fadiga, flambagem nem coeficiente de segurança. Verifique a peça com a sua própria análise antes de usar.',
    about4:'O STL do resultado tem a posição e a unidade do arquivo original. A superfície é levemente suavizada e os furos seguem o tamanho do voxel. Refaça os ajustes precisos no seu CAD.',
    titleSet:'Configurar a sua peça',titleOpt:'Otimizando…',titleRes:'Resultado da otimização',
    run:'Otimizar neste aparelho',stop:'Interromper',stopping:'Interrompendo…',change:'Alterar parâmetros',extend:n=>'Continuar até '+n+' etapas',
    gpuOk:'WebGPU ativo',gpuNo:'Sem WebGPU',gpuNoGL:'Sem WebGL 2',themeTitle:'Alternar modo escuro',themeBtn:'Night',langBtn:'EN',langTitle:'Switch to English',
    hintSet:'Arraste para girar. Toque para marcar. Arraste uma marca para mudar o lugar.',
    infoBase:s=>'Peça pronta · '+s+' voxels',bases:{ponte:'Ponte em arco',biela:'Biela',suporte:'Suporte em balanço','dtu-cantilever':'DTU · Cantilever','dtu-mbb':'DTU · Viga MBB','dtu-lbeam':'DTU · Viga em L'},hint:'Arraste a peça para girar.',hintCmp:'Arraste a barra para comparar e a peça para girar.',
    info:(t,s)=>t+' triângulos · '+s+' (unidade do arquivo)',
    wOpen:n=>'A malha tem '+n+' arestas abertas ou inconsistentes. O interior foi estimado por três direções: confira a forma.',
    wVol:p=>'Os voxels diferem do volume da malha em '+p+'%. Use mais detalhe; corpos sobrepostos também causam isso.',
    grid:(n,h,g)=>n+' voxels de '+h+' · cerca de '+g+' de memória da GPU',
    wGpu:'Este nível de detalhe pede mais memória do que o navegador permite nesta GPU. Escolha um menor.',
    note:{sup:'Toque onde a peça fica presa.',load:'Toque onde a força atua e depois escolha a direção.',keep:'Toque em uma superfície cujo material deve ficar, como um furo ou uma base de fixação.'},
    kind:{flat:'face plana',curved:'face curva',area:'área redonda'},remove:'Remover',dirLbl:'Direção',magLbl:'Intensidade relativa da carga',
    dirs:{in:'Empurra a face','out':'Puxa a face','-Z':'Para baixo (−Z)','+Z':'Para cima (+Z)','-X':'−X','+X':'+X','-Y':'−Y','+Y':'+Y'},
    stOpen:'Abra um arquivo STL para começar.',stRead:'Lendo o arquivo…',stGrid:'Montando os voxels…',stNeedSup:'Marque pelo menos um apoio.',stNeedLoad:'Marque pelo menos uma carga.',
    stReady:'Pronto. O cálculo usa a GPU deste aparelho.',stNoGPU:'WebGPU indisponível. Use o Chrome, o Edge ou o Safari atualizado.',stLost:'A conexão com a GPU foi perdida. Recarregue a página e tente um nível de detalhe menor.',
    stNoGL:'Abra em um navegador com WebGL 2.',stPrep:'Preparando o cálculo…',stResume:n=>'Retomando na etapa '+n+'…',stStep:(i,n,k)=>'Etapa '+i+' de '+n+' · prévia a cada '+k+' etapas',stStop:'Cálculo interrompido. Você pode recomeçar.',stFail:m=>'Não foi possível concluir. '+m,
    stDone:(a,b)=>'Calculado neste aparelho · '+a+' de '+b+' voxels mantidos.',
    err:{empty:'O arquivo está vazio.',format:'Este arquivo não é um STL válido.',large:'A malha tem mais de 1 milhão de triângulos. Exporte com menos detalhe.',flat:'A malha não tem volume.',void:'Nenhum voxel coube dentro da peça. Confira se a malha está fechada ou use mais detalhe.',
      nosupport:'Marque pelo menos um apoio.',noload:'Marque pelo menos uma carga.',loose:'Há uma carga em um corpo sem apoio.',overlap:'Há uma carga em cima de um apoio. Marque em superfícies diferentes.',nan:'O cálculo retornou valores inválidos.'},
    errMark:'Nenhum voxel foi encontrado sob esta superfície. Use mais detalhe ou uma área maior.',
    errKeep:(p,v)=>'As regiões preservadas já usam '+p+'% da peça. Mantenha pelo menos '+v+'% do material ou preserve menos.',
    dropped:n=>n+' voxels de corpos sem apoio ficaram de fora.',
    ckSolve:'Equilíbrio resolvido dentro da tolerância em todas as etapas.',ckSolveBad:n=>'O equilíbrio não atingiu a tolerância em '+n+' etapa(s). Trate o resultado como rascunho.',
    ckLink:'Todas as cargas estão ligadas a um apoio por material.',ckLinkBad:p=>p+'% dos pontos com carga não estão ligados a um apoio. Mantenha mais material.',
    ckLoose:'Não há material solto.',ckLooseBad:n=>n+' voxels estão soltos. Remova-os antes de imprimir.',
    ckMove:'O projeto estava quase estável na última etapa.',ckMoveBad:'Parte do projeto ainda mudava na última etapa. Mais etapas podem refinar o resultado.'
  }
};
let lang='en';
try{const s=localStorage.getItem('tof_lang');if(s==='pt'||s==='en')lang=s}catch{}
const L=()=>I18N[lang];
const fmt=(x,n=2)=>x.toLocaleString(L().locale,{minimumFractionDigits:n,maximumFractionDigits:n});
const fmtInt=x=>x.toLocaleString(L().locale);
const fmtSize=x=>x.toLocaleString(L().locale,{maximumSignificantDigits:4});
const fmtMem=b=>b<1e9?fmtInt(Math.ceil(b/1e6))+' MB':fmt(b/1e9,1)+' GB';
const message=e=>L().err[e.message]??e.message;

const isDark=()=>document.documentElement.dataset.theme==='dark';
const origColor=()=>isDark()?[.50,.66,.80]:[.43,.58,.71],optColor=()=>isDark()?[.24,.62,.97]:[.095,.45,.825];
const TINTS=[[.0,.56,.46],[.86,.27,.18],[.93,.62,.10]],DOT={sup:'#007d6b',load:'#d64834',keep:'#d9921a'},LABEL={sup:2,load:3,keep:4};

let views=[],frame,viewMode=0,device,fail='';
let body=null;          // welded file mesh, analysis, patches and name
let grid=null,vox=null; // grid, and voxel-space mesh, normals, occupancy
let regions=[],nextId=1,sel=null,drag=null,tool='sup',mode='face',res=64,steps=30;
let busy=false,stop=false,done=null,paused=null;

// ---- texts and theme
function applyLang(){
  const t=L();document.documentElement.lang=t.locale;document.title=t.pageTitle;
  for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t[el.dataset.i18n];
  document.querySelectorAll('[data-view]').forEach(b=>{b.textContent=t.views[[0,2,1][+b.dataset.view]]});
  $('theme').title=t.themeTitle;$('theme').querySelector('span').textContent=t.themeBtn;
  set('lang',t.langBtn);$('lang').title=t.langTitle;
  if(device)set('gpu',t.gpuOk);else if(fail)set('gpu',t.gpuNo);
  set('name',body?.base?t.bases[body.base]:body?.name||t.yours);
  describe();listRegions();lock(busy);select(viewMode);
  if(done){showChecks();set('status',t.stDone(fmtInt(done.kept),fmtInt(done.p.nAct)))}
}
$('lang').onclick=()=>{lang=lang==='en'?'pt':'en';try{localStorage.setItem('tof_lang',lang)}catch{}applyLang()};
function applyTheme(dark,save=true){
  if(dark)document.documentElement.dataset.theme='dark';else delete document.documentElement.dataset.theme;
  $('theme').setAttribute('aria-pressed',String(dark));$('theme-color').content=dark?'#101c29':'#f5f9fc';
  if(save){try{localStorage.setItem('tof_theme',dark?'dark':'light')}catch{}}
  if(views[0]){views[0].cor=origColor();views[0].desenha()}
  if(views[1]){views[1].cor=optColor();views[1].desenha()}
}
$('theme').onclick=()=>applyTheme(!isDark());

// ---- part
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function openPart(read,name,base=null){
  if(busy)return;
  lock(true);$('run').hidden=true;set('status',L().stRead);await wait(30);
  let err='';
  try{
    const m=weld(readStl(await read()));let a=analyse(m);
    if(a.volume<0){for(let i=0;i<m.T.length;i+=3)[m.T[i+1],m.T[i+2]]=[m.T[i+2],m.T[i+1]];a=analyse(m)}
    const next={m,a,seg:patches(m,a),name,base:base?.key,box:base?.box},g=voxels(next,base?.res??res); // throws before replacing the current part
    release();body=next;regions=[];sel=null;if(base){res=base.res;choose('res','r',res)}useGrid(g);
    for(const el of document.querySelectorAll('[data-tab]'))el.dataset.tab===(base?BASES[base.key].tab:'sua')?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current');
    history.replaceState(null,'',base?location.search:location.pathname);
    $('empty').hidden=true;$('setup').hidden=false;set('name',base?L().bases[base.key]:name);
    clear();home();
  }catch(e){err=message(e)}
  lock(false);if(err)alertStatus(err);
  return !err;
}
const alertStatus=t=>{set('status',t);$('status').classList.add('warn')};
function voxels(b,r){
  const g=makeGrid(b.m.V,r,b.box),w=toVoxelMesh(b.m,g),occ=voxelize(w,g.dims,b.a.open===0);
  let n=0;for(const v of occ)n+=v;
  if(!n)throw Error('void');
  const N=new Float64Array(b.a.N.length);
  for(let i=0;i<N.length;i+=3){N[i]=b.a.N[i];N[i+1]=b.a.N[i+2];N[i+2]=-b.a.N[i+1]}
  return {grid:g,vox:{w,N,occ,n,A:b.a.A}};
}
function useGrid(g){
  ({grid,vox}=g);frame=[[0,0,0],[...grid.dims]];
  for(const r of regions)r.cov=coverOf(r);
  regions=regions.filter(r=>r.cov.nodes.size);
  views[0].malha(displayMesh(vox.w,{N:vox.N,A:vox.A}),frame,origColor());
  describe();listRegions();paintMarks();
}
const padded=()=>{const [nx,ny,nz]=grid.dims.map(n=>Math.max(16,Math.ceil(n/16)*16));return {nx,ny,nz}};
const fits=()=>!device||memory(padded()).largest<=Math.min(device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize);
function describe(){
  if(!body)return;
  const t=L(),dev=Math.abs(vox.n*grid.h**3/Math.abs(body.a.volume)-1)*100;
  set('partinfo',body.base?t.infoBase(grid.size.map(fmtSize).join(' × ')):t.info(fmtInt(body.m.T.length/3),grid.size.map(fmtSize).join(' × ')));
  set('partwarn',body.a.open?t.wOpen(fmtInt(body.a.open)):'');
  set('gridinfo',t.grid(fmtInt(vox.n),fmtSize(grid.h),fmtMem(memory(padded()).total)));
  set('gridwarn',fits()?dev>10?t.wVol(fmtInt(Math.round(dev))):'':t.wGpu);
  showRadius();
}
$('open').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)openPart(()=>f.arrayBuffer(),f.name.replace(/\.stl$/i,''))};
$('scene').ondragover=e=>{e.preventDefault();$('scene').classList.toggle('drop',!busy)};
$('scene').ondragleave=()=>$('scene').classList.remove('drop');
$('scene').ondrop=e=>{e.preventDefault();$('scene').classList.remove('drop');const f=e.dataTransfer.files[0];if(f)openPart(()=>f.arrayBuffer(),f.name.replace(/\.stl$/i,''))};
$('sample').onclick=async()=>{
  const ok=await openPart(async()=>{const r=await fetch('./exemplo-balancim.stl');if(!r.ok)throw Error('format');return r.arrayBuffer()},lang==='pt'?'Exemplo: balancim':'Sample: bell crank');
  if(!ok)return;
  // the pivot bore is held; the other two bores receive the loads
  for(const [type,o,dir] of [['sup',[28,12,30]],['load',[142,12,24],'-Z'],['load',[40,12,104],'-X']]){
    const hit=pick(vox.w,grid.toVoxel(o),[1,0,0]);if(hit)addRegion(type,'face',hit,{dir});
  }
  sel=null;clear();
};
async function openBase(key,mid){
  const b=BASES[key],base={key};
  if(!await openPart(async()=>{const s=baseStl(key,mid);base.box=s.box;base.res=s.res;return s.stl},key,base))return;
  for(const m of b.marks(mid)){const hit=pick(vox.w,m.o,m.d);if(hit)addRegion(m.type,m.how,hit,m)}
  tool='load';mode='area';choose('tool','tool',tool);choose('mode','mode',mode);sel=null;marked();clear();
}

// ---- marks
const longest=()=>Math.max(...grid.size),radius=()=>+$('brush').value/100*longest(),current=()=>regions.find(r=>r.id===sel&&r.center);
function coverOf(r){
  if(!r.center){const c=cover(r,vox.w,vox.N,vox.occ,grid.dims);return body.base&&r.flat?wholePlane(c,vox.occ,grid.dims):c}
  const center=grid.toVoxel(r.center),q=r.radius/grid.h;
  return cover({tris:around(center,q,r.n,vox.w,vox.N),center,radius:q},vox.w,vox.N,vox.occ,grid.dims);
}
const normalAt=t=>[0,1,2].map(c=>vox.N[3*t+c]);
function addRegion(type,how,hit,{dir,center,radius:q,all}={}){
  const face=how==='area'?{kind:'area',center:grid.toFile(center??hit.point),n:all?null:normalAt(hit.tri),radius:q?q*grid.h:radius()}:faceOf(hit.tri,body.seg);
  face.kind??=face.flat?'flat':'curved';
  const same=face.center?-1:regions.findIndex(r=>!r.center&&r.tris[0]===face.tris[0]&&r.tris.length===face.tris.length);
  if(same>=0){const old=regions.splice(same,1)[0];if(old.type===type){marked();return true}}
  const r={id:nextId++,type,mag:1,...face};r.cov=coverOf(r);
  if(!r.cov.nodes.size)return false;
  if(type==='load')r.dir=dir||(Math.hypot(...r.cov.mean)>.2?'in':'-Z');
  regions.push(r);sel=r.id;marked();return true;
}
// Moving a mark: an area is taken by its colour or its symbol, a whole face only by its symbol
// (it then becomes a round area).
const SYMBOL=38;
function grab(x,y){
  if(busy||done||!body)return false;
  drag=null;
  for(const r of regions){const s=r.symbol;if(!s||$('marks').style.display==='none')continue;
    const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],t=Math.min(1,Math.max(0,((x-s.a[0])*dx+(y-s.a[1])*dy)/(dx*dx+dy*dy||1)));
    if(Math.hypot(x-s.a[0]-t*dx,y-s.a[1]-t*dy)<14)drag={r,x,y,dx:s.at[0]-x,dy:s.at[1]-y,seen:s.seen}}
  if(!drag){
    const {o,d}=views[0].raio(x,y),hit=pick(vox.w,o,d);if(!hit)return false;
    const n=normalAt(hit.tri),r=regions.findLast(r=>r.center&&Math.hypot(...grid.toVoxel(r.center).map((q,i)=>q-hit.point[i]))<r.radius/grid.h&&(!r.n||n[0]*r.n[0]+n[1]*r.n[1]+n[2]*r.n[2]>.3));
    if(!r)return false;
    const c=views[0].project(...grid.toVoxel(r.center));drag={r,x,y,dx:c[0]-x,dy:c[1]-y,seen:true};
  }
  return true;
}
let frameId=0;
function slide(x,y){
  if(!drag||(!drag.moved&&Math.hypot(x-drag.x,y-drag.y)<5))return;
  if(!drag.moved){drag.moved=true;clear();if(!drag.r.center&&!drag.seen){drag.dx=drag.dy=0}}
  drag.to=[x+drag.dx,y+drag.dy];
  frameId||=requestAnimationFrame(()=>{
    frameId=0;if(!drag?.to)return;
    const r=drag.r,{o,d}=views[0].raio(...drag.to),hit=pick(vox.w,o,d);if(!hit)return;
    const next={...r,kind:'area',flat:undefined,tris:undefined,center:grid.toFile(hit.point),n:normalAt(hit.tri),radius:r.radius??radius()};
    next.cov=coverOf(next);if(!next.cov.nodes.size)return;
    Object.assign(r,next);paintMarks();markers();
  });
}
function drop(){if(!drag)return;sel=drag.r.id;drag=null;clear();marked()}
function showRadius(){
  const r=current();if(r)$('brush').value=Math.round(100*r.radius/longest());
  $('brushbox').hidden=mode!=='area'&&!r;set('brushval',fmtSize(r?r.radius:radius()));
}
function marked(){listRegions();paintMarks();markers();showRadius();lock(busy)}
const forceOf=r=>{
  const s=Math.max(0,r.mag)||0;
  if(r.dir!=='in'&&r.dir!=='out')return FILE_AXES[r.dir].map(q=>q*s);
  const l=Math.hypot(...r.cov.mean)||1,g=r.dir==='in'?-s/l:s/l;return r.cov.mean.map(q=>q*g);
};
function paintMarks(){
  const lab=Uint8Array.from(vox.occ);
  for(const type of ['keep','sup','load'])for(const r of regions)if(r.type===type)for(const e of r.cov.voxels.keys())lab[e]=LABEL[type];
  views[0].rotulos(grid.dims,lab,TINTS);
}
function listRegions(){
  const t=L(),box=$('regions'),count={sup:0,load:0,keep:0},nl=regions.filter(r=>r.type==='load').length;box.replaceChildren();
  const el=(tag,props,...kids)=>{const x=Object.assign(document.createElement(tag),props);x.append(...kids);return x};
  for(const r of regions){
    const title=t[{sup:'support',load:'load',keep:'keep'}[r.type]]+' '+ ++count[r.type],li=el('li',{className:r.id===sel?'on':''});
    const dot=el('span',{className:'dot'});dot.style.background=DOT[r.type];
    li.append(dot,r.center?el('button',{type:'button',className:'grow name',onclick:()=>{sel=r.id;marked()}},title+' · '+t.kind[r.kind]):el('span',{className:'grow'},title+' · '+t.kind[r.kind]));
    if(r.type==='load'){
      const sel=el('select',{ariaLabel:t.dirLbl+' · '+title,onchange:()=>{r.dir=sel.value;markers()}});
      for(const [k,v] of Object.entries(t.dirs))if((k!=='in'&&k!=='out')||Math.hypot(...r.cov.mean)>.2)sel.append(el('option',{value:k,selected:k===r.dir},v));
      li.append(sel);
      if(nl>1){const q=el('input',{type:'number',min:.1,step:.1,value:r.mag,title:t.magLbl,ariaLabel:t.magLbl+' · '+title,onchange:()=>{r.mag=Math.max(.01,+q.value||1);q.value=r.mag}});li.append(q)}
    }
    li.append(el('button',{type:'button',ariaLabel:t.remove+' '+title,title:t.remove,onclick:()=>{regions=regions.filter(x=>x!==r);if(sel===r.id)sel=null;marked()}},'×'));
    box.append(li);
  }
  set('toolnote',t.note[tool]);
}
function markers(){
  const v=views[0];if(!v?.project||!vox)return;
  const NS='http://www.w3.org/2000/svg',g=$('marks'),out=[];
  const angle=(p,d)=>{const s=Math.max(...grid.dims)/16,a=v.project(...p),b=v.project(...p.map((q,i)=>q+s*d[i]));return {a,len:Math.hypot(b[0]-a[0],b[1]-a[1]),deg:Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI-90}};
  for(const r of regions){
    r.symbol=null;if(r.type==='keep')continue;
    const p=document.createElementNS(NS,'path'),m=r.cov.mean,c=r.cov.centre;
    if(r.type==='load'){
      const f=forceOf(r),l=Math.hypot(...f)||1,d=f.map(q=>q/l),{a,len,deg}=angle(c,d),pull=d[0]*m[0]+d[1]*m[1]+d[2]*m[2]>.1;
      if(len<.5)continue;
      const q=(deg+90)*Math.PI/180,k=pull?1:-1;r.symbol={a,b:[a[0]+k*SYMBOL*Math.cos(q),a[1]+k*SYMBOL*Math.sin(q)],at:a,seen:!!r.center};
      p.setAttribute('d','M-4 -38H4V-17H11L0 0 -11 -17H-4Z');p.setAttribute('class','arrow-load');p.setAttribute('transform',`translate(${a}) rotate(${deg})${pull?' translate(0 38)':''}`);
    }else{
      const n=Math.hypot(...m)>.2?m:[0,-1,0],{a,deg}=angle(c,n);
      const q=(deg+90)*Math.PI/180;r.symbol={a,b:[a[0]+18*Math.cos(q),a[1]+18*Math.sin(q)],at:a,seen:!!r.center};
      p.setAttribute('d','M0 0L-11 15H11ZM-12 16H12V20H-12Z');p.setAttribute('class','arrow-sup');p.setAttribute('transform',`translate(${a}) rotate(${deg})`);
    }
    out.push(p);
  }
  g.replaceChildren(...out);
  // file axes in the lower left corner
  const o=v.project(...grid.dims.map(n=>n/2)),H=$('scene').clientHeight,s=Math.max(...grid.dims)/2,ax=$('axes'),kids=[];
  const base=[42,H-42],q=Object.entries({X:'+X',Y:'+Y',Z:'+Z'}).map(([k,d])=>{const e=v.project(...grid.dims.map((n,i)=>n/2+s*FILE_AXES[d][i]));return [k,e[0]-o[0],e[1]-o[1]]}),big=Math.max(...q.map(e=>Math.hypot(e[1],e[2])),1);
  q.forEach(([k,x,y],i)=>{
    const col=['#d64834','#2a8a3e','#1674c8'][i],l=document.createElementNS(NS,'line'),t=document.createElementNS(NS,'text'),X=base[0]+26*x/big,Y=base[1]+26*y/big;
    for(const [n,w] of [['x1',base[0]],['y1',base[1]],['x2',X],['y2',Y],['stroke',col]])l.setAttribute(n,w);
    t.setAttribute('x',X+(X-base[0])*.32-4);t.setAttribute('y',Y+(Y-base[1])*.32+4);t.setAttribute('fill',col);t.textContent=k;kids.push(l,t);
  });
  ax.replaceChildren(...kids);
}
function onTap(x,y){
  if(busy||done||!body)return;
  const {o,d}=views[0].raio(x,y),hit=pick(vox.w,o,d);if(!hit)return;
  clear();
  if(!addRegion(tool,mode,hit))alertStatus(L().errMark);
}
const choose=(id,key,x)=>{for(const b of $(id).children)b.setAttribute('aria-pressed',b.dataset[key]===String(x))};
for(const b of $('tool').children)b.onclick=()=>{tool=b.dataset.tool;choose('tool','tool',tool);set('toolnote',L().note[tool])};
for(const b of $('mode').children)b.onclick=()=>{mode=b.dataset.mode;choose('mode','mode',mode);if(mode==='face')sel=null;marked()};
$('brush').oninput=()=>{
  const r=current();if(!r||busy){set('brushval',fmtSize(radius()));return}
  const old={radius:r.radius,cov:r.cov};r.radius=radius();r.cov=coverOf(r);if(!r.cov.nodes.size)Object.assign(r,old);
  set('brushval',fmtSize(r.radius));paintMarks();markers();
};
for(const b of $('res').children)b.onclick=async()=>{
  if(busy||!body)return;const r=+b.dataset.r;lock(true);$('run').hidden=true;set('status',L().stGrid);await wait(30);
  let err='';
  try{const g=voxels(body,r);res=r;choose('res','r',r);useGrid(g)}catch(e){err=message(e)}
  lock(false);clear();home();if(err)alertStatus(err);
};
for(const b of $('steps').children)b.onclick=()=>{steps=+b.dataset.n;choose('steps','n',steps)};
$('volume').oninput=()=>set('amount',$('volume').value+'%');

// ---- view
function orbit(az,el,dist){views.forEach(v=>v.angulos(az,el,dist));markers()}
function home(){const a=$('scene').clientWidth/$('scene').clientHeight;orbit(-.52,.36,Math.max(2.75,3.3/a))}
function resize(){
  const r=Math.min(devicePixelRatio,2);
  for(const v of views){v.cv.width=Math.round($('scene').clientWidth*r);v.cv.height=Math.round($('scene').clientHeight*r);v.desenha()}
  markers();
}
function select(m){
  viewMode=m;for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',+b.dataset.view===m);
  const p=m===2?+$('split').value:m===1?0:100;
  $('a').style.clipPath='inset(0 '+(100-p)+'% 0 0)';$('b').style.clipPath='inset(0 0 0 '+p+'%)';
  $('line').style.left=p+'%';$('line').hidden=$('split').hidden=m!==2;$('b').hidden=m===0;
  set('hint',m===2?L().hintCmp:body&&!busy&&!done?L().hintSet:L().hint);
}
$('split').oninput=()=>select(2);
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>select(+b.dataset.view);
$('reset').onclick=()=>{if(body)home()};
for(const [id,f] of [['plus',.84],['minus',1.19]])$(id).onclick=()=>{const v=views[0];if(v&&body)orbit(v.az,v.el,Math.min(8,Math.max(1.2,v.dist*f)))};
$('markers').onclick=()=>{const on=$('markers').getAttribute('aria-pressed')!=='true';$('markers').setAttribute('aria-pressed',on);$('marks').style.display=on?'':'none'};

// ---- optimization
function release(){paused?.opt.destroy();paused=null}
const nextBudget=()=>Array.from($('steps').children,b=>+b.dataset.n).find(n=>n>steps);
const missing=()=>!body?L().stOpen:!regions.some(r=>r.type==='sup')?L().stNeedSup:!regions.some(r=>r.type==='load')?L().stNeedLoad:!device?fail||L().stNoGPU:!fits()?L().wGpu:'';
function lock(active){
  busy=active;const more=nextBudget(),need=missing();
  $('extend').hidden=active||!paused||!more||!device;if(more)set('extend',L().extend(more));
  $('controls').disabled=active;$('controls').hidden=!!done||(active&&$('result').hidden===false);
  $('run').hidden=false;$('run').disabled=!active&&!done&&!!need;$('run').classList.toggle('stop',active);
  set('run',active?L().stop:done?L().change:L().run);
  set('title',active?L().titleOpt:done?L().titleRes:L().titleSet);
  $('scene').classList.toggle('marking',!!body&&!active&&!done);
  if(!active&&!done){set('status',need||L().stReady);$('status').classList.remove('warn')}
}
function clear(){
  release();done=null;$('compare').hidden=$('result').hidden=$('saves').hidden=true;$('checks').replaceChildren();
  select(0);lock(false);markers();
}
function shell(occ,p){ // smooth surface of a design, in voxels of the whole grid
  const m=surfaceNets([p.nx,p.ny,p.nz],occ,{blur:1,keep:true}),{x0,y0,z0}=p.crop;
  for(let i=0;i<m.pos.length;i+=3){m.pos[i]+=x0;m.pos[i+1]+=y0;m.pos[i+2]+=z0}
  return m;
}
function paint(occ,p){const m=shell(occ,p);$('b').hidden=false;views[1].malha(m,frame,optColor());select(1);return m}
function metrics(hist,time,change){
  $('result').hidden=false;$('deltaRow').hidden=!Number.isFinite(change);
  if(Number.isFinite(change))set('delta',change>0&&change<.00005?'< '+fmt(.0001,4):fmt(change,4));
  $('result').querySelector('progress').value=hist.length/steps;
  set('removed',hist.length?100-+$('volume').value+'%':'–');set('elapsed',fmt(time,1)+' s');set('count',hist.length+' / '+steps);
  set('last',hist.length?hist.at(-1).toLocaleString(L().locale,{maximumSignificantDigits:5}):'–');
  const max=Math.max(...hist,1e-30);
  $('curve').setAttribute('points',hist.map((x,i)=>[1+298*i/Math.max(1,steps-1),61-57*x/max].join(',')).join(' '));
}
function showChecks(){
  const t=L(),{check:c,misses,change,dropped}=done,rows=[
    [!misses,misses?t.ckSolveBad(misses):t.ckSolve],
    [!c.detached,c.detached?t.ckLinkBad(fmt(100*c.detached/c.loaded,1)):t.ckLink],
    [!c.loose,c.loose?t.ckLooseBad(fmtInt(c.loose)):t.ckLoose],
    [change<=.05,change<=.05?t.ckMove:t.ckMoveBad]];
  if(dropped)rows.push([false,t.dropped(fmtInt(dropped))]);
  $('checks').replaceChildren(...rows.map(([ok,text])=>Object.assign(document.createElement('li'),{textContent:text,className:ok?'':'bad'})));
}
function setup(){
  const of=t=>regions.filter(r=>r.type===t),v=+$('volume').value/100;
  const b=buildProblem({occ:vox.occ,dims:grid.dims,supports:of('sup').map(r=>r.cov),loads:of('load').map(r=>({cover:r.cov,force:forceOf(r)})),keep:of('keep').map(r=>r.cov),keepInterfaces:$('skin').checked});
  const used=b.nPassive/b.nSolid;
  if(used>v-.05)throw Error(L().errKeep(Math.round(100*used),Math.ceil((used+.05)*20)*5));
  return {raw:b.text,p:topVoxelProblem(parseTopVoxel(b.text),{v0Active:v}),dropped:b.dropped};
}
async function run(resume=false){
  if(busy){stop=true;set('run',L().stopping);return}
  if(!resume&&done){clear();return}
  if(missing()||(resume&&(!paused||!nextBudget())))return;
  let job=paused;paused=null;
  if(resume){steps=nextBudget();choose('steps','n',steps);done=null;$('compare').hidden=$('saves').hidden=true;$('checks').replaceChildren();select(1)}
  else{
    try{job={...setup(),hist:[],misses:0,elapsed:0}}
    catch(e){alertStatus(message(e));return}
  }
  stop=false;const t0=performance.now(),before=job.elapsed,clock=()=>before+(performance.now()-t0)/1000,{p,raw,hist}=job,every=p.nel>1e6?10:5;
  metrics(hist,clock(),job.change);lock(true);window.scrollTo(0,0);set('status',resume?L().stResume(hist.length+1):L().stPrep);
  let problem='';
  try{
    await wait(40);
    job.opt??=new SimpGPU(device,p,{check:2});
    for(let i=hist.length+1;i<=steps&&!stop;i++){
      const r=await job.opt.step({tol:1e-3,maxit:300});
      if(fail)throw Error(fail);
      if(stop)break;
      if(!(r.c>0&&[r.c,r.relres,r.change].every(Number.isFinite)))throw Error('nan');
      hist.push(r.c);job.change=r.change;if(r.relres>1e-3)job.misses++;
      set('status',L().stStep(i,steps,every));
      if(i%every===0&&i<steps){
        const x=await job.opt.readX('xPhys');if(stop)break;
        if(fail||!x.every(Number.isFinite))throw Error(fail||'nan');
        paint(binaryDesign(p,x),p);
      }
      metrics(hist,clock(),job.change);
    }
    if(!stop){
      const x=await job.opt.readX('xPhys');if(fail||!x.every(Number.isFinite))throw Error(fail||'nan');
      const text=designTopVoxel(raw,p,x),tv=parseTopVoxel(text),occ=occupancyFrom(p,tv),mesh=paint(occ,p);
      metrics(hist,clock(),job.change);job.elapsed=clock();
      done={p,text,mesh,kept:tv.solid.length,check:checkDesign(p,occ),misses:job.misses,change:job.change,dropped:job.dropped};
      if(nextBudget())paused=job;
    }
  }catch(e){problem=L().stFail(message(e))}
  if(!paused)job.opt?.destroy();
  if(!done){clear();set('status',problem||L().stStop);return}
  lock(false);select(1);$('saves').hidden=$('compare').hidden=false;$('split').value=50;showChecks();
  set('status',L().stDone(fmtInt(done.kept),fmtInt(p.nAct)));
}
$('run').onclick=()=>run();
$('extend').onclick=()=>run(true);
function download(data,type,ext){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));
  a.download=(body.name.replace(/[^\p{L}\p{N}_-]+/gu,'_')||'part')+'_'+$('volume').value+'pct_'+steps+'.'+ext;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('saveStl').onclick=()=>{if(done&&!busy)download(writeStl(done.mesh,grid.toFile),'model/stl','stl')};
$('saveTv').onclick=()=>{if(done&&!busy)download(done.text,'text/plain','TopVoxel')};

async function init(){
  applyTheme(isDark(),false);
  try{
    views=['a','b'].map(id=>new Vista3D($(id)));
    views.forEach((v,i)=>{v.onOrbit=(az,el)=>{views[1-i].angulos(az,el,v.dist);markers()}});
    views[0].onClique=onTap;views[0].onPega=grab;views[0].onArrasta=slide;views[0].onSolta=drop;resize();window.addEventListener('resize',resize);
  }catch(e){$('no3d').hidden=false;$('empty').hidden=true;$('controls').disabled=true;set('gpu',L().gpuNoGL);set('status',L().stNoGL);return}
  applyLang();
  const q=new URLSearchParams(location.search),key=q.get('base');if(Object.hasOwn(BASES,key))await openBase(key,q.has('pilar'));
  const lost=msg=>{device=null;fail=msg;set('gpu',L().gpuNo);$('gpu').className='';if(!busy)lock(false)};
  try{
    const ad=await navigator.gpu?.requestAdapter({powerPreference:'low-power'});if(!ad)throw Error('WebGPU');
    // ask for the largest buffers this GPU offers: the default limit is too small for detailed parts
    device=await ad.requestDevice({requiredLimits:{maxStorageBufferBindingSize:ad.limits.maxStorageBufferBindingSize,maxBufferSize:ad.limits.maxBufferSize}});
    device.lost.then(()=>lost(L().stLost));
    device.addEventListener('uncapturederror',e=>{console.error(e.error);lost(L().stLost)});
    set('hardware',[ad.info?.vendor,ad.info?.architecture].filter(Boolean).join(' · '));
    set('gpu',L().gpuOk);$('gpu').className='ok';describe();lock(busy);
  }catch(e){lost(L().stNoGPU)}
}
init();
