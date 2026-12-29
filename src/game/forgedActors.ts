// Original Ashen Oath scene geometry. No external model meshes or textures.
// The visual shells are attached to existing rigid animation pivots: gameplay,
// collision, mount offsets and all combat state remain unchanged.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ArticulatedRig } from './models';

type M = T.MeshStandardMaterial;
type Kind = 'player' | 'knight' | 'vanguard' | 'archer' | 'sorcerer' | 'boss';
type Point = [number, number];

function placed(parent:T.Object3D, g:T.BufferGeometry, m:T.Material, x=0,y=0,z=0) {
  const obj=new T.Mesh(g,m);
  obj.position.set(x,y,z);
  obj.castShadow=true; obj.receiveShadow=true;obj.userData.forgedDetail=true;
  parent.add(obj); return obj;
}

// Smooth radial loft with an elliptical, subtly fluted sagittal profile.
// Shapes are specified in local metres so the existing animation can be reused.
function loft(points:Point[],segments=24,ellipse=.77,flute=.035,rows=16) {
  const curve=new T.SplineCurve(points.map(([r,y])=>new T.Vector2(r,y)));
  const path=curve.getPoints(rows).map(p=>new T.Vector2(Math.max(.001,p.x),p.y));
  const g=new T.LatheGeometry(path,segments);
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i), angle=Math.atan2(x,z);
    const k=1+flute*Math.cos(angle*4)+flute*.35*Math.cos(angle*8);
    pos.setXYZ(i,x*k,pos.getY(i),z*ellipse*k);
  }
  g.computeVertexNormals(); return g;
}
function bevelPlate(points:Point[],depth:number,bevel:number) {
  const s=new T.Shape();
  points.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));
  s.closePath();
  const g=new T.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,steps:1,curveSegments:1});
  g.translate(0,0,-depth*.5);
  // Extruded UVs are in local units by default; project both faces consistently.
  const p=g.attributes.position,uv=g.attributes.uv;
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  for(let i=0;i<p.count;i++){xmin=Math.min(xmin,p.getX(i));xmax=Math.max(xmax,p.getX(i));ymin=Math.min(ymin,p.getY(i));ymax=Math.max(ymax,p.getY(i))}
  for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)-xmin)/Math.max(.001,xmax-xmin),(p.getY(i)-ymin)/Math.max(.001,ymax-ymin));
  return g;
}
function ribbon(parent:T.Object3D, points:number[][], radius:number, material:M) {
  return placed(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p as [number,number,number]))),12,radius,5,false),material);
}
function plate(parent:T.Object3D,points:Point[],x:number,y:number,z:number,depth:number,bevel:number,mat:M,rot=0) {
  const mesh=placed(parent,bevelPlate(points,depth,bevel),mat,x,y,z);
  mesh.rotation.y=rot; return mesh;
}
function replace(mesh:T.Mesh,g:T.BufferGeometry) {
  const old=mesh.geometry; mesh.geometry=g; old.dispose();
  mesh.castShadow=true; mesh.receiveShadow=true;
}
// Batch only newly authored static details per pivot and material. Original
// meshes, gear references, skin uniforms and cape animation remain separate.
function batchForgedDetails(root:T.Object3D){
  root.traverse(parent=>{
    const byMaterial=new Map<T.Material,T.Mesh[]>();
    for(const child of parent.children){
      if(!(child instanceof T.Mesh)||!child.userData.forgedDetail||Array.isArray(child.material))continue;
      const list=byMaterial.get(child.material)??[];list.push(child);byMaterial.set(child.material,list);
    }
    for(const [m,parts] of byMaterial){
      if(parts.length<2)continue;
      const geos=parts.map(part=>{
        part.updateMatrix();
        const g=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
        g.applyMatrix4(part.matrix); g.clearGroups();return g;
      });
      const merged=mergeGeometries(geos);
      for(const geo of geos)geo.dispose();
      if(!merged)continue;
      const combined=new T.Mesh(merged,m);combined.castShadow=parts.some(o=>o.castShadow);
      combined.receiveShadow=true;combined.name='forged_material_batch';
      for(const part of parts){part.removeFromParent();part.geometry.dispose();}
      parent.add(combined);
    }
  });
}

const meshes=(group:T.Group)=>group.children.filter((c):c is T.Mesh=>c instanceof T.Mesh);
const shape=(mesh:T.Mesh)=>mesh.geometry.type;
const rivetGeo=new T.SphereGeometry(1,9,6);
function rivet(p:T.Object3D,x:number,y:number,z:number,r:number,m:M) {
  const o=placed(p,rivetGeo.clone(),m,x,y,z);o.scale.set(r,r,r*.55);return o;
}
function foldedCloth(mesh:T.Mesh, width:number, height:number, anchor:boolean, phase=0) {
  const g=new T.PlaneGeometry(width,height,18,22);
  if(anchor)g.translate(0,-height/2,0);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i); const v=anchor?-y/height:.5-y/height;
    const f=T.MathUtils.clamp(v,0,1);
    p.setXYZ(i,x*(.72+.39*f),y-(f>.84?.025*height*Math.sin(x/width*43+phase)*((f-.84)/.16):0),
      Math.sin(x/width*28+f*1.8+phase)*width*(.035+f*.04)-height*.125*f*f);
  }
  g.computeVertexNormals();replace(mesh,g);
}
function scallopedBoot(mesh:T.Mesh, dimensions:{width:number;height:number;depth:number}){
  const {width:w,height:h,depth:d}=dimensions;
  // Sculpted pointed sabaton, 3D loft with continuous surface and rounded toe.
  const g=new T.SphereGeometry(1,20,12);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    p.setXYZ(i,x*w*.56*(1-.13*z), Math.max(-.47, y*.57 - .13*z)*h,z*d*.56);
  }
  g.computeVertexNormals();replace(mesh,g);
}
export function forgeActor(rig:ArticulatedRig, kind:Kind, primary:M, trim:M, cloth?:M, bossId='') {
  const boss=kind==='boss';
  const scale=rig.head.position.y/(boss?1.62:.84);
  const s=T.MathUtils.clamp(scale,.72,2.5);
  const full=kind==='player'||kind==='knight'||kind==='vanguard'||boss;
  // Realistic diffuse response with subtle texture rather than black, mirror-like plates.
  primary.roughness=Math.max(primary.roughness,.43); primary.metalness=Math.min(primary.metalness,.72);
  primary.envMapIntensity=1.15;
  trim.roughness=Math.max(trim.roughness,.38);trim.envMapIntensity=.95;
  if(boss){trim.color.lerp(primary.color,.33);trim.map=primary.map;trim.roughness=.48;}
  const dark=new T.MeshStandardMaterial({color:0x29282b,roughness:.81,metalness:.22,normalMap:primary.normalMap,normalScale:new T.Vector2(.34,.34)});
  const brass=trim;
  const edge=primary.clone();edge.color.offsetHSL(0,-.08,.24);edge.metalness=.7;edge.roughness=.37;
  const chest=meshes(rig.body).find(m=>shape(m)==='LatheGeometry');
  if(chest){
    const p=(chest.geometry as T.LatheGeometry).parameters.points.map(v=>[v.x,v.y] as Point);
    // Preserve exact existing scale and silhouette while rounding the angular profiles.
    replace(chest,loft(p,28,1,.035,18));
  }
  const head=meshes(rig.head).find(m=>shape(m)==='LatheGeometry');
  if(head){
    const p=(head.geometry as T.LatheGeometry).parameters.points.map(v=>[v.x,v.y] as Point);
    const top=p[p.length-1];if(top[0]>.005)p.push([.001,top[1]+.018*s]);
    replace(head,loft(p,28,1.04,.018,18));
  }
  // The old rectangular slabs become individually beveled plates. The plate
  // hierarchy (including all weapon and shield mounts) remains strictly intact.
  for(const group of [rig.body,rig.head,rig.leftArm,rig.rightArm,rig.leftLeg,rig.rightLeg]){
    for(const m of meshes(group)){
      const type=shape(m);
      if(type==='BoxGeometry') {
        const d=(m.geometry as T.BoxGeometry).parameters;
        if(group===rig.leftLeg||group===rig.rightLeg){scallopedBoot(m,d);continue}
        if(d.height>d.width*1.15 && d.width>d.depth*.7 && m.material===primary){
          const w=d.width*.5,h=d.height*.5;
          replace(m,bevelPlate([[-w*.8,h], [w*.8,h],[w,h*.45],[w*.85,-h*.75],[0,-h],[-w*.85,-h*.75],[-w,h*.45]],d.depth*.7,Math.min(d.depth*.17,.009*s)));
        }else if(d.width>d.depth*.7){
          const w=d.width*.5,h=d.height*.5,b=Math.min(w,h,d.depth)*.14;
          replace(m,bevelPlate([[-w+b,h],[w-b,h],[w,h-b],[w,-h+b],[w-b,-h],[-w+b,-h],[-w,-h+b],[-w,h-b]],d.depth*.75,b));
        }
      }
      if(type==='CylinderGeometry'&&(group===rig.leftArm||group===rig.rightArm||group===rig.leftLeg||group===rig.rightLeg)){
        const p=(m.geometry as T.CylinderGeometry).parameters;
        // Preserve partial arc plates, but give closed limb shells curved taper and fluting.
        if(p.thetaLength>6.2&&p.height>.18*s){const r=p.radiusBottom,R=p.radiusTop,h=p.height/2;
          replace(m,loft([[r*.88,-h],[r,-h*.88],[(r+R)*.515,-h*.15],[R*1.04,h*.57],[R*.94,h],[.001,h]],20,.85,.035,10));
        }
      }
    }
  }
  if(rig.capeMesh){
    const dim=(rig.capeMesh.geometry as T.PlaneGeometry).parameters;
    foldedCloth(rig.capeMesh,dim.width,dim.height,true,boss?1.5:0);
  }
  if(!full){
    // The spellcasters retain cloth instead of a heavy armor silhouette.
    for(const m of meshes(rig.body).filter(m=>shape(m)==='PlaneGeometry')){
      const d=(m.geometry as T.PlaneGeometry).parameters; foldedCloth(m,d.width,d.height,false,.7);
    }
  }
  const k=boss?2.12*s:s, chestY=boss?.91*s:.40*s, chestZ=boss?.65*s:.22*s;
  if(full){
    // Curved breast/back plates shaped like a tapered human cuirass. Separate
    // trim inlays, embossed central ridge and punched rivets catch grazing light.
    const w=.205*k,h=.185*k;
    const outline:Point[]=[[-w*.8,h],[0,h*.91],[w*.8,h],[w,h*.32],[w*.75,-h*.42],[0,-h],[-w*.75,-h*.42],[-w,h*.32]];
    if(boss){
      for(const side of [-1,1]){
        const panel=plate(rig.body,[[side*.04*k,h],[side*w*.83,h],[side*w,h*.32],[side*w*.75,-h*.42],[side*.08*k,-h]],side*.11*k,chestY,chestZ,.048*k,.012*k,primary);
        panel.rotation.y=side*.13;
      }
    }else{
      const chestPlate=plate(rig.body,outline,0,chestY,chestZ,.038*k,.013*k,primary);chestPlate.rotation.x=-.10;
    }
    for(const sign of [-1,1]){
      ribbon(rig.body,[[sign*.17*k,chestY+h*.85,chestZ+.02*k],[sign*.14*k,chestY+.06*k,chestZ+.045*k],[sign*.08*k,chestY-h*.62,chestZ+.035*k]],.009*k,edge);
      for(const t of [-1,1])rivet(rig.body,sign*.15*k,chestY+t*.105*k,chestZ+.039*k,.012*k,brass);
    }
    const crest:Point[]=[[0,.073*k],[.055*k,0],[0,-.084*k],[-.055*k,0]];
    if(!boss){
      plate(rig.body,crest,0,chestY,chestZ+.044*k,.012*k,.006*k,brass);
      plate(rig.body,[[0,.045*k],[.035*k,0],[0,-.05*k],[-.035*k,0]],0,chestY,chestZ+.057*k,.009*k,.003*k,dark);
    }else{
      // Frame the original luminous core rather than occluding it.
      const rim=placed(rig.body,new T.TorusGeometry(.27*s,.016*s,6,28),edge,0,.82*s,.68*s);rim.scale.y=1.1;
    }
    // Articulated belt and three overlapping abdominal lames, not flat cubes.
    for(let i=0;i<3;i++){
      const w=(.19-i*.013)*k;
      const m=plate(rig.body,[[-w,.045*k],[w,.045*k],[w*.87,-.025*k],[0,-.058*k],[-w*.87,-.025*k]],0,chestY-.24*k-i*.054*k,chestZ*.81,.022*k,.006*k,primary);
      m.rotation.x=.12;
    }
    // Gothic enclosed face plate, sloped brow and side cheek panels. Keep
    // the existing visor/light nodes visible in the recessed opening.
    const z=(boss?.245:.156)*s,hf=boss?1.75*s:s;
    const jaw:Point[]=[[-.115*hf,.005*hf],[-.115*hf,-.065*hf],[-.07*hf,-.12*hf],[0,-.14*hf],[.07*hf,-.12*hf],[.115*hf,-.065*hf],[.115*hf,.005*hf],[0,-.015*hf]];
    plate(rig.head,jaw,0,-.038*s,z,.036*hf,.008*hf,edge);
    for(const sign of [-1,1]){
      plate(rig.head,[[0,.07*hf],[sign*.105*hf,.045*hf],[sign*.11*hf,-.035*hf],[sign*.055*hf,-.06*hf]],0,.07*s,z,.028*hf,.006*hf,primary);
      for(let i=0;i<3;i++)plate(rig.head,[[-.006*hf,.014*hf],[.006*hf,.014*hf],[.006*hf,-.014*hf],[-.006*hf,-.014*hf]],sign*(.033+i*.019)*hf,-.094*hf,z+.026*hf,.008*hf,.001*hf,dark);
      ribbon(rig.head,[[sign*.142*hf,.13*hf,0],[sign*.135*hf,.07*hf,z*.52],[sign*.119*hf,-.062*hf,z*.8]],.008*hf,brass);
    }
    // Backplate and cloak seam remain visible in third-person view.
    if(rig.capeMesh){
      const claspZ=boss?-.53*s:-.24*s, claspY=boss?1.20*s:.57*s;
      const medallion=placed(rig.body,new T.TorusGeometry(.075*k,.012*k,6,20),brass,0,claspY,claspZ);
      plate(rig.body,crest.map(([x,y])=>[x*.64,y*.64]),0,claspY,claspZ-.016*k,.012*k,.004*k,edge,Math.PI);
      for(const sign of [-1,1])ribbon(rig.body,[[sign*.21*k,claspY+.04*k,claspZ+.03*k],[sign*.11*k,claspY-.03*k,claspZ-.01*k],[sign*.045*k,claspY,claspZ]],.008*k,brass);
      medallion.castShadow=false;
    }
  }
  for(const [sign,arm,leg] of [[-1,rig.leftArm,rig.leftLeg],[1,rig.rightArm,rig.rightLeg]] as const){
    const a=boss?2.25*s:s;
    const shoulder=arm.children.find(c=>c instanceof T.Group&&c!==rig.weaponMount&&c!==rig.shieldMount) as T.Group|undefined;
    if(shoulder&&full){
      // Scalloped pauldron flanges visible from rear and front.
      for(let i=0;i<3;i++){
        const o=plate(arm,[[-.083*a,.04*a],[.083*a,.04*a],[.10*a,-.023*a],[.045*a,-.055*a],[-.045*a,-.055*a],[-.1*a,-.023*a]],sign*.035*a,-.075*a-i*.055*a,.105*a,.026*a,.007*a,primary);
        o.rotation.z=sign*.14;
      }
      const cap=meshes(shoulder).find(m=>shape(m)==='SphereGeometry');
      if(cap){const r=(cap.geometry as T.SphereGeometry).parameters.radius;replace(cap,new T.SphereGeometry(r,22,14))}
    }
    const h=boss?1.24*s:.60*s;
    // Separate wrist, palm and curved finger plates around the existing
    // grip attachment; no change to mount coordinates or animation.
    const hand=placed(arm,loft([[.035*a,-.055*a],[.055*a,-.036*a],[.059*a,.015*a],[.047*a,.05*a],[.034*a,.067*a]],18,.67,.015,8),dark,0,-h,.11*a);
    hand.rotation.x=-.23;
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.025*a;
      const finger=placed(arm,new T.CapsuleGeometry(.013*a,.041*a,3,7),edge,x,-h-.035*a,.143*a);
      finger.rotation.x=.65;finger.rotation.z=(i-1.5)*.075;
    }
    if(full){
      const ky=boss?-.82*s:-.45*s;
      const ps=a*.085;
      plate(leg,[[0,ps*1.05],[ps*.85,ps*.3],[ps*.75,-ps*.6],[0,-ps],[-ps*.75,-ps*.6],[-ps*.85,ps*.3]],0,ky,.092*a,.035*a,.007*a,edge);
      for(let i=0;i<3;i++){
        const z=(.105+i*.043)*a, yy=(boss?-1.53*s:-.87*s)-i*.005*a;
        plate(leg,[[-.048*a,.015*a],[.048*a,.015*a],[.057*a,-.012*a],[-.057*a,-.012*a]],0,yy,z,.016*a,.003*a,primary);
      }
    }
  }
  if(boss){
    // Distinct surface motif per boss (original carving; independent of abilities).
    const theme=bossId==='hollow_forest_king'?0x8eac70:bossId==='frozen_titan'?0x8bbada:bossId==='abyssal_leviathan'?0x587d94:bossId==='last_sovereign'?0xd3a562:0xb26f4c;
    const mat=new T.MeshStandardMaterial({color:theme,metalness:.63,roughness:.45});
    for(const sign of [-1,1]){
      ribbon(rig.body,[[sign*.52*s,1.22*s,.50*s],[sign*.43*s,.94*s,.69*s],[sign*.27*s,.62*s,.64*s]],.026*s,mat);
      const p=plate(rig.body,[[0,.13*s],[.07*s,0],[0,-.15*s],[-.07*s,0]],sign*.38*s,1.22*s,.55*s,.029*s,.009*s,mat);
      p.rotation.z=sign*.23;
    }
  }
  installForgedJoints(rig,boss,s);batchForgedDetails(rig.root);
}

// Actual Three.js Bone pivots drive articulated armor pieces. Existing root,
// shoulder and hip transforms remain the original gameplay animation rig.
// Rigid attachment is intentional for metal plates; no external skinned mesh.
function installForgedJoints(rig:ArticulatedRig,boss:boolean,s:number){
  const kneeY=(boss?-.82:-.45)*s;
  const elbowY=(boss?-.72:-.31)*s;
  const hinge=(parent:T.Group,at:number,name:string,exclude?:T.Object3D)=>{
    const bone=new T.Bone();bone.name=name;bone.position.y=at;
    for(const child of [...parent.children]){
      if(child===exclude||child.position.y>at+.025*s||child instanceof T.Group&&child!==rig.weaponMount&&child!==rig.shieldMount)continue;
      parent.remove(child);child.position.y-=at;bone.add(child);
    }
    parent.add(bone);return bone;
  };
  rig.forgedJoints={
    leftKnee:hinge(rig.leftLeg,kneeY,'left_knee'),
    rightKnee:hinge(rig.rightLeg,kneeY,'right_knee'),
    leftElbow:hinge(rig.leftArm,elbowY,'left_elbow'),
    rightElbow:hinge(rig.rightArm,elbowY,'right_elbow'),
  };
  // Mounts may be changed at run time, but parent-relative placement is
  // unchanged at the neutral pose used for attack hit detection.
}
export function poseForgedGait(rig:ArticulatedRig,phase:number,amount:number,dt:number,combat=false){
  const j=rig.forgedJoints;if(!j)return;
  const a=T.MathUtils.clamp(amount,0,1), blend=Math.min(1,dt*16);
  const sway=Math.sin(phase);
  const blendTo=(bone:T.Bone,angle:number)=>{bone.rotation.x+=(angle-bone.rotation.x)*blend;};
  blendTo(j.leftKnee,Math.max(0,-sway)*.46*a);
  blendTo(j.rightKnee,Math.max(0,sway)*.46*a);
  if(combat){
    // Zero immediately, before weapon world-space collision is measured.
    j.leftElbow.rotation.x=j.rightElbow.rotation.x=0;
  }else{
    blendTo(j.leftElbow,-.10-.14*a*(.5+.5*sway));
    blendTo(j.rightElbow,-.1-.14*a*(.5-.5*sway));
  }
}

// Improve the two original NPC silhouettes without changing their interaction
// locations, dialogue, orb animation or anvil. These models use original shapes.
export function forgeLyra(root:T.Group,cloth:M,spectral:M){
  const robe=meshes(root).find(m=>shape(m)==='LatheGeometry');
  if(robe){
    const p=(robe.geometry as T.LatheGeometry).parameters.points.map(v=>[v.x,v.y] as Point);
    replace(robe,loft(p,28,.84,.12,24));
  }
  const silk=cloth.clone();silk.color.set('#536b91');silk.opacity=.96;silk.emissiveIntensity=.22;
  const lining=new T.MeshStandardMaterial({color:0x26384d,emissive:0x4674a3,emissiveIntensity:.12,roughness:.93,side:T.DoubleSide});
  const trim=new T.MeshStandardMaterial({color:0xc1d8dc,metalness:.54,roughness:.55,emissive:0x74a8ca,emissiveIntensity:.14});
  const head=meshes(root).find(m=>shape(m)==='SphereGeometry'&&m.position.y>1.6&&m.material===spectral);
  if(head){head.scale.set(.78,1.12,.82);head.material=lining;head.position.z=.035;}
  // Sculpted hood opening and draping folds. Face is intentionally a shadow,
  // with two faint ghost lights, rather than a cartoon sphere.
  const veil=placed(root,new T.SphereGeometry(.206,28,16,0,Math.PI*2,0,Math.PI*.74),silk,0,1.67,-.03);
  veil.scale.set(.92,1.10,.92);veil.rotation.x=-.3;
  const opening=placed(root,new T.SphereGeometry(.127,20,12),lining,0,1.658,.121);
  opening.scale.set(.73,1.12,.35);
  ribbon(root,[[-.13,1.56,.12],[-.14,1.72,.125],[-.07,1.84,.12],[0,1.87,.11],[.07,1.84,.12],[.14,1.72,.125],[.13,1.56,.12]],.012,trim);
  const eye=new T.MeshStandardMaterial({color:0xb9e3ff,emissive:0x80c5ff,emissiveIntensity:.7,roughness:.28});
  for(const side of [-1,1]){
    const o=placed(root,new T.SphereGeometry(.017,8,6),eye,side*.037,1.687,.165);o.scale.set(1,.4,.5);
    const sleeve=placed(root,loft([[.12,-.28],[.13,-.20],[.12,-.03],[.145,.12],[.15,.25],[.045,.30]],20,.88,.09,14),silk,side*.28,1.18,.06);
    sleeve.rotation.z=side*.47;sleeve.rotation.x=side===1?-.69:-.08;
    const hand=placed(root,new T.SphereGeometry(.068,14,10),spectral,side*.35,side===1?1.13:.95,side===1?.24:.10);
    hand.scale.set(.66,1.19,.63);
    ribbon(root,[[side*.19,1.46,.18],[side*.14,1.1,.23],[side*.21,.62,.30],[side*.31,.18,.33]],.009,trim);
  }
  const clasp=placed(root,new T.TorusGeometry(.049,.009,6,20),trim,0,1.41,.30);
  clasp.scale.y=1.25;
  for(let i=0;i<3;i++){
    const y=.95-i*.25;
    plate(root,[[0,.031],[.024,0],[0,-.031],[-.024,0]],0,y,.25+i*.04,.012,.003,trim);
  }
  batchForgedDetails(root);
}

export function forgeSmith(root:T.Group,skin:M,tunic:M,apron:M,beard:M){
  const torso=meshes(root).find(m=>shape(m)==='LatheGeometry');
  if(torso){const p=(torso.geometry as T.LatheGeometry).parameters.points.map(v=>[v.x,v.y] as Point);replace(torso,loft(p,28,.68,.04,20))}
  const face=meshes(root).find(m=>shape(m)==='SphereGeometry'&&m.material===skin);
  if(face){
    replace(face,new T.SphereGeometry(.16,28,20));face.scale.set(.83,1.1,.9);
  }
  const apronMesh=meshes(root).find(m=>m.material===apron&&shape(m)==='BoxGeometry');
  if(apronMesh){replace(apronMesh,bevelPlate([[-.13,.45],[.13,.45],[.16,.08],[.23,-.43],[-.23,-.43],[-.16,.08]],.026,.009));apronMesh.rotation.x=-.08;}
  const nose=placed(root,new T.SphereGeometry(.044,16,10),skin,0,1.62,.163);
  nose.scale.set(.72,1.16,.78);
  const hair=new T.MeshStandardMaterial({color:0x77716a,roughness:.98});
  let originalBeard=meshes(root).find(m=>m.material===beard);
  if(originalBeard){replace(originalBeard,loft([[.005,-.135],[.063,-.095],[.115,.005],[.11,.08],[.04,.10]],22,.72,.12,14));originalBeard.rotation.set(0,0,0);originalBeard.position.set(0,1.48,.12);}
  const scalp=placed(root,new T.SphereGeometry(.145,24,12,0,Math.PI*2,0,Math.PI*.62),hair,0,1.68,.005);
  scalp.scale.set(.88,.94,.95);
  const eyes=new T.MeshStandardMaterial({color:0x251c16,roughness:.65});
  const sclera=new T.MeshStandardMaterial({color:0xd8c8b8,roughness:.5});
  for(const side of [-1,1]){
    const ear=placed(root,new T.SphereGeometry(.048,12,8),skin,side*.13,1.62,.01);ear.scale.set(.55,1.05,.76);
    const eye=placed(root,new T.SphereGeometry(.022,12,8),sclera,side*.051,1.666,.147);eye.scale.set(1,.48,.62);
    placed(root,new T.SphereGeometry(.009,10,6),eyes,side*.052,1.666,.159);
    ribbon(root,[[side*.082,1.687,.127],[side*.048,1.698,.145],[side*.017,1.687,.152]],.008,hair);
    ribbon(root,[[side*.022,1.549,.168],[side*.075,1.525,.153],[side*.075,1.44,.132]],.009,beard);
    const strap=plate(root,[[-.026,.24],[.026,.24],[.026,-.24],[-.026,-.24]],side*.105,1.29,.17,.017,.004,apron);strap.rotation.z=side*.15;
  }
  const left=placed(root,loft([[.055,-.25],[.074,-.18],[.087,-.03],[.091,.08],[.074,.22]],20,.85,.04,12),tunic,-.31,1.12,.035);
  left.rotation.z=-.31;left.rotation.x=-.12;
  const hand=placed(root,new T.SphereGeometry(.068,14,10),skin,-.399,.90,.07);hand.scale.set(.78,1.05,.7);
  batchForgedDetails(root);
}

// Blender-authored, original GLB shell attached at the existing head pivot.
// Use equipped armour materials when a mesh has UVs, preserving inventory tint.
// All older geometry remains as a fallback until the new asset is decoded.
export function attachOathHelm(rig:ArticulatedRig,model:T.Group,kind:'player'|'knight'){
  if(rig.root.userData.oathHelmLoaded)return;
  const shell=model.clone(true);
  shell.name='oath_blender_helm';
  const s=kind==='knight'?rig.head.position.y/.84:1;
  shell.scale.setScalar(s);
  let found=0;
  shell.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    found++;
    const material=o.material as M;
    o.userData.libraryGeometry=true;o.castShadow=true;o.receiveShadow=true;
    if(o.geometry.hasAttribute('uv')&&material.name==='oath_plate_steel')o.material=rig.hitFlashMaterials[0];
    else if(material.name==='oath_antique_brass'&&rig.hitFlashMaterials[1])o.material=rig.hitFlashMaterials[1];
  });
  if(!found)return;
  // Preserve the original inventory-dependent crest/plume/horns group.
  for(const part of rig.head.children)if(part instanceof T.Mesh)part.visible=false;
  rig.head.add(shell);
  rig.root.userData.oathHelmLoaded=true;
}
