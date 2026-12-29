// Reproducible meshoptimizer LOD indices for the public eight-asset CC0
// scenery archive. No restricted actor chunks are read or included.
import fs from 'node:fs';import {gunzipSync,gzipSync} from 'node:zlib';
import {loadImage,Image} from '@napi-rs/canvas';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {MeshoptSimplifier} from 'meshoptimizer';
globalThis.self=globalThis;globalThis.HTMLImageElement=Image;
globalThis.createImageBitmap=async b=>loadImage(Buffer.from(await b.arrayBuffer()));
globalThis.ProgressEvent=class{constructor(type,props){Object.assign(this,props,{type})}};
await MeshoptSimplifier.ready;
const raw=gunzipSync(fs.readFileSync('public/assets/world/citadel.realm'));
const len=raw.readUInt32LE(0),list=JSON.parse(raw.subarray(4,4+len).toString());
const allowed=new Set(['fir','statue','door','stone','fern','cliff','tree','hammer']);
const ratios={fir:.25,statue:.48,door:.58,stone:.30,fern:.38,cliff:.19,tree:.32,hammer:.64};
const errors={fir:.025,statue:.012,door:.012,stone:.026,fern:.017,cliff:.037,tree:.022,hammer:.015};
let offset=4+len;const indexData=[];const report=[];let old=0,next=0;
const parser=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
for(const [id,size] of list){
 if(!allowed.has(id))throw Error('Unexpected non-CC0 scenery asset '+id);
 const bytes=raw.subarray(offset,offset+=size);const gltf=await parser.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 let before=0,after=0,count=0;
 gltf.scene.traverse(mesh=>{
  if(!(mesh instanceof T.Mesh))return;
  const geo=mesh.geometry,p=geo.attributes.position,n=geo.attributes.normal,u=geo.attributes.uv;
  const indices=geo.index?Uint32Array.from(geo.index.array):Uint32Array.from({length:p.count},(_,i)=>i);
  const pos=new Float32Array(p.count*3),attrs=new Float32Array(p.count*5);
  for(let i=0;i<p.count;i++){
   pos.set([p.getX(i),p.getY(i),p.getZ(i)],i*3);
   attrs.set([n?.getX(i)??0,n?.getY(i)??1,n?.getZ(i)??0,u?.getX(i)??0,u?.getY(i)??0],i*5);
  }
  let reduced=indices;
  if(indices.length>180){
   const target=Math.max(36,Math.floor(indices.length*ratios[id]/3)*3);
   [reduced]=MeshoptSimplifier.simplifyWithAttributes(indices,pos,3,attrs,5,[.25,.25,.25,1.4,1.4],null,target,errors[id],['Permissive']);
   if(reduced.length<36||reduced.length%3||reduced.some(i=>i>=p.count))throw Error('Invalid simplification '+id);
  }
  indexData.push(Uint32Array.of(reduced.length),reduced);
  before+=indices.length/3;after+=reduced.length/3;count++;
 });
 old+=before;next+=after;report.push({id,meshes:count,highTriangles:before,lowTriangles:after});
}
const binary=Buffer.concat(indexData.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)));
fs.writeFileSync('public/assets/world/scenery-lod.bin',gzipSync(binary,{level:9}));
fs.writeFileSync('tools/scenery-lod-report.json',JSON.stringify({assets:report,highTriangles:old,lowTriangles:next,reductionPercent:Math.round((1-next/old)*100)},null,2)+'\n');
console.log(report,'total',old,'→',next,'bytes',fs.statSync('public/assets/world/scenery-lod.bin').size);
