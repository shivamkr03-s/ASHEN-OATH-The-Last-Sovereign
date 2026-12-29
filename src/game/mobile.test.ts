import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buttons} from './layout';
import {defaults,analog,velocity} from './mobile';
import {createInitialSaveState,serializeSave,deserializeSave} from './rules';
test('stick dead zone, analog speed and direction',()=>{
 assert.deepEqual(analog(3,0,42,.12,1),{x:0,z:0});
 assert.equal(analog(-50,0,42,.12,1).x,-1);
 const {x,z}=analog(100,100,42,.12,1);
 assert.ok(Math.abs(Math.hypot(x,z)-1)<.001);
 assert.ok(velocity(.35,false,false,false,true)<velocity(.7,false,false,false,true));
 assert.equal(velocity(1,false,false,false,true),11.8);
 assert.equal(velocity(1,true,false,false,true),2.9);
});
test('V5 gear and progress survive V6 starter weapon migration',()=>{
 const s=createInitialSaveState();s.level=27;s.shards=1355;s.unlockedWeapons=['ashen_longsword','astral_staff'];s.equippedWeaponId='astral_staff';
 const v=deserializeSave(serializeSave(s))!;
 assert.equal(v.level,27);assert.equal(v.shards,1355);assert.equal(v.equippedWeaponId,'astral_staff');assert.ok(v.unlockedWeapons.includes('dusk_bow'));
});
for(const [w,h] of [[640,360],[740,360],[800,360],[844,390],[915,412],[932,430],[1024,768],[1440,900]]){
 test('touch circles stay separated at '+w+' × '+h,()=>{
  for(const layout of ['Two fingers','Three fingers','Four fingers'])for(const left of [true,false]){
    const a=Object.entries(buttons(w,h,{...defaults,layout,left}));
    for(const [i,p] of a){
      assert.ok(p.x>p.size/2&&p.x<w-p.size/2&&p.y>p.size/2&&p.y<h-p.size/2);
      for(const [j,q] of a)if(i<j)assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=(p.size+q.size)/2,i+' / '+j);
    }
  }
 });
}

test('an edited attack control stays clear of jump on a shorter screen',()=>{
  const {light,jump}=buttons(915,412,{...defaults,buttons:{light:{size:1,x:.89,y:.825,opacity:.9}}});
  assert.ok(Math.hypot(light!.x-jump!.x,light!.y-jump!.y)>=(light!.size+jump!.size)/2);
});

import {equippedArmor,reinforce,learnTalent} from './rules';
test('armor and branching skills charge once and persist',()=>{
 const s={...createInitialSaveState(),shards:1000};
 assert.equal(learnTalent(s,'surge'),s);
 const t=learnTalent(learnTalent(s,'focus'),'surge');
 assert.equal(t.shards,500);assert.equal(learnTalent(t,'focus'),t);
 const next=reinforce(t,t.equippedArmorId);
 const saved=deserializeSave(serializeSave(next))!;
 assert.equal(saved.shards,370);assert.equal(equippedArmor(saved).defense,equippedArmor(s).defense+5);
 assert.deepEqual(saved.talents,['focus','surge']);
});
