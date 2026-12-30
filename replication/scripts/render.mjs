import fs from 'node:fs';
import {surfaceNets} from '../../src/malha.js';
import {parseTopVoxel,topVoxelProblem,occupancyFrom} from '../../src/topvoxel.js';
const w=1140,h=894,read=p=>fs.readFileSync(p,'utf8'),A='../';
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>a.map(x=>x/Math.hypot(...a));
const only=process.argv.slice(2);
for(const [id,az,el] of [['lug',-.48,.31],['237738',-.6,.38],['39202',1.4,.3]]){
 if(only.length&&!only.includes(id))continue;
 const file='thingi_'+id+'.TopVoxel';
 const a=read(id=='lug'?'../lug/lug_load1.TopVoxel':'../../parts/'+file);
 const p=topVoxelProblem(parseTopVoxel(a)),dims=[p.nx,p.ny,p.nz];
 const u=[Math.cos(az),0,-Math.sin(az)],v=[-Math.sin(az)*Math.sin(el),Math.cos(el),-Math.cos(az)*Math.sin(el)],z=[Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)];
 const project=t=>[dot(t,u),-dot(t,v),dot(t,z)];
 let center,scale;
 let inputs=id=='lug'?[a,read('../lug/full_design.TopVoxel')]:[a,read(A+'designs/'+id+'/reference.TopVoxel'),read(A+'designs/'+id+'/full.TopVoxel')];
 for(let [j,s] of inputs.entries()){
  let occ=occupancyFrom(p,parseTopVoxel(s)),{pos,nrm,idx}=surfaceNets(dims,occ,{blur:1});
  let col=j===0?[164,182,194]:j===inputs.length-1?[38,129,175]:[80,99,122];
  let P=[],lo=[1e5,1e5],hi=[-1e5,-1e5];
  for(let i=0;i<pos.length;i+=3){
    let t=project(Array.from(pos.slice(i,i+3))),n=project(Array.from(nrm.slice(i,i+3)));
    if(n[2]<0)n=n.map(x=>-x);
    let light=0.45+.68*Math.max(0,dot(n,[-.48,-.7,.5]))+.25*Math.max(0,dot(n,[.84,-.4,-.34]))-.09*n[1];
    let spec=50*Math.max(0,dot(n,norm([-.48,-.7,1.5])))**24+14*(1-n[2])**3;
    P.push([...t,light,spec]);for(let d=0;d<2;d++){lo[d]=Math.min(lo[d],t[d]);hi[d]=Math.max(hi[d],t[d])}
  }
  if(!j){center=lo.map((x,i)=>(x+hi[i])/2);scale=.94*Math.min(w/(hi[0]-lo[0]),h/(hi[1]-lo[1]));}
  const xy=t=>[(t[0]-center[0])*scale+w/2,(t[1]-center[1])*scale+h/2];
  for(let t of P)[t[0],t[1]]=xy(t);
  if(id=='lug'&&!j)fs.writeFileSync('lug.json',JSON.stringify([[66,61,15],[84,85,15],[48,85,15],[13,6,52],[99,6,52],[99,6,12],[13,6,12]].map(t=>xy(project(t)))));
  let D=new Float32Array(w*h).fill(-10000),pix=new Uint8ClampedArray(3*w*h).fill(255);
  for(let i=0;i<idx.length;i+=3){
   let A=P[idx[i]],B=P[idx[i+1]],C=P[idx[i+2]],dx=B[0]-A[0],dy=B[1]-A[1],ex=C[0]-A[0],ey=C[1]-A[1],det=dx*ey-dy*ex;
   if(Math.abs(det)<1e-10)continue;
   for(let y=Math.max(0,Math.ceil(Math.min(A[1],B[1],C[1])));y<=Math.min(h-1,Math.max(A[1],B[1],C[1]));y++)
    for(let x=Math.max(0,Math.ceil(Math.min(A[0],B[0],C[0])));x<=Math.min(w-1,Math.max(A[0],B[0],C[0]));x++){
     let b=((x-A[0])*ey-(y-A[1])*ex)/det,c=((y-A[1])*dx-(x-A[0])*dy)/det,a=1-b-c;
     if(Math.min(a,b,c)<-1e-7)continue;
     const at=k=>a*A[k]+b*B[k]+c*C[k];let l=x+w*y,d=at(2);
     if(d>D[l]){D[l]=d;for(let k=0;k<3;k++)pix[3*l+k]=col[k]*at(3)+at(4)}
    }
  }
  for(let i=0;i<D.length;i++)if(D[i]>-1e3){
   let oc=0;for(let r of [7,18,39,78])for(let q of [-r,r,w*r,-w*r,-w*r+r,w*r+r,-w*r-r,w*r-r]){
    let dz=(D[i+q]-D[i])*scale/r;if(dz>.18)oc+=Math.min(1,(dz-.18)*.64)*Math.min(1,8/dz)
   }
   for(let k=0;k<3;k++)pix[i*3+k]*=1-oc*.021;
  }
  fs.writeFileSync(id+'_'+j+'.rgb',pix);
 }
}
