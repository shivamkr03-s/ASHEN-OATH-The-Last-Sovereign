// Deterministic, offscreen simulation test. Renders the actual game scene using
// the compatibility path and a native canvas, independently of any browser UI.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createCanvas, loadImage, Image} from '@napi-rs/canvas';
import * as T from 'three';
import {AshenGameEngine} from '../src/game/engine.ts';
import {createInitialSaveState} from '../src/game/rules.ts';
import {DEFAULT_SETTINGS, BIOMES} from '../src/game/catalog.ts';
import {loadRapier} from '../src/game/environmentPhysics.ts';
import {setPublicSceneryLOD} from '../src/game/realmArt.ts';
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
globalThis.ProgressEvent=class {constructor(type,props){Object.assign(this,props,{type})}};
const assets='public/assets/world/';
globalThis.realmFiles={};
globalThis.realmFiles['/assets/world/scenery-lod.bin']=URL.createObjectURL(new Blob([fs.readFileSync('public/assets/world/scenery-lod.bin')]));
globalThis.realmFiles['/assets/forged/oath-helm.glb']=URL.createObjectURL(new Blob([fs.readFileSync('public/assets/forged/oath-helm.glb')]));
for(const name of ['citadel.realm']){
  globalThis.realmFiles['/assets/world/'+name]=URL.createObjectURL(new Blob([fs.readFileSync(assets+name)]));
}
const maps=[];
T.TextureLoader.prototype.load=function(url,cb){
  const t=new T.Texture();
  maps.push(loadImage('public'+url).then(img=>{t.image=img;t.needsUpdate=true;cb?.(t);}));
  return t;
};
await loadRapier();
const start=performance.now();
const gate=Promise.withResolvers();
const g=new AshenGameEngine({clientWidth:1280,clientHeight:720,appendChild:noop},
  createInitialSaveState(),{...DEFAULT_SETTINGS,muted:true},
  {onModeChange:noop,onArtReady:gate.resolve,onHudUpdate:noop,onOpenSanctuary:noop,onSaveChange:noop});
assert.ok(await gate.promise);
assert.ok(g.art.forged_helm, 'original Blender GLB did not decode');
assert.ok(g.environmentPhysics, 'Rapier environmental physics unavailable');
assert.ok(g.playerRig.root.userData.oathHelmLoaded, 'original Blender GLB not attached to player');
const triCount=()=>{let total=0;g.world.group.traverse(o=>{if(o instanceof T.Mesh)total+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o instanceof T.InstancedMesh?o.count:1)});return total;};
setPublicSceneryLOD(g.world.group,false);const high=triCount();const changed=setPublicSceneryLOD(g.world.group,true);const low=triCount();
assert.ok(changed>0&&low<high*.8,'public LOD did not reduce geometry');
console.log('Scene triangles high → optimized',high,low,'changed meshes',changed);

await Promise.all(maps);
console.log('Decoded in',Math.round(performance.now()-start),'ms');
const r=g.renderer;
const file=(name)=>fs.writeFileSync(out+'/'+name+'.jpg',r.domElement.toBuffer('image/jpeg',94));
const render=(name)=>{r.render(g.scene,g.camera);file(name);};
const sim=(steps)=>{for(let i=0;i<steps;i++){
  g.elapsed+=1/30;g.updatePlaying(1/30);g.updatePlayingCamera(1/30);g.perform(1/30);g.updateWeather(1/30);g.updateParticles(1/30);g.environmentPhysics?.step(1/30);
  if(g.impactLife>0){g.impactLife-=1/30;g.impactRing.scale.setScalar(.4+(1-g.impactLife/.52)*6.45);g.impactRing.visible=g.impactLife>0;}
  g.impactLight.intensity*=.48;
}};
g.startPlaying(false);sim(22);render('spawn');
const initial=g.environmentPhysics.stats().remainingVessels;
assert.equal(initial,6);assert.equal(g.environmentPhysics.breakAlong(-3.6,25.2,-3.6,24.3),1);sim(8);render('rapier-debris');assert.ok(g.environmentPhysics.stats().active>0);
g.keys.add('KeyW');
const times=[];
for(let i=0;i<21;i++){
  const t=performance.now();sim(1);r.render(g.scene,g.camera);times.push(performance.now()-t);
}
g.keys.clear();
assert.ok(g.pz<27);
console.log('Walking frame time in ms, median',times.sort((a,b)=>a-b)[10].toFixed(2),'RSS MB',Math.round(process.memoryUsage().rss/1048576));
g.toggleLockOn();
assert.ok(g.lockedEnemyId!==null);
g.bufLight=.2;sim(5);assert.equal(g.combatSM.state,'light_attack');render('swing');
for(const [id,def] of Object.entries(BIOMES)){
  g.travelToBiome(id);sim(12);
  assert.equal(g.boss.def.id,def.bossId);
  render(id);
  const b=g.boss;
  g.px=.67;g.pz=b.z+5;
  g.playerRig.root.position.set(g.px,0,g.pz);
  g.updateBoss(1/30,false);assert.equal(g.mode,'boss_intro');
  g.updateBossIntroCinematic(1.55);g.perform(1/30);render(b.def.id);
  g.finishBossIntro();g.lockedEnemyId='boss';
  sim(18);assert.ok(b.active);
  console.log(id,b.def.id,b.state,r.tris);
  render('fight-'+id);
  if(id==='forgotten_kingdom'&&process.argv.includes('--film')){
    fs.mkdirSync(out+'/film',{recursive:true});
    for(let n=0;n<126;n++){
      if(n===3||n===44||n===85)g.keys.add('KeyW');
      if(n===15||n===54||n===97)g.keys.clear();
      if([12,18,24,53,60,66,100,108].includes(n))g.bufLight=.22;
      if(n===34||n===75)g.bufDodge=.16;
      if(n===83)g.bufSpell=.24;
      sim(2);
      render('film/'+String(n).padStart(4,'0'));
      if(n%30===0)console.log('duel',n,g.hp,b.hp,g.combatSM.state);
    }
    assert.ok(b.hp<b.maxHp,'recorded strike failed to damage boss');
  }
}
g.dispose();
