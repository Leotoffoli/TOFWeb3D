// Usage: node bellcrank.mjs <site dir> browser_design.TopVoxel browser_design.stl <out dir>
// Rebuilds the problem of the imported bell crank (50% of the material, a ring of 6 voxels kept around the bores) with the modules of the page, writes it as a
// TopVoxel file and checks the files exported by the browser against it.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [site,dtv,dstl,out]=process.argv.slice(2),imp=f=>import(pathToFileURL(path.join(site,'src-app',f)));
const {readStl,weld,analyse,patches,faceOf,pick}=await imp('src/stl.js'),{makeGrid,toVoxelMesh,voxelize,cover,buildProblem,checkDesign,FILE_AXES}=await imp('src/voxel.js'),{parseTopVoxel,topVoxelProblem}=await imp('src/topvoxel.js');
const bytes=f=>{const b=fs.readFileSync(f);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};
const m=weld(readStl(bytes(path.join(site,'src-app','exemplo-balancim.stl')))),a=analyse(m),seg=patches(m,a),g=makeGrid(m.V,128),w=toVoxelMesh(m,g),N=analyse(w).N,occ=voxelize(w,g.dims,true);
const bore=(X,Z)=>cover(faceOf(pick(w,g.toVoxel([X,12,Z]),[1,0,0]).tri,seg),w,N,occ,g.dims);
const S=bore(28,30),L1=bore(142,24),L2=bore(40,104),p=buildProblem({occ,dims:g.dims,supports:[S],loads:[{cover:L1,force:FILE_AXES['-Z']},{cover:L2,force:FILE_AXES['-X']}],ring:6});
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'bellcrank.TopVoxel'),p.text);
const T=parseTopVoxel(p.text),prob=topVoxelProblem(T,{v0Active:.5}),R=[0,0,0];for(let i=0;i<T.loads.length;i+=4)for(let c=0;c<3;c++)R[c]+=T.loads[i+1+c];
const D=parseTopVoxel(fs.readFileSync(dtv,'utf8')),dp=topVoxelProblem(D,{v0Active:1}),des=Uint8Array.from(dp.type,t=>+!!t),same=(x,y)=>x.length===y.length&&x.every((v,i)=>v===y[i]);
const q=weld(readStl(bytes(dstl))),qa=analyse(q),back=voxelize(toVoxelMesh(q,g),g.dims,true);const cut=new Uint8Array(back.length),[nx,ny,nz]=g.dims;
for(const i of D.solid){const k=i-1,y=ny-1-k%ny,x=Math.floor(k/ny)%nx,z=Math.floor(k/(ny*nx));cut[(x*ny+y)*nz+z]=1}
let diff=0;cut.forEach((v,i)=>{diff+=v!==back[i]});
const r={triangles:m.T.length/3,closed:a.open===0,volumeFile:a.volume,voxel:g.h,grid:g.dims,padded:[prob.nx,prob.ny,prob.nz],active:p.nSolid,volumeVoxels:p.nSolid*g.h**3,preserved:p.nPassive,supportNodes:S.nodes.size,loadNodes:[L1.nodes.size,L2.nodes.size],resultant:R,sameProblemAsBrowser:same(T.fix,D.fix)&&same(T.loads,D.loads),design:cut.reduce((s,v)=>s+v,0),designCheck:checkDesign(dp,des),stl:{triangles:q.T.length/3,closed:qa.open===0,volume:qa.volume,volumeOfVoxels:cut.reduce((s,v)=>s+v,0)*g.h**3,voxelsThatDiffer:diff}};
fs.writeFileSync(path.join(out,'bellcrank_check.json'),JSON.stringify(r,null,1));console.log(JSON.stringify(r,null,1));
