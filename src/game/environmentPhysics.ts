// Original, purely cosmetic Rapier environmental physics. Neither actor
// colliders nor combat damage, movement, save state or paths are changed.
import * as T from 'three';
import type * as Rapier from '@dimforge/rapier3d-compat';
import type { GameTextureSet } from './textures';

type Api=typeof Rapier;
type Rigid=Rapier.RigidBody;
type PhysicsPiece={body:Rigid;time:number;scale:number;slot:number};
type Vessel={mesh:T.Mesh;x:number;z:number;broken:boolean};
export const MAX_PIECES=28;
const STEP=1/60;
let ready:Promise<Api>|undefined;
export function loadRapier(){
  return ready??=(import('@dimforge/rapier3d-compat').then(async mod=>{await mod.init();return mod;})
      .catch(error=>{ready=undefined;throw error;}));
}
function segmentDistance(px:number,pz:number,ax:number,az:number,bx:number,bz:number){
  const dx=bx-ax,dz=bz-az,len=dx*dx+dz*dz;
  const t=len<1e-8?0:T.MathUtils.clamp(((px-ax)*dx+(pz-az)*dz)/len,0,1);
  return Math.hypot(px-ax-dx*t,pz-az-dz*t);
}

export class EnvironmentPhysics{
  readonly root=new T.Group();
  private world:Rapier.World;
  private vessels:Vessel[]=[];
  private pieces:PhysicsPiece[]=[];
  private accum=0;
  private rng=10891;
  private readonly matrix=new T.Matrix4();
  private readonly dummy=new T.Object3D();
  private readonly potGeo:T.LatheGeometry;
  private readonly potMat:T.MeshStandardMaterial;
  private readonly fragmentGeo=new T.DodecahedronGeometry(1,0);
  private readonly fragmentMat:T.MeshStandardMaterial;
  private readonly shards:T.InstancedMesh;
  constructor(private readonly api:Api,tex:GameTextureSet,private readonly limit=MAX_PIECES){
    this.root.name='oath_environment_physics';
    this.world=this.makeWorld();
    this.potGeo=new T.LatheGeometry([
      [.001,.018],[.18,.018],[.22,.06],[.30,.21],[.326,.34],[.30,.47],[.22,.56],[.17,.60],[.18,.66],[.21,.68],[.21,.72],[.155,.72],[.145,.67]
    ].map(([x,y])=>new T.Vector2(x,y)),22);
    this.potMat=new T.MeshStandardMaterial({color:0xa76548,map:tex.masonryMap,normalMap:tex.masonryNormal,normalScale:new T.Vector2(.21,.21),roughness:.91,metalness:0,side:T.DoubleSide});
    this.fragmentMat=new T.MeshStandardMaterial({color:0xb18a70,map:tex.masonryMap,roughness:.92});
    this.shards=new T.InstancedMesh(this.fragmentGeo,this.fragmentMat,this.limit);
    this.shards.name='rapier_vessel_fragments';this.shards.frustumCulled=false;this.shards.castShadow=false;
    this.shards.receiveShadow=true;this.root.add(this.shards);
    this.updateInstances();
  }
  private makeWorld(){
    const w=new this.api.World({x:0,y:-9.81,z:0});w.timestep=STEP;
    w.createCollider(this.api.ColliderDesc.cuboid(160,.1,160).setTranslation(0,-.1,0).setFriction(.83).setRestitution(.18));
    return w;
  }
  private random(){this.rng=(Math.imul(this.rng,1664525)+1013904223)>>>0;return this.rng/4294967296}
  reset(spawnX:number,spawnZ:number){
    this.world.free();this.world=this.makeWorld();this.pieces=[];this.accum=0;
    for(const v of this.vessels)v.mesh.removeFromParent();
    this.vessels=[];
    // Along courtyard edges, visible directly from the spawn but outside its path.
    for(const [x,z,k] of [[-3.6,-3.5,1],[3.6,-3.7,.92],[-4.0,-4.4,.68],[4.1,-4.6,.76],[-3.2,-9,.8],[3.3,-9.1,1.08]]){
      const mesh=new T.Mesh(this.potGeo,this.potMat);mesh.name='breakable_urn';mesh.castShadow=true;mesh.receiveShadow=true;
      mesh.position.set(spawnX+x,0,spawnZ+z);mesh.scale.setScalar(k);
      this.root.add(mesh);this.vessels.push({mesh,x:spawnX+x,z:spawnZ+z,broken:false});
    }
    this.updateInstances();
  }
  private spawn(x:number,y:number,z:number,s:number,vx:number,vy:number,vz:number){
    // Recycle oldest pieces instead of creating an unbounded physics world.
    if(this.pieces.length>=this.limit){
      const old=this.pieces.shift()!;this.world.removeRigidBody(old.body);
    }
    const used=new Set(this.pieces.map(p=>p.slot));let slot=0;while(used.has(slot))slot++;
    const body=this.world.createRigidBody(this.api.RigidBodyDesc.dynamic()
      .setTranslation(x,y,z).setLinvel(vx,vy,vz).setAngvel({x:(this.random()-.5)*9,y:(this.random()-.5)*13,z:(this.random()-.5)*12})
      .setLinearDamping(.14).setAngularDamping(.35).setCcdEnabled(true).setCanSleep(true));
    this.world.createCollider(this.api.ColliderDesc.cuboid(s*.8,s*.56,s*.71).setDensity(1.8).setFriction(.75).setRestitution(.22),body);
    this.pieces.push({body,time:2.8+this.random()*.8,scale:s,slot});
  }
  burst(x:number,z:number,strength=1,count=9){
    for(let i=0;i<count;i++){
      const a=this.random()*Math.PI*2,r=this.random()*.24,s=.075+this.random()*.09;
      this.spawn(x+Math.cos(a)*r,.13+this.random()*.35,z+Math.sin(a)*r,s,
        Math.cos(a)*(1.3+this.random()*3.6)*strength,(1.1+this.random()*2.4)*strength,Math.sin(a)*(1.3+this.random()*3.6)*strength);
    }
  }
  breakAlong(ax:number,az:number,bx:number,bz:number){
    let broken=0;
    for(const v of this.vessels){
      if(v.broken||segmentDistance(v.x,v.z,ax,az,bx,bz)>.48)continue;
      v.broken=true;v.mesh.visible=false;this.burst(v.x,v.z,1,10);broken++;
    }
    return broken;
  }
  step(dt:number){
    if(!Number.isFinite(dt)||dt<=0||!this.pieces.length)return;
    this.accum=Math.min(this.accum+dt,STEP*4);
    while(this.accum>=STEP){this.world.step();this.accum-=STEP;}
    for(let i=this.pieces.length-1;i>=0;i--){
      const p=this.pieces[i];
      p.time-=Math.min(dt,.1);
      if(p.time<=0){this.world.removeRigidBody(p.body);this.pieces.splice(i,1);}
    }
    this.updateInstances();
  }
  private updateInstances(){
    this.dummy.position.set(0,-40,0);this.dummy.quaternion.identity();this.dummy.scale.setScalar(.00001);this.dummy.updateMatrix();
    for(let i=0;i<this.limit;i++)this.shards.setMatrixAt(i,this.dummy.matrix);
    for(const p of this.pieces){
      const t=p.body.translation(),q=p.body.rotation();
      this.dummy.position.set(t.x,t.y,t.z);this.dummy.quaternion.set(q.x,q.y,q.z,q.w);
      this.dummy.scale.set(p.scale,p.scale*.68,p.scale*.84);this.dummy.updateMatrix();
      this.shards.setMatrixAt(p.slot,this.dummy.matrix);
    }
    this.shards.instanceMatrix.needsUpdate=true;
  }
  stats(){return {active:this.pieces.length,remainingVessels:this.vessels.filter(v=>!v.broken).length,positions:this.pieces.map(p=>p.body.translation())}}
  dispose(){
    this.root.removeFromParent();this.world.free();this.pieces=[];this.vessels=[];
    this.potGeo.dispose();this.potMat.dispose();this.fragmentGeo.dispose();this.fragmentMat.dispose();this.shards.dispose();
    this.root.clear();
  }
}
