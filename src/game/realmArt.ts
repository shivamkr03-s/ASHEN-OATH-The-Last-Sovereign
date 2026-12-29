import * as T from 'three';
import {GLTFLoader, type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {buildWeaponMesh, type ArticulatedRig} from './models';
import {ARMORS, WEAPONS} from './catalog';
import type {GameTextureSet} from './textures';
import type {CombatStateMachine} from './combatStateMachine';
import type {BuiltBiomeWorld} from './world';
import {assetUrl} from './assetUrl';

export type RealmArt=Record<string,GLTF>;

const sceneryLow=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
const sceneryHigh=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
// Geometry switching is isolated to loaded public scenery meshes. Actors,
// hitboxes, meshes used by gameplay, textures and world transforms stay intact.
export function setPublicSceneryLOD(root:T.Object3D,low:boolean){
  let changes=0;
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const target=(low?sceneryLow:sceneryHigh).get(o.geometry);
    if(target){o.geometry=target;changes++;}
  });
  return changes;
}

// Packed, mesh-optimized game data. No external glTF resources or network dependencies.
export async function readRealm(compatibility=false,progress?:(value:number)=>void):Promise<RealmArt>{
  const request=await fetch(assetUrl('/assets/world/citadel.realm'));
  if(!request.ok || !request.body) throw Error('World archive unavailable');
  const unpacked=request.body.pipeThrough(new DecompressionStream('gzip'));
  const data=await new Response(unpacked).arrayBuffer();
  progress?.(0);let done=0;
  let offset=4+new DataView(data).getUint32(0,true);
  const index:[string,number][]=JSON.parse(new TextDecoder().decode(data.slice(4,offset)));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const art:RealmArt={};
  await Promise.all(index.map(async ([id,size])=>{
    const part=data.slice(offset,offset+=size);
    const model=await loader.parseAsync(part,'');
    model.scene.traverse(o=>{
      if(o instanceof T.Mesh){
        o.receiveShadow=true;
        o.castShadow=true;
        if(o instanceof T.SkinnedMesh)o.frustumCulled=false;
        o.userData.libraryGeometry=true;
        const m=o.material as T.MeshStandardMaterial;
        if(m.map)m.map.anisotropy=4;
        if(id==='fern'){m.transparent=false;m.alphaTest=.45;m.side=T.DoubleSide;}
      }
    });
    art[id]=model;progress?.(Math.round(++done/index.length*100));
  }));
  // Low-detail indices are regenerated exclusively from the eight public CC0
  // props. They preserve UV/normal attributes; no restricted actor data.
  try {
    const lod=await fetch(assetUrl('/assets/world/scenery-lod.bin'));
    if(lod.ok&&lod.body){
      const values=new Uint32Array(await new Response(lod.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      let pointer=0;const pairs:Array<[T.BufferGeometry,T.BufferGeometry]>=[];
      for(const [name] of index)art[name].scene.traverse(o=>{
        if(!(o instanceof T.Mesh))return;
        const old=o.geometry as T.BufferGeometry;
        const count=values[pointer++],indices=values.subarray(pointer,pointer+=count);
        if(!count||count%3||indices.length!==count||indices.some(i=>i>=old.attributes.position.count))throw Error('Invalid scenery LOD');
        if(count===(old.index?.count??old.attributes.position.count))return;
        const refs:number[]=[],lookup=new Map<number,number>(),next=new T.BufferGeometry();
        const remap=indices.map(oldIndex=>{
          let i=lookup.get(oldIndex);
          if(i===undefined){i=refs.length;refs.push(oldIndex);lookup.set(oldIndex,i);}
          return i;
        });
        next.setIndex(new T.BufferAttribute(remap,1));
        for(const [key,attr] of Object.entries(old.attributes)){
          const size=attr.itemSize,a=new Float32Array(refs.length*size);
          for(let j=0;j<refs.length;j++)for(let c=0;c<size;c++)a[j*size+c]=attr.getComponent(refs[j],c);
          next.setAttribute(key,new T.BufferAttribute(a,size));
        }
        next.computeBoundingSphere();next.computeBoundingBox();pairs.push([old,next]);
      });
      if(pointer!==values.length)throw Error('Unexpected scenery LOD range');
      for(const [hi,lo] of pairs){sceneryLow.set(hi,lo);sceneryHigh.set(lo,hi);}
    }
  } catch {/* Full-detail CC0 geometry remains the safe fallback. */}
  // Original Blender-authored helmet is public-safe, separate from the
  // eight CC0 scenery chunks. If it cannot load, existing original geometry
  // remains playable without changing scene state.
  try {
    const glb=await loader.loadAsync(assetUrl('/assets/forged/oath-helm.glb'));
    glb.scene.traverse(o=>{if(o instanceof T.Mesh){o.userData.libraryGeometry=true;o.castShadow=true;o.receiveShadow=true;}});
    art.forged_helm=glb;
  } catch { /* lightweight original fallback is already constructed */ }
  return art;
}

export function disposeRealm(art:RealmArt){
  const resources=new Set<T.Texture|T.BufferGeometry|T.Material>();
  for(const {scene} of Object.values(art))scene.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    resources.add(o.geometry);
    const lod=sceneryLow.get(o.geometry)??sceneryHigh.get(o.geometry);if(lod)resources.add(lod);
    for(const m of [o.material].flat()){
      resources.add(m);
      for(const prop of Object.values(m))if(prop instanceof T.Texture)resources.add(prop);
    }
  });
  resources.forEach(r=>r.dispose());
}

const Y=new T.Vector3(0,1,0);
const point=new T.Vector3(),q=new T.Quaternion(),aim=new T.Quaternion();
const looks:Record<string,string[]>={
  hero:['idle_sword','km_walk_forward_inplace','km_attack_slash_sword','km_attack_overhead','km_hit_front','km_death_backward_inplace','km_battle_cry'],
  hunter:['km_idle_combat_spear','km_walk_forward_inplace','km_attack_thrust','km_attack_combo_spear','km_hit_front_inplace','km_death_backward_inplace'],
  seer:['km_idle_combat_staff','km_walk_forward_inplace','km_cast_bolt','km_cast_circle_summon','km_hit_front_inplace','km_death_backward_inplace'],
  warden:['Watch','Tripod_March','Sounding_Sweep','Great_Toll','Brace','Pilgrim_Kneel','Wake'],
  king:['Graze_Watch','Tread','Antler_Reap','Orchard_Charge','Orchard_Shudder','Windbreak','Orchard_Shudder'],
  leviathan:['Glide','Glide','Undertow_Draw','Pressure_Pulse','Spiral_Flare','Sounding_Dive','Unseal'],
};
const roles: Record<string,[string,number,string]>={
  player:['hero',1.08,'#fff8ee'],knight:['hero',1.09,'#b9a598'],vanguard:['hunter',1.96,'#ffe2b5'],
  archer:['hunter',1.42,'#acc6bb'],sorcerer:['seer',1.18,'#b0a1cd'],
  lyra:['seer',1.12,'#c6e1ff'],smith:['hero',1.09,'#bd947b'],
  last_sovereign:['hero',2.74,'#a79484'],frozen_titan:['hero',2.96,'#98d4ff'],
  iron_colossus:['warden',1.12,'#ffffff'],hollow_forest_king:['king',1.3,'#fff4de'],abyssal_leviathan:['leviathan',1.14,'#ffffff'],
};

// Fasten a fan of tapered, creased cloth to the upper spine. All vertices are
// updated in bone-local coordinates, so turns and changes in pose carry the hem.
function mantle(skin:T.Object3D,tex:GameTextureSet,shade:string) {
  const spine=skin.getObjectByName('spine_03')!;
  const geo=new T.PlaneGeometry(1,1,18,23);
  const mat=new T.MeshStandardMaterial({color:shade,map:tex.clothMap,roughness:.88,side:T.DoubleSide});
  mat.emissive.set(shade);mat.emissiveIntensity=.105;
  mat.emissiveMap=tex.clothMap;
  const cloth=new T.Mesh(geo,mat);
  const hanger=new T.Group();
  hanger.position.set(0,1.49,-.168);
  skin.add(hanger);skin.updateMatrixWorld(true);spine.attach(hanger);hanger.add(cloth);
  cloth.castShadow=cloth.receiveShadow=true;
  cloth.frustumCulled=false;
  const v=geo.attributes.position,uv=geo.attributes.uv;
  let wind=.1;
  function simulate(t:number,speed:number,dt:number){
    wind=T.MathUtils.damp(wind,speed,5,dt);
    for(let i=0;i<v.count;i++){
      const u=uv.getX(i)-.5,f=1-uv.getY(i);
      const fold=Math.cos(28*u+.7*Math.sin(5*f-t*3.8));
      const wave=Math.sin(7*f-4*t+2*u);
      const x=u*(.422+.45*f)+.135*f*f*wave;
      const y=-f*(1.17-.31*wind*wind)+.06*u*u+.023*fold+(.042*Math.sin(71*u)+.05*wave)*f**7;
      const z=-.038-.056*fold-.23*Math.sin(f*2.25)-f*f*(.09+.87*wind+.113*wave);
      v.setXYZ(i,x,y,z);
    }
    v.needsUpdate=true;geo.computeVertexNormals();
  }
  simulate(0,0,.01);
  return {cloth,simulate};
}

function addCrown(skin:T.Object3D,frost:boolean){
  const head=skin.getObjectByName('head')!;
  const crown=new T.Group();
  const metal=new T.MeshStandardMaterial({color:frost?'#bbeaff':'#986b36',metalness:.81,roughness:.36,emissive:frost?'#104768':'#431705'});
  const rim=new T.Mesh(new T.CylinderGeometry(.183,.172,.075,24,1,true),metal);crown.add(rim);
  for(let i=0;i<11;i++){
    const angle=i/11*Math.PI*2,h=i%2===0?.22:.145;
    const spike=new T.Mesh(new T.ConeGeometry(.048,h,4),metal);
    spike.position.set(.188*Math.sin(angle),h*.52,.188*Math.cos(angle));
    spike.rotation.set(.24*Math.cos(angle),angle,-.24*Math.sin(angle));
    crown.add(spike);
  }
  crown.scale.setScalar(.82);crown.position.set(0,1.735,.01);skin.add(crown);skin.updateMatrixWorld(true);head.attach(crown);
}

export class Character {
  readonly skin:T.Object3D;
  readonly socket?:T.Object3D;
  private mixer:T.AnimationMixer;
  private actions=new Map<string,T.AnimationAction>();
  private current?:T.AnimationAction;
  private time=0;
  private cape?:ReturnType<typeof mantle>;
  private gear?:T.Group;
  private baseWeapon?:T.Object3D;
  private armorId='';
  private weaponId='';
  private offhand?:T.Group;
  private clips:string[];
  private mats:T.MeshStandardMaterial[]=[];
  private originalLight=new Map<T.MeshStandardMaterial,[T.Color,number]>();
  private previousPos=new T.Vector3();
  private lastFacing=0;
  private hero:boolean;
  private flash=0;
  private timer=0;
  constructor(art:RealmArt,private root:T.Group,private role:string,tex:GameTextureSet, rig?:ArticulatedRig){
    const [id,size,tint]=roles[role];
    this.hero=id==='hero';
    this.clips=looks[id];
    const gltf=art[id];
    this.skin=clone(gltf.scene);
    this.skin.name='sculpt_'+role;
    this.mixer=new T.AnimationMixer(this.skin);
    for(const a of gltf.animations)this.actions.set(a.name,this.mixer.clipAction(a));
    this.skin.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      const m=o.material=o.material.clone() as T.MeshStandardMaterial;
      m.color.multiply(new T.Color(tint));
      m.envMapIntensity=this.hero?1.42:1;
      if(this.hero){
        m.metalness=Math.max(.39,m.metalness);
        m.roughness=Math.min(.83,m.roughness);
      }
      if(role==='last_sovereign'){m.color.multiplyScalar(1.5);m.emissive.set('#401709');m.emissiveIntensity=.24;}
      if(role==='lyra'){
        m.emissive.set('#548ab9');m.emissiveIntensity=.42;
        m.emissiveMap=m.map;m.color.multiplyScalar(1.65);
      }
      if(role==='frozen_titan'){m.emissive.set('#103149');m.emissiveIntensity=.6;}
      this.originalLight.set(m,[m.emissive.clone(),m.emissiveIntensity]);this.mats.push(m);
    });
    this.socket=this.skin.getObjectByName('weapon_r');
    this.baseWeapon=this.skin.getObjectByName('Longsword_Equipped');
    if(rig){rig.body.visible=false;}
    if(role==='lyra'||role==='smith'){
      root.children.forEach((node,i)=>{
        if(node instanceof T.Mesh && (role==='lyra'?i<5:i<9))node.visible=false;
      });
    }
    if(role==='player'||role==='last_sovereign'||role==='frozen_titan'){
      this.cape=mantle(this.skin,tex,role==='frozen_titan'?'#4277a4':'#bb2030');
      if(role!=='player')addCrown(this.skin,role==='frozen_titan');
    }
    if(this.socket&&role==='smith'){
      if(this.baseWeapon)this.baseWeapon.visible=false;
      this.socket.add(art.hammer.scene.clone());
    }
    if(this.socket&&role==='last_sovereign'){
      this.socket.scale.set(1.6,1.75,1.6);
    }
    if(this.socket&&role==='frozen_titan'){
      this.baseWeapon!.visible=false;
      this.gear=buildWeaponMesh(WEAPONS.glacial_halberd);
      this.gear.scale.setScalar(.59);
      this.socket.add(this.gear);
    }
    this.skin.scale.setScalar(size);
    this.skin.position.y=.033;
    this.root.add(this.skin);
    this.previousPos.copy(root.position);
    this.lastFacing=root.rotation.y;
    this.play(this.clips[0],.01);
  }
  equip(weapon:string,armor:string){
    if(this.role!=='player' || !this.socket)return;
    if(armor!==this.armorId){
      this.armorId=armor;
      const def=ARMORS[armor]??ARMORS.fallen_knight;
      const tint=new T.Color(def.primaryColor).lerp(new T.Color('#fff5de'),.68);
      for(const m of this.mats)if(!/Longsword/.test(m.name))m.color.copy(tint);
      if(this.cape){
        const m=this.cape.cloth.material;
        m.color.set(armor==='fallen_knight'?'#e53940':def.capeColor).offsetHSL(0,.04,.08);
        m.emissive.copy(m.color);
      }
    }
    if(weapon===this.weaponId)return;
    this.weaponId=weapon;
    if(this.gear){this.socket.remove(this.gear);releaseObject(this.gear);}
    this.gear=undefined;
    if(this.offhand){this.offhand.removeFromParent();releaseObject(this.offhand);this.offhand=undefined;}
    const hand=this.skin.getObjectByName('weapon_l')??this.skin.getObjectByName('hand_l');
    if(hand&&(weapon==='twin_fangs'||weapon==='dawn_guard')){
      const obj=this.offhand=new T.Group();hand.add(obj);
      if(weapon==='twin_fangs'){obj.add(buildWeaponMesh(WEAPONS.twin_fangs));obj.scale.setScalar(.66);}
      else{
        for(const [r,z,color] of [[.46,0,0xbe9d5f],[.425,.03,0x2c3340],[.16,.07,0xe2bb70]]){
          const rim=new T.Mesh(new T.CylinderGeometry(r,r,.065,24),new T.MeshStandardMaterial({color,metalness:.8,roughness:.34}));
          rim.rotation.z=Math.PI/2;rim.position.x=-z;obj.add(rim);
        }
      }
    }
    const original=weapon==='ashen_longsword';
    if(this.baseWeapon)this.baseWeapon.visible=original;
    if(!original){
      this.gear=buildWeaponMesh(WEAPONS[weapon]??WEAPONS.ashen_longsword);
      if(weapon==='twin_fangs')this.gear.scale.setScalar(.7);
      this.socket.add(this.gear);
    }
  }
  private play(name:string,dt:number,progress?:number,speed=1){
    const next=this.actions.get(name)??this.actions.get(this.clips[0])!;
    if(this.current!==next){
      const previous=this.current;
      previous?.fadeOut(.10);
      next.reset().setEffectiveWeight(1).play();
      if(previous)next.fadeIn(.095);
      this.current=next;
      this.timer=0;
    }
    if(progress!==undefined){
      next.paused=true;
      next.time=T.MathUtils.clamp(progress,0,.998)*next.getClip().duration;
    }else{
      next.paused=false;
      next.setEffectiveTimeScale(speed);
    }
    this.timer+=dt;
    this.time+=dt;
    this.mixer.update(dt);
  }
  // Aim the weapon socket, retaining the animated wrist position. The trace
  // and the drawn blade share the same socket during the damage interval.
  private aimBlade(x:number,y:number,z:number,amount=1){
    if(!this.socket)return;
    this.socket.parent!.getWorldQuaternion(q).invert().multiply(this.root.getWorldQuaternion(aim));
    aim.setFromUnitVectors(Y,point.set(x,y,z).normalize());
    this.socket.quaternion.slerp(q.multiply(aim),amount);
  }
  player(dt:number,sm:CombatStateMachine,speed:number,moving:boolean,flash:number,height=0,charge=-1){
    const state=sm.state;
    const spec=sm.currentSpec;
    const t=spec?T.MathUtils.clamp(sm.actionElapsed/spec.duration,0,1):0;
    const a=Math.sin(Math.PI*t);
    let wind=moving?Math.min(1,speed/8):.02;
    if(state==='light_attack'||state==='heavy_attack'){
      const heavy=state==='heavy_attack';
      const step=spec?.comboStep??1;
      const start=spec!.notifies.find(n=>n.type==='hit_trace_start')!.time;
      const end=spec!.notifies.find(n=>n.type==='hit_trace_end')!.time;
      const f=T.MathUtils.clamp((t-start)/(end-start),0,1);
      const smooth=f*f*(3-2*f);
      const swing=(smooth-.5)*2.28*(step===2?-1:1);
      const progress=t<start?.10+.14*t/start:t>end?.58+.31*(t-end)/(1-end):.24+.34*f;
      this.play(heavy?'km_attack_overhead':step===2?'km_attack_thrust':'km_attack_slash_sword',dt,progress);
      const influence=Math.min(1,t*6,(1-t)*4);
      if(this.weaponId==='dusk_bow')this.aimBlade(0,1,.05);
      else if(this.weaponId==='sylvan_spear')this.aimBlade(.1,.06,1,influence);
      else if(heavy)this.aimBlade(-.16,Math.cos(f*Math.PI*.85),.14+Math.sin(f*Math.PI*.85),influence);
      else this.aimBlade(Math.sin(swing),.32-.54*f,Math.cos(swing),influence);
      wind=.65;
    }else if(state==='dodge'){
      this.play('km_roll_forward_inplace',dt,.135+.72*t);wind=.88;
    }else if(state==='parry')this.play('km_parry_riposte_sword',dt,.1+.5*t);
    else if(state==='block'){this.play('km_block',dt,.3+Math.sin(this.time*3)*.012);this.aimBlade(.56,.82,.15);}
    else if(state==='hurt')this.play('km_hit_front',dt,.15+.58*t);
    else if(state==='dead')this.play(this.clips[5],dt,Math.min(.97,this.timer));
    else if(state==='spell'||state==='heal')this.play('cast_a_spell',dt,.25+.5*t);
    else if(charge>.09){this.play('km_attack_overhead',dt,.14+Math.min(.09,charge*.1));this.aimBlade(.1,1,-.18);}
    else if(height>.1){this.play('km_run_forward_inplace',dt,1.66+height*.12);this.aimBlade(.22,-.12,-.81);}
    else if(moving){
      const dx=this.root.position.x-this.previousPos.x,dz=this.root.position.z-this.previousPos.z;
      const forward=dx*Math.sin(this.root.rotation.y)+dz*Math.cos(this.root.rotation.y);
      const side=dx*Math.cos(this.root.rotation.y)-dz*Math.sin(this.root.rotation.y);
      if(forward<-.6*Math.hypot(dx,dz))this.play('km_walk_backward_inplace',dt,undefined,1.45);
      else if(Math.abs(side)>.76*Math.hypot(dx,dz))this.play('km_walk_left_inplace',dt,undefined,side<0?-1.5:1.5);
      else if(speed<4.2)this.play('km_walk_forward_inplace',dt,undefined,1.45);
      else{
        this.play('km_run_forward_inplace',dt,undefined,Math.max(.9,speed/5.1));
        const action=this.current!;
        if(action.time<1.4||action.time>5.99){action.time=1.42;this.mixer.update(0);}
      }
      this.aimBlade(-.49,-.48,-.76);
    }else{this.play('idle_sword',dt);this.aimBlade(-.85,-.53,.21);}
    if(this.socket)this.socket.scale.setScalar((this.weaponId==='ashen_longsword'?1.59:1)*(state==='dodge'?1-.65*a:1));
    this.previousPos.copy(this.root.position);
    this.finish(dt,wind,flash);
  }
  actor(dt:number,state:string,remaining:number,flash:number,pattern='sweep',intro?:number){
    const c=this.clips;
    const boss=c.length===7&&this.role!=='knight'&&this.role!=='smith';
    const windup=boss?(pattern==='sweep'?.62:.88):this.role==='vanguard'?.68:this.role==='sorcerer'?.72:.52;
    const attack=boss?.42:.28;
    const strike=pattern==='sweep'?c[2]:c[3];
    let wind=.03;
    if(intro!==undefined&&c[6])this.play(c[6],dt,intro);
    else if(state==='dead')this.play(c[5],dt,1-remaining/(boss?1.6:.7));
    else if(state==='stagger')this.play(c[4],dt,.12+.71*(1-remaining/(boss?1.7:1.25)));
    else if(state==='windup'||state==='attack'||state==='recover'){
      const progress=state==='windup'?.1+.25*(1-remaining/windup):state==='attack'?.35+.32*(1-remaining/attack):.67+.30*(1-remaining/(boss?1:.65));
      this.play(strike,dt,progress);
      if(this.hero)this.aimBlade(Math.sin((progress-.45)*8),state==='windup'?1.4:-.15,Math.cos((progress-.45)*8));
      wind=.7;
    }else if(state==='chase'||state==='strafe'){
      this.play(c[1],dt,undefined,boss?1.03:1.46);wind=.55;
    }else{
      this.play(this.role==='lyra'?'km_channel_idle':c[0],dt);
      if(this.hero&&this.role!=='smith')this.aimBlade(-.72,-.51,.46);
    }
    this.finish(dt,wind,flash);
  }
  private finish(dt:number,wind:number,flash:number){
    const turn=Math.min(.4,Math.abs(this.root.rotation.y-this.lastFacing));
    this.lastFacing=this.root.rotation.y;
    if(this.cape){
      this.cape.cloth.visible=this.current?.getClip().name!=='km_roll_forward_inplace';
      this.cape.simulate(this.time,wind+turn,dt);
    }
    if(this.flash!==flash){
      const was=this.flash;
      this.flash=flash;
      if(flash>0||was>0)for(const m of this.mats){
        if(flash>0){m.emissive.setHex(this.role==='player'?0xb52413:0xffab67);m.emissiveIntensity=flash*3.2;}
        else {const [color,level]=this.originalLight.get(m)!;m.emissive.copy(color);m.emissiveIntensity=level;}
      }
    }
  }
  dispose(){
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.skin);
    this.root.remove(this.skin);
    releaseObject(this.skin,true);
  }
}

export function releaseObject(root:T.Object3D,actor=false){
  root.traverse(o=>{
    if(o instanceof T.SkinnedMesh)o.skeleton.dispose();
    if(o instanceof T.Mesh){
      if(!o.userData.libraryGeometry)o.geometry.dispose();
      if(!o.userData.libraryGeometry||actor)for(const m of [o.material].flat())m.dispose();
      if(o instanceof T.InstancedMesh)o.dispose();
    }
  });
}
