import {bracket,bolts,offsets,grid,padX,padY,bracketSupports} from './bracket.mjs';
import {rod,angles,rodSupports} from './rod.mjs';
import {bridge,bridgeSupports} from './bridge.mjs';
import {dtuCantilever,cantileverGrid,cantileverLoads,cantileverSupports,dtuMbb,mbbGrid,mbbLoads,mbbSupports,dtuLbeam,lbeamGrid,lbeamLoads,lbeamSupports} from './dtu.mjs';
import {parseTopVoxel,topVoxelProblem,designTopVoxel,occupancyFrom} from './src/topvoxel.js';
import {SimpGPU} from './src/simp.js';
import {surfaceNets} from './src/malha.js';
import {Vista3D,quadroDe} from './vista3d.js';

const $=id=>document.getElementById(id),set=(id,t)=>$(id).textContent=t;

const I18N={
  en:{
    locale:'en-US',
    pageTitle:'TOFWeb3D · 3D Topology Optimization',
    tab_ponte:'Bridge',tab_biela:'Conrod',tab_suporte:'Bracket',tab_sua:'Your part',free:'Choose the points on the part',
    dtu_cant:'Cantilever',dtu_mbb:'MBB beam',dtu_lbeam:'L-beam',
    recenter:'Recenter',front:'Front',original:'Original',compare:'Compare',optimized:'Optimized',
    load:'Load',support1:'Support',supports:'Supports',
    hint:'Drag to rotate the part.',hintCmp:'Drag the slider to compare and the part to rotate.',
    vol:'Material to keep',steps:'Optimization steps',
    dir_pos:'Load position (1–3)',dir_rod:'Load direction',dir_tip:'Tip load (1–3)',dir_vert:'Vertical load (1–3)',
    sup_lbl:'Supports (1–3)',
    note_single:'One direction at a time.',
    note_add:'1 load active. Tap another position to add a 2nd or 3rd load.',
    note_multi:k=>k+' loads active. Unit total force is split equally.',
    sup_one:'1 support active. Tap another to add a 2nd or 3rd support.',
    sup_multi:k=>k+' supports active. Tap any active support to toggle it off.',
    run:'Optimize on this device',stop:'Stop',stopping:'Stopping…',change:'Change parameters',
    extend:n=>'Continue to '+n+' steps',
    titleOpt:'Optimizing…',titleRes:'Optimization result',
    demo:'View Mac precomputed example',save:'Download .TopVoxel part',
    rem:'Removed',time:'Time',cnt:'Steps',cmp:'Filtered compliance',dx:'Max change (Δx)',
    gpuChecking:'Checking GPU',gpuOk:'WebGPU active',gpuDemo:'Example mode',gpuNoGL:'No WebGL 2',
    stReady:'Computation runs locally on this device’s GPU.',
    stCheck:'Checking WebGPU support…',
    stNoGL:'Open in Safari or Chrome with WebGL 2.',
    stNoGPU:'WebGPU unavailable. Open in an updated Safari/Chrome or view the saved example.',
    stLost:'GPU connection lost. Reload the page or view the saved example.',
    stGpuErr:'GPU error. Reload the page or view the saved example.',
    stPrep:'Preparing GPU solver…',stResume:n=>'Resuming at step '+n+'…',
    stStep:(i,n)=>'Step '+i+' of '+n+' · preview every 5 steps',
    stStop:'Optimization stopped. You can restart.',
    stFail:m=>'Could not finish. '+m+' Use the saved example.',
    stDemo:'Opening saved example…',stDemoFail:'Failed to load the example. Reload the page.',
    stCalc:'Computed on this device · ',stMac:'Saved Apple M4 example · ',
    stKept:(a,b)=>a+' of '+b+' voxels kept · ',
    stLoad1:'load ',stLoadN:n=>n+' loads: ',
    stSup1:' · 1 support: ',stSupN:n=>' · '+n+' supports: ',
    and:' and ',
    warnMiss:n=>'Equilibrium tolerance not met in '+n+' step(s). Result for inspection.',
    warnMac:'Timings measured on Apple M4 with Node.js/Dawn. This example does not run on this device.',
    errVol:'Inconsistent volume.',errNan:'Solver returned invalid values.',errDens:'Invalid densities.',
    gpuUnknown:'Unidentified GPU',copied:'Link copied',copyPrompt:'Copy link',
    aboutSum:'About the solver',lic:'Rights & usage',logout:'Lock / Sign out',
    copy:'© 2026 Pedrini, Andrade & Ferro · All rights reserved.',
    about1:'The SIMP method runs directly in WebGPU on your device. Every five steps the viewport shows a binary preview. Elapsed time includes rendering. The curve tracks the filtered compliance; the surface is lightly smoothed for display only.',
    about2:'Δx is the largest design-variable change in the last step. A value of 0.20 means the move limit was reached. Check whether Δx stays small over steps; reaching the step budget does not guarantee full convergence.',
    about3:'You can continue up to 240 steps while the page remains open without changing the part or parameters. Cumulative time excludes pauses between runs.',
    about4:'Didactic demonstration without structural safety verification. No design data leaves your device.',
    themeBtn:'Night',themeTitle:'Toggle night mode',langBtn:'PT',langTitle:'Mudar para Português',
    parts:{
      ponte:{label:'Arch bridge',title:'Configure the bridge',labels:['Left','Center','Right'],
        desc:['on the left','at the center','on the right'],
        supLabels:['Left','Center','Right'],supDesc:['left','center','right'],
        about:'The bridge has 38,880 voxels on a 96 × 32 × 16 grid. A unit downward force acts on the deck. The deck and active fixed abutment bases are preserved.'},
      biela:{label:'Connecting rod',title:'Configure the conrod',labels:['Axial','Angled','Vertical'],
        desc:['axial','angled 30°','vertical'],
        supLabels:['Large bore','Top','Bottom'],supDesc:['large bore','top shaft','bottom shaft'],
        about:'The connecting rod has 25,368 voxels on a 96 × 32 × 16 grid. The small bore receives a unit distributed load on its inner wall. Both bearing rings are preserved. Pin contact is not modeled.'},
      suporte:{label:'Cantilever bracket',title:'Configure the bracket',labels:['Edge A','Center','Edge B'],
        desc:['at edge A','at the tip center','at edge B'],
        supLabels:['Top','Center','Bottom'],supDesc:['top bolts','center flange','bottom bolts'],
        about:'The bracket has 48,870 voxels on a 64 × 48 × 48 grid. Mounting regions are fixed on the back face. A unit vertical load acts on 25 tip nodes; shifting it toward an edge introduces torsion. Bolt preload and contact are not modeled.'},
      'dtu-cantilever':{label:'DTU · Cantilever',title:'Configure DTU Cantilever',labels:['Bottom','Center','Top'],
        desc:['at the bottom edge (DTU default)','at the tip center','at the top edge'],
        supLabels:['Left','Bottom','Top'],supDesc:['left wall','bottom center','top center'],
        about:'Standard DTU TopOpt 3D benchmark (2:1:1 aspect): 64 × 32 × 32 grid (65,536 voxels) clamped on the left face by default, with optional mid-span supports and 1–3 downward loads on the right end.'},
      'dtu-mbb':{label:'DTU · MBB beam',title:'Configure DTU MBB beam',labels:['Top','Middle','Bottom'],
        desc:['at the top symmetry edge (DTU default)','at mid-height on the symmetry face','at the bottom symmetry edge'],
        supLabels:['Left','Center','Right sym.'],supDesc:['bottom-left','bottom-center','right symmetry'],
        about:'DTU TopOpt 3D half MBB beam (3:1 aspect): 96 × 32 × 16 grid (49,152 voxels), with selectable bottom-left, bottom-center, and right symmetry supports plus 1–3 downward loads on the right face.'},
      'dtu-lbeam':{label:'DTU · L-beam',title:'Configure DTU L-beam',labels:['Top','Center','Bottom'],
        desc:['at the top of the free tip','at the center of the free tip (DTU default)','at the bottom of the free tip'],
        supLabels:['Top','Left','Bottom'],supDesc:['top arm','left wall','bottom arm'],
        about:'DTU TopOpt 3D L-beam benchmark (4:4:1 aspect): 42,432 active voxels on a 64 × 64 × 16 grid with an upper-right void cutout, selectable top/left/bottom supports, and 1–3 downward loads at the free tip.'}
    }
  },
  pt:{
    locale:'pt-BR',
    pageTitle:'TOFWeb3D · Otimização 3D',
    tab_ponte:'Ponte',tab_biela:'Biela',tab_suporte:'Suporte',tab_sua:'Sua peça',free:'Escolher os pontos na peça',
    dtu_cant:'Cantilever',dtu_mbb:'Viga MBB',dtu_lbeam:'Viga em L',
    recenter:'Recentrar',front:'Frente',original:'Original',compare:'Comparar',optimized:'Otimizada',
    load:'Carga',support1:'Apoio',supports:'Apoios',
    hint:'Arraste a peça para girar.',hintCmp:'Arraste a barra para comparar e a peça para girar.',
    vol:'Material a manter',steps:'Etapas de otimização',
    dir_pos:'Posição da carga (1–3)',dir_rod:'Direção da carga',dir_tip:'Carga na ponta (1–3)',dir_vert:'Posição vertical (1–3)',
    sup_lbl:'Apoios (1–3)',
    note_single:'Uma direção por vez.',
    note_add:'1 carga ativa. Toque em outra posição para somar uma 2ª ou 3ª carga.',
    note_multi:k=>k+' cargas ativas. A força total unitária é dividida igualmente entre elas.',
    sup_one:'1 apoio ativo. Toque em outro para somar um 2º ou 3º apoio.',
    sup_multi:k=>k+' apoios ativos. Toque em um apoio ativo para remover.',
    run:'Otimizar neste aparelho',stop:'Interromper',stopping:'Interrompendo…',change:'Alterar parâmetros',
    extend:n=>'Continuar até '+n+' etapas',
    titleOpt:'Otimizando…',titleRes:'Resultado da otimização',
    demo:'Ver exemplo calculado no Mac',save:'Baixar peça .TopVoxel',
    rem:'Removido',time:'Tempo',cnt:'Etapas',cmp:'Flexibilidade filtrada',dx:'Variação máxima (Δx)',
    gpuChecking:'Verificando GPU',gpuOk:'WebGPU ativo',gpuDemo:'Modo exemplo',gpuNoGL:'Sem WebGL 2',
    stReady:'O cálculo usa a GPU deste dispositivo.',
    stCheck:'Verificando suporte a WebGPU…',
    stNoGL:'Abra no Safari ou Chrome com WebGL 2.',
    stNoGPU:'WebGPU indisponível. Abra no Safari ou Chrome atualizado ou veja o exemplo salvo.',
    stLost:'Conexão com a GPU perdida. Recarregue a página ou veja o exemplo.',
    stGpuErr:'Falha na GPU. Recarregue ou veja o exemplo.',
    stPrep:'Preparando o cálculo na GPU…',stResume:n=>'Retomando na etapa '+n+'…',
    stStep:(i,n)=>'Etapa '+i+' de '+n+' · prévia a cada 5 etapas',
    stStop:'Cálculo interrompido. Você pode recomeçar.',
    stFail:m=>'Não foi possível concluir. '+m+' Use o exemplo salvo.',
    stDemo:'Abrindo o exemplo salvo…',stDemoFail:'Falha ao carregar o exemplo. Recarregue a página.',
    stCalc:'Calculado neste aparelho · ',stMac:'Exemplo salvo no Mac · ',
    stKept:(a,b)=>a+' de '+b+' voxels mantidos · ',
    stLoad1:'carga ',stLoadN:n=>n+' cargas: ',
    stSup1:' · 1 apoio: ',stSupN:n=>' · '+n+' apoios: ',
    and:' e ',
    warnMiss:n=>'Tolerância do equilíbrio não atingida em '+n+' etapa(s). Resultado para inspeção.',
    warnMac:'Tempos do Apple M4 com Node.js e Dawn. O exemplo não executa um cálculo neste aparelho.',
    errVol:'Volume inconsistente.',errNan:'O cálculo retornou valores inválidos.',errDens:'Densidades inválidas.',
    gpuUnknown:'GPU não identificada',copied:'Link copiado',copyPrompt:'Copie o link',
    aboutSum:'Sobre o cálculo',lic:'Direitos e uso',logout:'Bloquear / Sair',
    copy:'© 2026 Pedrini, Andrade & Ferro · Todos os direitos reservados.',
    about1:'O método SIMP usa WebGPU no seu dispositivo. A cada cinco etapas, a tela mostra uma prévia binária. O tempo inclui a visualização. O gráfico acompanha o campo filtrado. A superfície é suavizada só para exibição.',
    about2:'Δx é a maior mudança de uma variável de projeto na última etapa. Um valor de 0,20 indica que a atualização atingiu o limite permitido. Observe se a variação se mantém pequena ao longo das etapas. Atingir o número escolhido de etapas não garante convergência.',
    about3:'Você pode continuar até 240 etapas enquanto a página estiver aberta, sem alterar a peça ou os parâmetros. O tempo acumulado exclui as pausas entre execuções.',
    about4:'Demonstração didática sem verificação de segurança estrutural. Nenhum resultado é enviado pelo aplicativo.',
    themeBtn:'Night',themeTitle:'Alternar modo escuro',langBtn:'EN',langTitle:'Switch to English',
    parts:{
      ponte:{label:'Ponte em arco',title:'Configurar a ponte',labels:['Esquerda','Centro','Direita'],
        desc:['à esquerda','no centro','à direita'],
        supLabels:['Esquerda','Centro','Direita'],supDesc:['esquerda','centro','direita'],
        about:'A ponte tem 38.880 voxels em uma malha de 96 × 32 × 16. A força vertical unitária atua no tabuleiro. O tabuleiro e as bases dos apoios ativos são preservados.'},
      biela:{label:'Biela',title:'Configurar a biela',labels:['Axial','Inclinada','Vertical'],
        desc:['axial','inclinada a 30°','vertical'],
        supLabels:['Furo maior','Topo','Base'],supDesc:['furo maior','topo da haste','base da haste'],
        about:'A biela tem 25.368 voxels em uma malha de 96 × 32 × 16. O furo menor recebe uma força unitária distribuída em parte da parede interna. Os dois anéis são preservados. Este modelo simplificado não simula o contato com os pinos.'},
      suporte:{label:'Suporte em balanço',title:'Configurar o suporte',labels:['Borda A','Centro','Borda B'],
        desc:['na borda A','no centro da ponta','na borda B'],
        supLabels:['Topo','Centro','Base'],supDesc:['furos superiores','centro da placa','furos inferiores'],
        about:'O suporte tem 48.870 voxels em uma malha de 64 × 48 × 48. As regiões de fixação selecionadas ficam engastadas na face traseira. A força vertical unitária atua em 25 nós da ponta; deslocá-la para uma borda introduz torção. O modelo não simula o contato ou a pré-carga dos parafusos.'},
      'dtu-cantilever':{label:'DTU · Cantilever',title:'Configurar o Cantilever (DTU)',labels:['Base','Centro','Topo'],
        desc:['na borda inferior (padrão DTU)','no centro da ponta','na borda superior'],
        supLabels:['Esquerda','Base','Topo'],supDesc:['face esquerda','base central','topo central'],
        about:'Benchmark padrão do DTU TopOpt 3D (razão 2:1:1): malha de 64 × 32 × 32 (65.536 voxels) engastada na face esquerda por padrão, com apoios intermediários opcionais e 1 a 3 cargas verticais na extremidade direita.'},
      'dtu-mbb':{label:'DTU · Viga MBB',title:'Configurar a Viga MBB (DTU)',labels:['Topo','Meio','Base'],
        desc:['no topo do plano de simetria (padrão DTU)','no centro da face de simetria','na base da face de simetria'],
        supLabels:['Esquerda','Centro','Simetria dir.'],supDesc:['base esquerda','base central','simetria direita'],
        about:'Benchmark MBB do DTU TopOpt 3D (razão 3:1): meia viga em malha de 96 × 32 × 16 (49.152 voxels), com apoios selecionáveis na base esquerda, centro e simetria direita e 1 a 3 cargas verticais.'},
      'dtu-lbeam':{label:'DTU · Viga em L',title:'Configurar a Viga em L (DTU)',labels:['Topo','Centro','Base'],
        desc:['no topo da ponta livre','no centro da ponta livre (padrão DTU)','na base da ponta livre'],
        supLabels:['Topo','Esquerda','Base'],supDesc:['topo do braço','parede esquerda','base do braço'],
        about:'Benchmark L-Beam do DTU TopOpt 3D (razão 4:4:1): 42.432 voxels ativos em malha de 64 × 64 × 16 com recorte vazio superior direito, apoios selecionáveis (topo, esquerda e base) e 1 a 3 cargas verticais na ponta livre.'}
    }
  }
};

let lang='en';
try{const s=localStorage.getItem('tof_lang');if(s==='pt'||s==='en')lang=s}catch{}
const L=()=>I18N[lang];
const fmt=(x,n=2)=>x.toLocaleString(L().locale,{minimumFractionDigits:n,maximumFractionDigits:n});
const fmtInt=x=>x.toLocaleString(L().locale);
const joinList=arr=>arr.length>1?arr.slice(0,-1).join(', ')+L().and+arr.at(-1):arr[0];

const isDark=()=>document.documentElement.dataset.theme==='dark';
const origColor=()=>isDark()?[.50,.66,.80]:[.43,.58,.71];
const optColor=()=>isDark()?[.24,.62,.97]:[.095,.45,.825];

function applyTheme(dark,save=true){
  if(dark)document.documentElement.dataset.theme='dark';
  else delete document.documentElement.dataset.theme;
  $('theme').setAttribute('aria-pressed',String(dark));
  const mc=$('theme-color');if(mc)mc.content=dark?'#101c29':'#f5f9fc';
  if(save){try{localStorage.setItem('tof_theme',dark?'dark':'light')}catch{}}
  if(views[0]){views[0].cor=origColor();views[0].desenha()}
  if(views[1]){views[1].cor=optColor();views[1].desenha()}
}
$('theme').onclick=()=>applyTheme(!isDark());

const parts={
  ponte:{volume:35,values:[24,48,72],defaultPos:48,supports:bridgeSupports,defaultSups:['left','right'],make:bridge,example:'exemplo',dims:[96,32,16],tag:'x'},
  biela:{volume:40,values:angles,defaultPos:-30,supports:rodSupports,defaultSups:['bore'],make:rod,example:'biela',dims:[96,32,16],tag:'ang'},
  suporte:{volume:35,values:offsets,defaultPos:24,supports:bracketSupports,defaultSups:['top','bottom'],make:bracket,example:'suporte',dims:grid,tag:'z'},
  'dtu-cantilever':{volume:20,values:cantileverLoads,defaultPos:0,supports:cantileverSupports,defaultSups:['left'],make:dtuCantilever,example:'dtu-cantilever',dims:cantileverGrid,tag:'y',dtu:true},
  'dtu-mbb':{volume:25,values:mbbLoads,defaultPos:32,supports:mbbSupports,defaultSups:['left','right'],make:dtuMbb,example:'dtu-mbb',dims:mbbGrid,tag:'y',dtu:true},
  'dtu-lbeam':{volume:25,values:lbeamLoads,defaultPos:13,supports:lbeamSupports,defaultSups:['top'],make:dtuLbeam,example:'dtu-lbeam',dims:lbeamGrid,tag:'y',dtu:true}
};
let part='ponte',lastDtu='dtu-cantilever',frame,viewMode=0;
const current=()=>parts[part];
const pText=(k=part)=>L().parts[k];

function combine(model,list,activeSups){
  if(list.length===1)return model.make(list[0],activeSups);
  const arr=list.map(c=>model.make(c,activeSups).split('\n')),k=list.length;
  const block=(lines,name)=>{
    const i=lines.findIndex(l=>l.startsWith(name+':'));
    return [i,+lines[i].split(':')[1]];
  };
  const first=arr[0],[pi]=block(first,'Passive elements');
  const passive=[...new Set(arr.flatMap(M=>{const [i,n]=block(M,'Passive elements');return M.slice(i+1,i+1+n)}))];
  const [fi,fn]=block(first,'Fixations');
  const loadMap=new Map();
  for(const M of arr){
    const [i,n]=block(M,'Loads');
    for(const l of M.slice(i+1,i+1+n)){
      const [id,fx,fy,fz]=l.split(' ');
      const cur=loadMap.get(id)||[0,0,0];
      cur[0]+=+fx/k;cur[1]+=+fy/k;cur[2]+=+fz/k;
      loadMap.set(id,cur);
    }
  }
  const loads=[...loadMap.entries()].map(([id,f])=>[id,...f].join(' '));
  return [...first.slice(0,pi),'Passive elements: '+passive.length,...passive,
    ...first.slice(fi,fi+1+fn),'Loads: '+loads.length,...loads,''].join('\n');
}
const single=()=>part==='biela';
const rawPart=()=>combine(current(),centers,sups);
const problem=(raw=rawPart())=>topVoxelProblem(parseTopVoxel(raw),{v0Active:+$('volume').value/100});
const buttonParts=[...document.querySelectorAll('[data-part]')];
const buttonDtu=[...document.querySelectorAll('[data-dtu]')];
const partURL=()=>location.origin+location.pathname+(part==='ponte'?'':'?peca='+part);

function applyLang(){
  const t=L(),pt=pText();
  document.documentElement.lang=t.locale;
  for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t[el.dataset.i18n];
  set('reset',t.recenter);set('front',t.front);
  set('loadlbl',t.load);set('vollbl',t.vol);set('stepslbl',t.steps);
  set('remlbl',t.rem);set('timelbl',t.time);set('cntlbl',t.cnt);
  set('cmplbl',t.cmp);set('dxlbl',t.dx);
  set('demo',t.demo);set('free',t.free);set('save',t.save);
  set('aboutsum',t.aboutSum);set('about1',t.about1);set('about2',t.about2);
  set('about3',t.about3);set('about4',t.about4);set('liclink',t.lic);
  set('logoutbtn',t.logout);set('copynote',t.copy);
  $('theme').title=t.themeTitle;$('theme').querySelector('span').textContent=t.themeBtn;
  set('lang',t.langBtn);$('lang').title=t.langTitle;
  const vb=document.querySelectorAll('[data-view]');
  vb[0].textContent=t.original;vb[1].textContent=t.compare;vb[2].textContent=t.optimized;
  set('name',pt.label);set('about',pt.about);
  const isRod=part==='biela',isDtu=!!current().dtu;
  set('direction',isRod?t.dir_rod:part==='suporte'?t.dir_tip:isDtu?t.dir_vert:t.dir_pos);
  set('supdir',t.sup_lbl);
  Array.from($('position').children).forEach((btn,i)=>{btn.textContent=pt.labels[i]});
  Array.from($('supports').children).forEach((btn,i)=>{btn.textContent=pt.supLabels[i]});
  set('hint',viewMode===2?t.hintCmp:t.hint);
  choosePos();chooseSups();
  document.title='TOFWeb3D · '+pt.label;
  if(device)set('gpu',t.gpuOk);
  else if(fail)set('gpu',t.gpuDemo);
  lock(busy);
}
$('lang').onclick=()=>{
  lang=lang==='en'?'pt':'en';
  try{localStorage.setItem('tof_lang',lang)}catch{}
  applyLang();
  if(!busy&&!file)set('status',device?L().stReady:fail||L().stCheck);
};

function preset(){
  centers=[current().defaultPos??current().values[1]];
  sups=[...current().defaultSups];
  steps=30;$('volume').value=current().volume;
  choosePos();chooseSups();choose('steps','n',steps);
}
function refreshInput(){
  const input=mesh(problem().type.map(t=>+!!t));
  frame=quadroDe(input);
  views[0].malha(input,frame,origColor());
}
function switchPart(key){
  if(busy)return;
  if(key==='dtu')key=lastDtu;
  if(!Object.hasOwn(parts,key))return;
  part=key;
  const model=current(),isDtu=!!model.dtu;
  if(isDtu)lastDtu=part;
  for(const btn of buttonParts)btn.setAttribute('aria-pressed',isDtu?btn.dataset.part==='dtu':btn.dataset.part===part);
  $('dtu-parts').hidden=!isDtu;
  for(const btn of buttonDtu)btn.setAttribute('aria-pressed',btn.dataset.dtu===part);
  set('symbol',part==='suporte'?'●':'▲');
  $('scene').classList.toggle('bracket',part==='suporte');
  $('scene').classList.toggle('tall',part==='dtu-lbeam');
  Array.from($('position').children).forEach((btn,i)=>{btn.dataset.pos=model.values[i]});
  Array.from($('supports').children).forEach((btn,i)=>{btn.dataset.sup=model.supports[i]});
  preset();
  applyLang();
  refreshInput();
  clear();resize();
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
let centers=[48],sups=['left','right'],steps=30,device,fail='',busy=false,stop=false,file='',views=[],demo=false;

function markers(){
  if(!views[0]?.project)return;
  const project=views[0].project;
  const setTf=(el,[x,y],angle=0)=>el.setAttribute('transform','translate('+x+' '+y+') rotate('+angle+')');
  const pin=(id,pt,angle=0)=>setTf($(id),pt,angle);
  // Orient an SVG marker along a true 3D vector d3d projected from anchor p3d.
  const dirAngle=(p3d,d3d)=>{
    const a=project(p3d[0],p3d[1],p3d[2]),b=project(p3d[0]+d3d[0],p3d[1]+d3d[1],p3d[2]+d3d[2]);
    const dx=b[0]-a[0],dy=b[1]-a[1];
    return {a,angle:Math.atan2(dy,dx)*180/Math.PI-90,len:Math.hypot(dx,dy)};
  };
  const arrows=[$('load'),...document.querySelectorAll('.load-extra')];
  while(arrows.length<centers.length){
    const g=$('load').cloneNode(true);g.removeAttribute('id');g.classList.add('load-extra');
    $('load').after(g);arrows.push(g);
  }
  const compact=centers.length>1?.84:1;
  arrows.forEach((g,i)=>{g.style.display=i<centers.length?'':'none';g.style.visibility='visible'});
  const loadVec=(i,p3d,d3d,hang=false)=>{
    const {a,angle,len}=dirAngle(p3d,d3d);
    arrows[i].style.visibility=len<.5?'hidden':'visible';
    const tf='translate('+a[0]+' '+a[1]+') rotate('+angle+')'+(compact<1?' scale('+compact+')':'')+(hang?' translate(0 38)':'');
    arrows[i].setAttribute('transform',tf);
  };
  centers.forEach((center,i)=>{
    if(part==='suporte')loadVec(i,[padX,padY,center],[0,-6,0]);
    else if(part==='biela'){
      const a=center*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
      loadVec(i,[85+5.5*dx,16+5.5*dy,8],[5.5*dx,5.5*dy,0]);
    }
    else if(part==='dtu-cantilever')loadVec(i,[64,center,16],[0,-6,0],center===0);
    else if(part==='dtu-mbb')loadVec(i,[center===16?96:95,center,8],[0,-6,0],center===0);
    else if(part==='dtu-lbeam')loadVec(i,[center===13?64:63,center,8],[0,-6,0],center===0);
    else loadVec(i,[center,32,8],[0,-6,0]);
  });
  $('mounts').style.display=part==='suporte'?'':'none';
  const supSpecs=[];
  if(part==='suporte'){
    const hasT=sups.includes('top'),hasC=sups.includes('center'),hasB=sups.includes('bottom');
    bolts.forEach(([y,z],i)=>{
      const on=(y>24&&hasT)||(y<24&&hasB);
      $('bolt'+i).style.display=on?'':'none';
      if(on)pin('bolt'+i,project(0,y,z));
    });
    $('bolt4').style.display=hasC?'':'none';
    if(hasC)pin('bolt4',project(0,24,24));
  }else if(part==='biela'){
    if(sups.includes('bore'))supSpecs.push([[16,7,8],[0,-6,0]]);
    if(sups.includes('top'))supSpecs.push([[50.5,27,8],[0,6,0]]);
    if(sups.includes('bottom'))supSpecs.push([[50.5,5,8],[0,-6,0]]);
  }else if(part==='dtu-cantilever'){
    if(sups.includes('left'))supSpecs.push([[0,3,16],[-6,0,0]],[[0,29,16],[-6,0,0]]);
    if(sups.includes('bottom'))supSpecs.push([[32,0,16],[0,-6,0]]);
    if(sups.includes('top'))supSpecs.push([[32,32,16],[0,6,0]]);
  }else if(part==='dtu-mbb'){
    if(sups.includes('left'))supSpecs.push([[1,0,8],[0,-6,0]]);
    if(sups.includes('center'))supSpecs.push([[48,0,8],[0,-6,0]]);
    if(sups.includes('right'))supSpecs.push([[96,3,8],[6,0,0]],[[96,29,8],[6,0,0]]);
  }else if(part==='dtu-lbeam'){
    if(sups.includes('top'))supSpecs.push([[3,64,8],[0,6,0]],[[23,64,8],[0,6,0]]);
    if(sups.includes('left'))supSpecs.push([[0,32,8],[-6,0,0]]);
    if(sups.includes('bottom'))supSpecs.push([[13,0,8],[0,-6,0]]);
  }else{
    if(sups.includes('left'))supSpecs.push([[4.5,0,8],[0,-6,0]]);
    if(sups.includes('center'))supSpecs.push([[48,0,8],[0,-6,0]]);
    if(sups.includes('right'))supSpecs.push([[91.5,0,8],[0,-6,0]]);
  }
  const supEls=[$('sup0'),...document.querySelectorAll('.sup-extra')];
  while(supEls.length<supSpecs.length){
    const p=$('sup0').cloneNode(true);p.removeAttribute('id');p.classList.add('sup-extra');
    $('sup0').after(p);supEls.push(p);
  }
  supEls.forEach((el,i)=>{
    if(i<supSpecs.length){
      el.style.display='';
      const {a,angle,len}=dirAngle(supSpecs[i][0],supSpecs[i][1]);
      el.style.visibility=len<.5?'hidden':'visible';
      setTf(el,a,angle);
    }else el.style.display='none';
  });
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
  viewMode=mode;
  for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',+b.dataset.view===mode);
  const p=mode===2?+$('split').value:mode===1?0:100;
  $('a').style.clipPath='inset(0 '+(100-p)+'% 0 0)';
  $('b').style.clipPath='inset(0 0 0 '+p+'%)';
  $('line').style.left=p+'%';
  $('line').hidden=$('split').hidden=mode!==2;
  $('b').hidden=mode===0;
  set('hint',mode===2?L().hintCmp:L().hint);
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
  set('loadnote',single()?L().note_single:centers.length>1?L().note_multi(centers.length):L().note_add);
}
function chooseSups(){
  for(const b of $('supports').children)b.setAttribute('aria-pressed',sups.includes(b.dataset.sup));
  set('supnote',sups.length>1?L().sup_multi(sups.length):L().sup_one);
  set('support',sups.length===1?L().support1:L().supports);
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
  if(more)set('extend',L().extend(more));
  busy=active;
  for(const b of buttonParts)b.disabled=active;
  for(const b of buttonDtu)b.disabled=active;
  $('controls').disabled=active||!device;
  $('controls').hidden=active||!!file||!device;
  $('demo').disabled=active;
  $('demo').hidden=active||demo;
  $('demo').classList.toggle('highlight',!device);
  $('run').disabled=!active&&!device&&!file;
  $('run').classList.toggle('stop',active);
  set('run',active?L().stop:file?L().change:L().run);
  $('run').hidden=!device&&!file&&!active;
  set('title',active?L().titleOpt:file?L().titleRes:pText().title);
}
function clear(){
  release();
  file='';demo=false;select(0);
  $('compare').hidden=$('result').hidden=$('save').hidden=true;
  set('amount',$('volume').value+'%');set('warning','');
  set('status',device?L().stReady:fail||L().stCheck);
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
for(const b of $('supports').children)b.onclick=()=>{
  if(busy)return;
  const s=b.dataset.sup,all=current().supports;
  if(sups.includes(s)){if(sups.length>1)sups=sups.filter(x=>x!==s);else return}
  else sups=all.filter(x=>x===s||sups.includes(x));
  chooseSups();
  if(part==='ponte')refreshInput();
  clear();
};
for(const b of $('steps').children)b.onclick=()=>{steps=+b.dataset.n;choose('steps','n',steps);clear()};
function paint(occ){
  $('b').hidden=false;
  views[1].malha(mesh(occ),frame,optColor());
  select(1);
}
function metrics(hist,time,misses,change){
  $('deltaRow').hidden=!Number.isFinite(change);
  if(Number.isFinite(change))set('delta',change>0&&change<.00005?'< '+(lang==='en'?'0.0001':'0,0001'):fmt(change,4));
  $('result').hidden=false;
  $('result').querySelector('progress').value=hist.length/steps;
  set('removed',hist.length?100-+$('volume').value+'%':'–');
  set('elapsed',fmt(time,1)+' s');set('count',hist.length+' / '+steps);
  set('last',hist.length?fmt(hist.at(-1),4):'–');
  const max=Math.max(...hist,1e-9);
  $('curve').setAttribute('points',hist.map((x,i)=>[1+298*i/(steps-1),61-57*x/max].join(',')).join(' '));
  set('warning',misses?L().warnMiss(misses):'');
}
function display(text,p){
  const tv=parseTopVoxel(text);
  if(tv.solid.length!==Math.round(p.nAct*+$('volume').value/100))throw Error(L().errVol);
  paint(occupancyFrom(p,tv));file=text;
  $('save').hidden=$('compare').hidden=false;$('split').value=50;
  const desc=centers.map(c=>pText().desc[current().values.indexOf(c)]);
  const sdesc=sups.map(s=>pText().supDesc[current().supports.indexOf(s)]);
  set('status',(demo?L().stMac:L().stCalc)+L().stKept(fmtInt(tv.solid.length),fmtInt(p.nAct))+(centers.length>1?L().stLoadN(centers.length):L().stLoad1)+joinList(desc)+(sups.length>1?L().stSupN(sups.length):L().stSup1)+joinList(sdesc)+'.');
}
function fallback(msg){
  release();
  device=null;fail=msg;set('gpu',L().gpuDemo);$('gpu').className='';
  if(!busy&&!file){clear();$('demo').disabled=false}
}
async function run(resume=false){
  if(busy){stop=true;set('run',L().stopping);return}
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
    set('status',resume?L().stResume(hist.length+1):L().stPrep);
    await new Promise(r=>setTimeout(r,40));
    opt??=new SimpGPU(device,p,{check:2});
    for(let i=hist.length+1;i<=steps&&!stop;i++){
      const r=await opt.step({tol:1e-3,maxit:300});
      if(fail)throw Error(fail);
      if(stop)break;
      if(!(r.c>0&&[r.c,r.relres,r.change].every(Number.isFinite)))throw Error(L().errNan);
      hist.push(r.c);change=r.change;
      if(r.relres>1e-3)misses++;
      set('status',L().stStep(i,steps));
      if(i%5===0){
        const xp=await opt.readX('xPhys');
        if(stop)break;
        if(fail||!xp.every(Number.isFinite))throw Error(fail||L().errDens);
        const text=designTopVoxel(raw,p,xp);
        if(i===steps)display(text,p);
        else paint(occupancyFrom(p,parseTopVoxel(text)));
      }
      metrics(hist,clock(),misses,change);
    }
    if(stop){clear();set('status',L().stStop)}
    else if(file&&nextBudget()&&device){
      paused={opt,raw,p,hist,misses,change,elapsed:clock()};
    }
  }catch(e){clear();set('status',L().stFail(fail||e.message))}
  finally{if(!paused)opt?.destroy();lock(false)}
}
$('run').onclick=()=>run();
$('extend').onclick=()=>run(true);
$('demo').onclick=async()=>{
  if(busy)return;
  const hadCustomBridge=part==='ponte'&&sups.includes('center');
  preset();
  if(hadCustomBridge)refreshInput();
  clear();demo=true;lock(true);window.scrollTo(0,0);$('run').hidden=true;set('status',L().stDemo);
  try{
    const [raw,h]=await Promise.all([fetch('./'+current().example+'.txt').then(r=>r.text()),fetch('./'+current().example+'.json').then(r=>r.json())]);
    display(raw,problem());metrics(h.hist,h.time,h.misses);set('warning',L().warnMac);
  }catch(e){clear();set('status',L().stDemoFail)}
  finally{lock(false);if(!device&&file)$('run').hidden=true}
};
$('save').onclick=()=>{
  if(!file||busy)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([file],{type:'text/plain'}));
  const supTag=sups.join('+')===current().defaultSups.join('+')?'':'-sup_'+sups.join('+');
  a.download='TOFWeb3D-'+part+'-'+$('volume').value+'pct-'+current().tag+centers.join('+')+supTag+'-'+steps+(demo?'-example':'')+'.TopVoxel';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
$('free').onclick=()=>{location.href='./peca.html?base='+part+(part==='ponte'&&sups.includes('center')?'&pilar=1':'')};
$('share').onclick=async()=>{
  const url=partURL();
  try{
    if(navigator.share)return await navigator.share({title:document.title,url});
    await navigator.clipboard.writeText(url);set('notice',L().copied);$('notice').hidden=false;setTimeout(()=>$('notice').hidden=true,2200);
  }catch(e){if(e.name!=='AbortError')prompt(L().copyPrompt,url)}
};
async function init(){
  applyTheme(isDark(),false);
  try{
    views=['a','b'].map(id=>new Vista3D($(id)));
    views.forEach((v,i)=>v.onOrbit=(az,el)=>{views[1-i].angulos(az,el,v.dist);markers()});
    const key=new URLSearchParams(location.search).get('peca');
    switchPart(key==='dtu'||Object.hasOwn(parts,key)?key:'ponte');
    window.addEventListener('resize',resize);
  }catch(e){$('no3d').hidden=false;$('arrows').style.display='none';set('gpu',L().gpuNoGL);set('status',L().stNoGL);return}
  lock(true);$('run').hidden=true;set('title',pText().title);
  try{
    const ad=await navigator.gpu?.requestAdapter({powerPreference:'low-power'});
    if(!ad)throw Error('WebGPU unavailable');
    device=await ad.requestDevice();
    device.lost.then(()=>fallback(L().stLost));
    device.addEventListener('uncapturederror',e=>{console.error(e.error);fallback(L().stGpuErr)});
    set('hardware',[ad.info?.vendor,ad.info?.architecture].filter(Boolean).join(' · ')||L().gpuUnknown);
    set('gpu',L().gpuOk);$('gpu').className='ok';clear();
  }catch(e){busy=false;fallback(L().stNoGPU)}
}
init();
