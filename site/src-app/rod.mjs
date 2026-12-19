// Idealized connecting rod. X and Y are in the rod plane, Z along both pins.
// The bearings are simplified load and support patches, without contact.
export const angles=[0,-30,-90];
export const rodSupports=['bore','top','bottom'];
export function rod(angle=-30, sups=['bore']){
  const X=96,Y=32,Z=16,solid=[],fixed=[],loads=[],passive=[];
  const hasBore=sups.includes('bore'),hasTop=sups.includes('top'),hasBot=sups.includes('bottom');
  const node=(x,y,z)=>1+Y-y+(Y+1)*(x+z*(X+1));
  const a=angle*Math.PI/180, fx=Math.cos(a),fy=Math.sin(a);
  const wall=new Map();
  function bore(x,y){
    if(Math.hypot(x-16,y-16)<9)return 1;
    if(Math.hypot(x-85,y-16)<5.5)return 2;
    return 0;
  }
  for(let x=0;x<X;x++)for(let y=0;y<Y;y++){
    const u=x+.5,v=y+.5;
    const r=Math.hypot(u-16,v-16),s=Math.hypot(u-85,v-16);
    if(bore(u,v))continue;
    const band=u>=16&&u<=85&&Math.abs(v-16)<=13.5-5*(u-16)/69;
    const boss=r<=16||s<=11;
    if(!boss&&!band)continue;
    const inset=boss?0:2;
    const supPad=(hasTop&&x>=46&&x<=54&&y===26)||(hasBot&&x>=46&&x<=54&&y===5);
    for(let z=inset;z<Z-inset;z++){
      const i=Y-y+Y*(x+X*z);
      solid.push(i);
      if(r<=11.5||s<=7.8||supPad)passive.push(i);
    }
    // Use only nodes on voxel faces that actually border the bores.
    for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
      const end=bore(u+dx,v+dy);
      if(!end)continue;
      for(const t of [-.5,.5]){
        const i=u+dx/2+t*dy,j=v+dy/2+t*dx;
        wall.set(i+':'+j,[end,i,j]);
      }
    }
  }
  const weights=[];
  let sum=0;
  for(const [end,x,y] of wall.values()){
    for(let z=0;z<=Z;z++){
      if(end===1){if(hasBore)fixed.push(node(x,y,z)+' 1 1 1')}
      else {
        const w=((x-85)*fx+(y-16)*fy)/Math.hypot(x-85,y-16)*((z===0||z===Z) ? 0.5 : 1);
        if(w>1e-9){weights.push([node(x,y,z),w]);sum+=w}
      }
    }
  }
  if(hasTop)for(let z=2;z<=Z-2;z++)for(let x=46;x<=55;x++)fixed.push(node(x,27,z)+' 1 1 1');
  if(hasBot)for(let z=2;z<=Z-2;z++)for(let x=46;x<=55;x++)fixed.push(node(x,5,z)+' 1 1 1');
  for(const [idx,w] of weights)loads.push([idx,fx*w/sum,fy*w/sum,0].join(' '));
  return ['#Voxel Model TOFWeb3D Connecting rod','Version: 1.0','Resolution: 96 32 16','Density values: 0',
    'Solid voxels: '+solid.length,...solid,'Passive elements: '+passive.length,...passive,
    'Fixations: '+fixed.length,...fixed,'Loads: '+loads.length,...loads,''].join('\n');
}
