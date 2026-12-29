// Deterministic, offscreen simulation test. Renders the actual game scene using
// the compatibility path and a native canvas, independently of any browser UI.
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
const start=performance.now();
const gate=Promise.withResolvers();
const g=new AshenGameEngine({clientWidth:1280,clientHeight:720,appendChild:noop},
  createInitialSaveState(),{...DEFAULT_SETTINGS,muted:true},
  {onModeChange:noop,onArtReady:gate.resolve,onHudUpdate:noop,onOpenSanctuary:noop,onSaveChange:noop});
assert.ok(await gate.promise);
await Promise.all(maps);
console.log('Decoded in',Math.round(performance.now()-start),'ms');
const r=g.renderer;
const file=(name)=>fs.writeFileSync(out+'/'+name+'.jpg',r.domElement.toBuffer('image/jpeg',94));
const render=(name)=>{r.render(g.scene,g.camera);file(name);};
const sim=(steps)=>{for(let i=0;i<steps;i++){
  g.elapsed+=1/30;g.updatePlaying(1/30);g.updatePlayingCamera(1/30);g.perform(1/30);g.updateWeather(1/30);g.updateParticles(1/30);
  if(g.impactLife>0){g.impactLife-=1/30;g.impactRing.scale.setScalar(.4+(1-g.impactLife/.52)*6.45);g.impactRing.visible=g.impactLife>0;}
  g.impactLight.intensity*=.48;
}};

g.audio.unlock=noop;
const original=structuredClone(g.save);
g.enterTrial('training');sim(2);
assert.equal(g.trial,'training');assert.equal(g.enemies.filter(e=>e.state!=='dead').length,1);
const pz=g.pz;g.stick(.1,-1);g.look(18,-8);g.action('light');sim(3);
assert.ok(g.pz<pz&&g.camYaw!==0);assert.equal(g.combatSM.state,'light_attack');sim(16);
g.action('jump');sim(4);assert.ok(g.height>0);g.action('dodge');g.look(3,10);sim(2);
assert.equal(g.combatSM.state,'dodge');g.stick(0,0);sim(32);assert.equal(g.height,0);
g.action('block');sim(3);assert.equal(g.combatSM.state,'block');g.action('block',false);sim(3);
g.action('heavy');sim(30);g.action('heavy',false);sim(3);assert.ok(g.strikePower>1.75);sim(36);
g.action('lock');assert.ok(g.lockedEnemyId!==null);g.action('weapon');assert.equal(g.save.equippedWeaponId,'cinder_greatsword');
for(const id of g.save.unlockedWeapons){g.equipNow(id);assert.equal(g.save.equippedWeaponId,id);}
g.equipNow('dusk_bow');g.action('light');sim(7);assert.ok(g.shot);sim(20);
g.equipNow('ashen_longsword');
for(const action of ['dash','thunder','frost','inferno','clone','ultimate']){
 g.action(action);sim(1);assert.ok(action==='ultimate'?g.boost>0:g.cds[action]>0,action);sim(16);
}
g.action('heavy');g.stick(0,1);g.action('block');g.onWindowBlur();assert.equal(g.mode,'paused');assert.equal(g.stickZ,0);assert.equal(g.charge,-1);assert.equal(g.guarding,false);
g.setMode('playing');g.setMode('title');assert.deepEqual(g.save,original);
console.log('Training, simultaneous simulation inputs, bow, specials, charge, guard, interruption and story recovery passed');
g.enterTrial('explore');sim(2);assert.equal(g.candidates(100).length,0);g.setMode('title');
g.enterTrial('duel');sim(2);let e=g.enemies[0];e.z=g.pz-2.2;e.x=g.px;g.action('parry');sim(3);assert.ok(g.damagePlayer(22,'physical',e.x,e.z,false,true));e.state='stagger';e.stateTimer=2;sim(13);
g.action('finish');sim(17);assert.ok(e.hp<e.maxHp);sim(30);
for(let i=0;i<24&&g.mode==='playing';i++){g.action('light');sim(14);}
assert.equal(g.mode,'victory');g.setMode('title');console.log('Counter, duel and victory passed');
g.enterTrial('survival');sim(2);assert.equal(g.candidates(100).length,2);
for(let wave=1;wave<=3;wave++){
 for(const e of g.enemies)if(e.state!=='dead')g.damageEnemy(e,9000,50,false);
 sim(63);
}
assert.equal(g.mode,'victory');g.setMode('title');
g.enterTrial('endless');sim(2);g.damagePlayer(9000,'physical',g.px,g.pz,false,false);assert.equal(g.hp,0);g.respawnPlayer(true);assert.ok(g.hp>0);g.setMode('title');console.log('Exploration, survival, death and respawn passed');
g.enterTrial('rush');sim(1);assert.equal(g.mode,'boss_intro');g.finishBossIntro();g.action('lock');
g.equipNow('sovereign_blade');
for(let i=0;i<145&&g.boss.state!=='dead'&&g.hp>0;i++){
 const dist=Math.hypot(g.px-g.boss.x,g.pz-g.boss.z);g.stick(0,dist>4.1?-1:0);
 if(g.hp<155&&g.flasks>0)g.action('heal');
 else if(g.soul>=100)g.action('ultimate');
 else if(g.boss.state==='windup'&&g.boss.stateTimer<.27)g.action('dodge');
 else if(dist<5)g.action(i%4===0?'thunder':'light');
 sim(6);
}
console.log('Rush first guardian player HP',g.hp,'boss HP',g.boss.hp,'phase',g.boss.phase);
assert.equal(g.boss.state,'dead');sim(70);assert.equal(g.wave,2);g.setMode('title');assert.deepEqual(g.save,original);
g.dispose();console.log('Boss defeat, next guardian and return to story passed');
