// Didactic cantilever bracket. The mounting face is x=0.
// The four bores run parallel to x. The tip pad runs across z.
export const bolts=[[7,7],[41,7],[7,41],[41,41]];
export const bracketSupports=['top','center','bottom'];
export const offsets=[10,24,38];
export const grid=[64,48,48];
export const padX=59,padY=34;
export function bracket(center=24, sups=['top','bottom']){
  if(!offsets.includes(center))throw Error('Escolha uma posição no apoio da ponta.');
  const [X,Y,Z]=grid,solid=[],fixed=[],loads=[],passive=[];
  const hasT=sups.includes('top'),hasC=sups.includes('center'),hasB=sups.includes('bottom');
  const activeBolts=bolts.filter(([y])=>(y>24&&hasT)||(y<24&&hasB));
  const node=(x,y,z)=>1+Y-y+(Y+1)*(x+z*(X+1));
  const nearBolt=(y,z)=>Math.min(...bolts.map(([a,b])=>(y-a)**2+(z-b)**2));
  const nearActive=(y,z)=>activeBolts.length?Math.min(...activeBolts.map(([a,b])=>(y-a)**2+(z-b)**2)):Infinity;
  for(let z=0;z<Z;z++)for(let y=0;y<Y;y++){
    const v=y+.5,w=z+.5,t=Math.abs(w-24),h=Math.abs(v-24);
    const bolt=nearBolt(v,w),ab=nearActive(v,w),ctr=(v-24)**2+(w-24)**2;
    const flange=bolt>=3**2&&Math.max(0,t-17)**2+Math.max(0,h-17)**2<=7**2;
    for(let x=0;x<X;x++){
      const u=x+.5;
      const pad=u>=54&&v>=30&&v<=padY&&(u-padX)**2+Math.max(0,t-16)**2<=25;
      // Taper the web and clear a tool path in front of each mounting bore.
      const web=u>=6&&u<59&&v>=3+0.49*(u-6)&&v<padY+Math.max(0,9-(u-6)*.5)
        &&t<=20-.12*(u-6)&&bolt>=5.2**2;
      if(!((x<6&&flange)||web||pad))continue;
      const i=Y-y+Y*(x+X*z);
      solid.push(i);
      if((x<6&&(ab<=6**2||(hasC&&ctr<=6**2)))||pad)passive.push(i);
    }
  }
  for(let z=0;z<=Z;z++)for(let y=0;y<=Y;y++){
    const r=nearActive(y,z),c=(y-24)**2+(z-24)**2;
    if((r>=4**2&&r<=5**2)||(hasC&&c<=5**2))fixed.push(node(0,y,z)+' 1 1 1');
  }
  // 25 nodes per patch, unit vertical resultant in every case.
  for(let z=center-2;z<=center+2;z++)for(let x=padX-2;x<=padX+2;x++)
    loads.push(node(x,padY,z)+' 0 -0.04 0');
  return ['#Voxel Model TOFWeb3D Cantilever bracket','Version: 1.0','Resolution: '+grid.join(' '),'Density values: 0',
    'Solid voxels: '+solid.length,...solid,'Passive elements: '+passive.length,...passive,
    'Fixations: '+fixed.length,...fixed,'Loads: '+loads.length,...loads,''].join('\n');
}
