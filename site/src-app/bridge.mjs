export const bridgeSupports=['left','center','right'];
export function bridge(center=48, sups=['left','right']) {
  const X=96, Y=32, Z=16, solid=[],fixed=[],loads=[],passive=[];
  const hasL=sups.includes('left'), hasC=sups.includes('center'), hasR=sups.includes('right');
  const node=(x,y,z)=>1+Y-y+(Y+1)*(x+z*(X+1));
  for(let z=0;z<Z;z++)for(let x=0;x<X;x++)for(let y=0;y<Y;y++){
    const side=x<10||x>=X-10;
    const mid=hasC&&x>=43&&x<53;
    const base=side||mid;
    if (!base && y<4+6*(1-((x+0.5-48)/38)**2))continue;
    const i=Y-y+Y*(x+X*z);
    solid.push(i);
    const supBase=(hasL&&x<10)||(hasR&&x>=X-10)||mid;
    if(y>=30||(supBase && y<3))passive.push(i);
  }
  for(let z=0;z<=Z;z++)for(let x=0;x<=X;x++){
    if((hasL&&x<=9)||(hasC&&x>=43&&x<=53)||(hasR&&x>=X-9))fixed.push(node(x,0,z)+' 1 1 1');
    if(Math.abs(x-center)<=4 && z>=2 && z<=14)loads.push(node(x,Y,z)+' 0 '+(-1/117)+' 0');
  }
  return ['#Voxel Model TOFWeb3D Bridge','Version: 1.0','Resolution: 96 32 16','Density values: 0',
    'Solid voxels: '+solid.length,...solid,'Passive elements: '+passive.length,...passive,
    'Fixations: '+fixed.length,...fixed,'Loads: '+loads.length,...loads,''].join('\n');
}
