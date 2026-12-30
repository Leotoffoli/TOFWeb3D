// The ready-made parts as geometry for free marking: a surface built from their voxels and the
// marks shown at the start, in voxel coordinates (x, y up, z).
import {bridge} from './bridge.mjs';
import {rod} from './rod.mjs';
import {bracket,bolts} from './bracket.mjs';
import {cantilever,mbb,lbeam} from './classicos.mjs';
import {parseTopVoxel,topVoxelProblem} from './src/topvoxel.js';
import {surfaceNets} from './src/malha.js';
import {writeStl} from './src/stl.js';

const up=[0,1,0],down=[0,-1,0],face=(type,o,d,dir)=>({type,how:'face',o,d,dir}),area=(type,o,d,radius,dir,center,all)=>({type,how:'area',o,d,radius,dir,center,all});
// the whole wall of a bore along z: a sphere through its two rims
const bore=(type,x,y,r,dir)=>area(type,[x,y,8],up,Math.hypot(r,7.5),dir,[x,y,8],true);
// vol: share of material kept (%); ring: layers of voxels kept solid at supports and loads
export const BASES={
  ponte:{vol:45,ring:4,make:mid=>bridge(48,mid?['left','center','right']:['left','right']),
    marks:mid=>[face('sup',[4.5,-9,8],up),...(mid?[face('sup',[48,-9,8],up)]:[]),face('sup',[91.5,-9,8],up),area('load',[48,40,8],down,5,'-Z'),face('keep',[20,40,8],down)]},
  biela:{vol:50,ring:3,make:()=>rod(0),marks:()=>[bore('sup',16,16,9),bore('load',85,16,5.5,'+X')]},
  suporte:{vol:45,ring:4,make:()=>bracket(24),
    marks:()=>[...bolts.map(([y,z])=>area('sup',[-9,y+(y>24?-4:4),z],[1,0,0],5.2,undefined,[0,y,z])),area('load',[59,60,24],down,3.5,'-Z')]},
  cantilever:{vol:30,ring:3,make:()=>cantilever(0),marks:()=>[face('sup',[-9,16,16],[1,0,0]),area('load',[80,16,16],[-1,0,0],4,'-Z')]},
  mbb:{vol:35,ring:4,make:()=>mbb(32),marks:()=>[area('sup',[4,-9,8],up,4),area('sup',[92,-9,8],up,4),area('load',[48,40,8],down,4,'-Z')]},
  lbeam:{vol:35,ring:3,make:()=>lbeam(13),marks:()=>[face('sup',[13,80,8],down),area('load',[80,13,8],[-1,0,0],3.5,'-Z')]}
};
// the bell crank comes from an STL file; its ring is given at 64 voxels along the longest side (7.5 mm)
export const SAMPLE={vol:50,ring:3};
// order on the screen, and the files with a design computed beforehand
export const ORDER=['cantilever','mbb','lbeam','ponte','biela','suporte'],READY={cantilever:'cantilever',mbb:'mbb',lbeam:'lbeam',ponte:'exemplo',biela:'biela',suporte:'suporte'};
// STL bytes and bounding box of a ready-made part, one unit per voxel, Z up.
export function baseStl(key,mid=false){
  const tv=parseTopVoxel(BASES[key].make(mid)),p=topVoxelProblem(tv),{x0,y0,z0}=p.crop;
  const m=surfaceNets([p.nx,p.ny,p.nz],Uint8Array.from(p.type,t=>+!!t),{blur:1,keep:true});
  return {stl:writeStl(m,([x,y,z])=>[x+x0,-(z+z0),y+y0]),box:[[0,-tv.nelz,0],[tv.nelx,0,tv.nely]],res:Math.max(tv.nelx,tv.nely,tv.nelz)};
}
