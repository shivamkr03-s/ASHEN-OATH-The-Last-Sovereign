import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildPlayerKnight, buildEnemyModel, buildBossModel, buildLyraSpirit, buildForgottenBlacksmith } from './models';
import { poseForgedGait } from './forgedActors';
import { BOSSES, ARMORS } from './catalog';
import type { GameTextureSet } from './textures';

const texture=new T.Texture(), normal=new T.CanvasTexture({} as HTMLCanvasElement);
const tex={armorMap:texture,armorNormal:normal,armorRough:normal,clothMap:texture,contactShadow:normal,softGlow:normal,gothicWallMap:texture,gothicWallNormal:texture,stoneRough:texture} as GameTextureSet;
const count=(root:T.Object3D)=>{
  let tris=0,meshes=0;
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    meshes++;
    const p=o.geometry.attributes.position;
    assert.ok(p?.count>0);
    for(const n of p.array)assert.ok(Number.isFinite(n),'invalid vertex');
    tris+=(o.geometry.index?.count??p.count)/3;
  });
  return {tris,meshes};
};
test('forged player keeps neutral weapon socket, active gear references and animation roots',()=>{
  const rig=buildPlayerKnight(tex,'ashen_longsword','fallen_knight');
  const {weaponMount,body,head,forgedJoints}=rig;
  assert.ok(forgedJoints?.rightElbow instanceof T.Bone);
  assert.ok(forgedJoints?.leftKnee instanceof T.Bone);
  body.updateMatrixWorld(true);
  const initial=weaponMount.getWorldPosition(new T.Vector3());
  assert.ok(initial.distanceTo(new T.Vector3(.34,.93,.12))<1e-6);
  poseForgedGait(rig,Math.PI/2,1,.1);
  assert.ok(forgedJoints.rightKnee.rotation.x>.1);
  assert.ok(weaponMount.getWorldPosition(new T.Vector3()).distanceTo(initial)>.005);
  poseForgedGait(rig,0,0,.016,true);
  assert.ok(weaponMount.getWorldPosition(new T.Vector3()).distanceTo(initial)<1e-6);
  rig.setWeapon('dawn_guard');rig.setArmor(Object.keys(ARMORS)[1]);
  assert.ok(weaponMount.children.length>0);assert.equal(head.parent,body);
  const n=count(rig.root);assert.ok(n.tris<45000);assert.ok(n.meshes<135);
  console.log('forged player',n);
});
test('all original enemy variants and five boss rigs have finite geometry and articulated knee joints',()=>{
  for(const type of ['knight','vanguard','archer','sorcerer'] as const){
    const r=buildEnemyModel(tex,type,'#8c8a86');assert.ok(r.forgedJoints);console.log(type,count(r.root));
  }
  for(const boss of Object.values(BOSSES)){
    const r=buildBossModel(tex,boss);assert.ok(r.forgedJoints);assert.equal(r.emissiveMeshes.length,2);console.log(boss.id,count(r.root));
  }
});
test('original NPCs are fully finite and remain independent objects',()=>{
  const lyra=buildLyraSpirit(tex),smith=buildForgottenBlacksmith(tex);
  assert.ok(lyra.getObjectByName('lyra_orb'));assert.ok(count(lyra).meshes>5);assert.ok(count(smith).meshes>5);
});
