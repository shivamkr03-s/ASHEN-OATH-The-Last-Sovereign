// Native, offscreen WebGL2 scene regression. Install node-gles-webgl2@0.5.2
// separately for this optional Linux QA pass. No browser or GPU required.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createCanvas, loadImage, Image} from '@napi-rs/canvas';
import * as T from 'three';
import {AshenGameEngine} from '../src/game/engine.ts';
import {createInitialSaveState} from '../src/game/rules.ts';
import {DEFAULT_SETTINGS, BIOMES} from '../src/game/catalog.ts';
const out=process.argv[2]||'test-output';
fs.mkdirSync(out,{recursive:true});
const noop=()=>{};
const events={addEventListener:noop,removeEventListener:noop};
let seed=124;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
Object.assign(globalThis,{
  window:{...events,setTimeout:noop,clearTimeout:noop,devicePixelRatio:1},
  document:{...events,body:{dataset:{}},createElement(name){
    assert.equal(name,'canvas');
    const c=createCanvas(200,100);
    Object.assign(c,events,{style:{},setAttribute:noop});return c;
  }},
  requestAnimationFrame:noop,cancelAnimationFrame:noop,
  ResizeObserver:class{observe(){} disconnect(){}},
  self:globalThis,HTMLImageElement:Image,
  createImageBitmap:async b=>loadImage(Buffer.from(await b.arrayBuffer())),
});
import api from 'node-gles-webgl2';
globalThis.ProgressEvent=class {constructor(type,props){Object.assign(this,props,{type})}};
const W=1280,H=720;
function gpuCanvas(){
 const canvas=document.createElement('canvas');
 const context=canvas.getContext.bind(canvas);
 let cgl;
 canvas.getContext=(type,...args)=>{
  if(type!=='webgl2')return context(type,...args);
  if(cgl)return cgl;
  const core=api.createWebGLRenderingContext({width:W,height:H,majorVersion:3,minorVersion:0});
  const gl=new Proxy({canvas},{get(t,k){if(k in t)return t[k];const v=core[k];return typeof v==="function"?v.bind(core):v}});
  gl.createFramebuffer=()=>({name:core.createFramebuffer()});gl.bindFramebuffer=(tag,fb)=>core.bindFramebuffer(tag,fb?.name??fb);gl.deleteFramebuffer=fb=>core.deleteFramebuffer(fb?.name??fb);
  let invert=false;
  const set=gl.pixelStorei.bind(gl);
  gl.pixelStorei=(key,val)=>{
    if(key===0x9240){invert=Boolean(val);return;}
    if(key===0x9241||key===0x9243)return;
    set(key,val);
  };
  for(const fn of ['texSubImage2D','texImage2D']){
   const f=gl[fn].bind(gl);
   gl[fn]=(...args)=>{
     const src=args.at(-1);
     if(src&&src.width&&src.height&&!ArrayBuffer.isView(src)){
       const w=src.width,h=src.height;
       const staging=createCanvas(w,h),cx=staging.getContext('2d');
       if(invert){cx.translate(0,h);cx.scale(1,-1);}
       cx.drawImage(src,0,0);
       const data=cx.getImageData(0,0,w,h).data;
       args.pop();
       if(args.length===6)args.splice(4,0,w,h);
       if(args.length===5)args.splice(3,0,w,h,0);
       args.push(new Uint8Array(data.buffer));
     }
     return f(...args);
   };
  }
  cgl=gl;return gl;
 };
 return canvas;
}
document.createElementNS=(ns,name)=>gpuCanvas();
const orig=document.createElement;
let probe=0;
document.createElement=name=>{
 if(probe++===0)return gpuCanvas();
 return orig(name);
};
const assets='public/assets/world/';
globalThis.realmFiles={};
globalThis.realmFiles['/assets/world/scenery-lod.bin']=URL.createObjectURL(new Blob([fs.readFileSync('public/assets/world/scenery-lod.bin')]));
globalThis.realmFiles['/assets/forged/oath-helm.glb']=URL.createObjectURL(new Blob([fs.readFileSync('public/assets/forged/oath-helm.glb')]));
for(const name of ['citadel.realm','abbey.hdr']){
  globalThis.realmFiles['/assets/world/'+name]=URL.createObjectURL(new Blob([fs.readFileSync(assets+name)]));
}
const maps=[];
T.TextureLoader.prototype.load=function(url,cb){
  const t=new T.Texture();
  maps.push(loadImage('public'+url).then(img=>{t.image=img;t.needsUpdate=true;cb?.(t);}));
  return t;
};
const start=performance.now();
const gate=Promise.withResolvers();
const g=new AshenGameEngine({clientWidth:W,clientHeight:H,appendChild:noop},
  createInitialSaveState(),{...DEFAULT_SETTINGS,muted:true},
  {onModeChange:noop,onArtReady:gate.resolve,onHudUpdate:noop,onOpenSanctuary:noop,onSaveChange:noop});
assert.ok(await gate.promise);
await Promise.all(maps);
console.log('Decoded in',Math.round(performance.now()-start),'ms');
const r=g.renderer;
const gl=r.getContext();
console.log(gl.getParameter(gl.RENDERER));
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;
const file=(name)=>{
 const data=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,data);
 assert.equal(gl.getError(),gl.NO_ERROR);console.log(name,'ok',r.info.render.calls,r.info.render.triangles);
 const canvas=createCanvas(W,H),ctx=canvas.getContext('2d');
 const im=ctx.createImageData(W,H);
 for(let i=0;i<H;i++)im.data.set(data.subarray((H-i-1)*W*4,(H-i)*W*4),i*W*4);
 ctx.putImageData(im,0,0);
 fs.writeFileSync(out+'/'+name+'.jpg',canvas.toBuffer('image/jpeg',95));
};
const render=(name)=>{r.render(g.scene,g.camera);file(name);};
const sim=(steps)=>{for(let i=0;i<steps;i++){
  g.elapsed+=1/30;g.updatePlaying(1/30);g.updatePlayingCamera(1/30);g.perform(1/30);g.updateWeather(1/30);
}};
g.startPlaying(false);sim(22);render('spawn');
for (const name of Object.keys(BIOMES)){
 if(process.argv[3]&&!process.argv.slice(3).includes(name))continue;
 if(name!=='forgotten_kingdom'){g.travelToBiome(name);sim(6);render('gate-'+name);}
 const b=g.boss;
 g.pz=b.z+5.1;g.px=1.22;
 g.playerRig.root.position.set(g.px,0,g.pz);
 g.updateBoss(1/30,false);
 g.updateBossIntroCinematic(1.10);
 g.perform(.05);
 g.world.fogGateMesh.visible=false;
 render('scene-'+name);
 g.finishBossIntro();g.lockedEnemyId='boss';
 sim(24);
 render('fight-'+name);
 if(name==='forgotten_kingdom'){
   g.keys.add('KeyW');sim(12);g.keys.clear();
   g.bufHeavy=.4;sim(13);render('clash');
   g.soul=100;g.action('ultimate');sim(3);render('awakening');
 }
}
g.dispose();gl.destroy();
