import * as T from 'three';
import type {GameTextureSet} from './textures';
import type {BuiltBiomeWorld} from './world';
import type {RealmArt} from './realmArt';

// Project stone by its physical dimensions, independent of the size of the wall.
export function stoneUV(geo:T.BufferGeometry,metres:number){
  const v=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
  for(let i=0;i<v.count;i++){
    const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i));
    const u=x>z && x>y?v.getZ(i):v.getX(i);
    const w=y>x && y>z?v.getZ(i):v.getY(i);
    uv.setXY(i,u/metres,w/metres);
  }
  uv.needsUpdate=true;
}

export function dressRuins(world:BuiltBiomeWorld,art:RealmArt,tex:GameTextureSet,lite=false){
  const {group,biome,obstacles}=world;
  const forest=biome.id==='whispering_forest',coast=biome.id==='abyssal_coast',fire=biome.id==='infernal_forge',ice=biome.id==='frozen_kingdom';
  let seed=81056;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const dummy=new T.Object3D();
  const geometries=new Map<string,T.Mesh[]>();
  for(const name of ['stone','tree','cliff','fern','statue','door','fir']){
    const list:T.Mesh[]=[];
    const src=art[name].scene;
    src.updateMatrixWorld(true);
    src.traverse(n=>{if(n instanceof T.Mesh) list.push(n);});
    geometries.set(name,list);
  }
  const instances=new Map<T.Mesh,T.Matrix4[]>();
  const scatter=(key:string,x:number,y:number,z:number,scale:number,angle:number,lean=0)=>{
    const list=geometries.get(key)!;
    const part=list[Math.floor(rand()*list.length)];

    const center=new T.Box3().setFromObject(part).getCenter(new T.Vector3());
    const correction=new T.Matrix4().makeTranslation(-center.x,-center.y,-center.z).multiply(part.matrixWorld);
    dummy.position.set(x,y,z);dummy.rotation.set(0,angle,lean,'YXZ');dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    if(!instances.has(part))instances.set(part,[]);
    instances.get(part)!.push(dummy.matrix.clone().multiply(correction));
  };
  const pine=(x:number,z:number,k:number,angle:number)=>{
    dummy.position.set(x,-.3,z);dummy.rotation.set((rand()-.5)*.14,angle,(rand()-.5)*.11);
    dummy.scale.set(k*(1.12+rand()*.38),k,k*1.22);dummy.updateMatrix();
    for(const m of geometries.get('fir')!){
      if(!instances.has(m))instances.set(m,[]);
      instances.get(m)!.push(dummy.matrix.clone().multiply(m.matrixWorld));
    }
  };
  const place=(key:string,x:number,y:number,z:number,size:number,yaw:number)=>{
    const g=art[key].scene.clone();
    g.position.set(x,y,z);g.rotation.y=yaw;g.scale.setScalar(size);group.add(g);
  };
  // The abbey is built in bays. Extruded tracery, archivolts and alcoves cast actual shadows.
  const cut=new T.MeshStandardMaterial({map:tex.masonryMap,normalMap:tex.masonryNormal,roughnessMap:tex.masonryARM,aoMap:tex.masonryARM,roughness:.85,color:ice?0xd8e5ee:0xa49987});
  const soot=cut.clone();soot.color.set(fire?'#62544c':'#615f59');
  const dark=new T.MeshStandardMaterial({color:0x151717,map:tex.masonryMap,roughness:1});
  const shapes=new Map<T.BufferGeometry,{mat:T.Material,matrices:T.Matrix4[]}>();
  function batch(geometry:T.BufferGeometry,mat:T.Material,x:number,y:number,z:number,yaw:number,sx=1,sy=1,sz=1){
    if(!shapes.has(geometry))shapes.set(geometry,{mat,matrices:[]});
    dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();
    shapes.get(geometry)!.matrices.push(dummy.matrix.clone());
  }
  const band=new T.BoxGeometry(2.5,.24,2.5);
  const shaft=new T.CylinderGeometry(.222,.294,8,12);shaft.attributes.uv.array.forEach((v,i,a)=>{a[i]=v*(i%2?3.5:.61);});
  const recess=new T.Shape();
  recess.moveTo(-1.8,0);recess.lineTo(-1.8,4);recess.quadraticCurveTo(-1.62,5.4,0,6.58);
  recess.quadraticCurveTo(1.62,5.4,1.8,4);recess.lineTo(1.8,0);recess.closePath();
  const opening=new T.ShapeGeometry(recess);
  const pointed=new T.CatmullRomCurve3([[-1.95,0],[-1.95,3.6],[-1.73,4.85],[-1,5.95],[0,6.8],[1,5.95],[1.73,4.85],[1.95,3.6],[1.95,0]].map(([x,y])=>new T.Vector3(x,y,0)));
  const rim=new T.TubeGeometry(pointed,lite?12:34,.14,lite?4:7,false);
  const innerRim=rim.clone();
  const shade=new T.MeshBasicMaterial({map:tex.contactShadow,opacity:.82,color:'#090705',transparent:true,depthWrite:false});
  const shadowGeo=new T.PlaneGeometry(1,1);shadowGeo.rotateX(-Math.PI/2);
  const shadow=(x:number,z:number,w:number,d:number)=>batch(shadowGeo,shade,x,.044,z,0,w,1,d);
  function niche(x:number,y:number,z:number,yaw:number,size:number){
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    batch(opening,dark,x,y,z,yaw,size,size,size);
    batch(rim,cut,x+.14*dx,y,z+.14*dz,yaw,size,size,size);
    batch(innerRim,soot,x+.17*dx,y,z+.17*dz,yaw,size*1.16,size*1.075,size*1.4);
    for(let a=-1;a<=1;a+=2){
      batch(rim,cut,x+a*dz*size*.85+.08*dx,y,z-a*dx*size*.85+.08*dz,yaw,size*.42,size*.8,size*.65);
    }
  }
  const bz=biome.bossSpawnPos.z;
  const facade=bz-25;
  if(!coast&&!forest&&!fire&&!ice)place('door',.1,.03,facade+2.64,3.55,0);
  // Keep the distant horizon broken and give the five boss arenas separate silhouettes.
  for(let i=0;i<(lite?18:37);i++){
    const a=(i+.31)/(lite?18:37)*Math.PI*2;
    const x=Math.sin(a),z=Math.cos(a);
    if(z>.62 || (coast&&Math.abs(x)<.66))continue;
    if(!forest&&!fire&&Math.abs(x)<.46&&!ice)continue;
    const k=fire?15+rand()*26:ice?21+rand()*28:coast?10+rand()*15:11+rand()*15;
    scatter('cliff',x*(k*.76+34),k*.18-1,bz+z*(k*.8+43),k*.67,-a,(rand()-.5)*.63);
  }
  if(forest||ice){
    const n=forest?(lite?22:41):(lite?8:22);
    for(let i=0;i<n;i++){
      const a=(.26+1.48*rand())*Math.PI;
      const r=23+rand()*12;
      const x=Math.sin(a)*r,z=bz+Math.cos(a)*r;
      pine(x,z,(forest?1:.47)+rand()*(forest?1.4:.52),rand()*6);
      if(forest){
        if(i%3===0)scatter('tree',x*.98,2,z,2+rand()*1.9,rand()*6);
        scatter('fern',x*.82,.41,z+3,2+rand()*4,rand()*6.28);
      }
    }
  }
  if(fire){
    for(let i=0;i<20;i++)scatter('cliff',-28+i*3,3.4,bz-45,6+rand()*7,0,(rand()-.5)*.47);
  }
  for(const side of [-1,1]){
    if(!ice&&!coast&&!forest&&!fire)for(const x of [7.5,12,17.5]) {
      niche(side*x,1,facade+(x>14?5.46:2.42),0,x>14?1.37:.88);
      niche(side*x,11,facade+(x>14?5.46:2.42),0,x>14?1.45:.88);
    }
    for(const z of [6,20.2]){
      const x=(coast?7.93:8.92)*side;
      place('statue',x,1.18,z,2.2,-side*1.17);
      for(let i=0;i<5;i++)batch(band,cut,x,.14+i*.24,z,0,i===4?1.1:.95-i*.04,1,i===4?1.1:.95-i*.04);
      shadow(x,z,5.5,5.8);
      obstacles.push({x,z,radius:1.29});
    }
    if(forest)for(let i=0;i<(lite?8:13);i++)pine(side*(10.7+rand()*7),32-i*(lite?6:2.7),.9+rand()*.95,rand()*6.28);
    if(!coast&&!forest)for(let i=0;i<5;i++){
      const z=-5+i*7.2;
      if(i<4)niche(side*15.54,1.1,z+3.6,-side*Math.PI/2,1.16);
      for(const dz of [-.7,0,.7])batch(shaft,cut,side*14.93,5.1,z+dz,0);
      for(const h of [.18,.42,1.26,1.51,8.37,8.72,9.04])batch(band,cut,side*15.5,h,z,0,1.06,1,1.03);
      shadow(side*14.3,z,9,9);
      if(i%2===1)place('statue',side*14.83,1.36,z+3.45,2.9,-side*Math.PI/2);
    }
    for(const z of [14,6,-2,-10])shadow(side*6.2,z,3.45,3.5);
    if(!coast)for(let i=0;i<17;i++){
      const z=31-i*4.5;
      scatter('cliff',side*(z<-8?40:26+rand()*2),2.1,z,3.4+rand()*3,-side*1.55,(rand()-.5)*.6);
    }
    if(!coast)for(let i=0;i<10;i++)scatter('cliff',side*(rand()*42),4.1,62+rand()*5,4+rand()*5,Math.PI);
    for(let i=0;i<(lite?53:118);i++){
      const z=rand()*45-12;
      const x=side*(i%6===0?1+rand()*4.8:5.43+rand()*(coast?1.7:9));
      const size=Math.abs(x)<6.1?.067+rand()*.23:.17+Math.pow(rand(),2)*1.32;
      scatter('stone',x,.026,z,size,rand()*6.28);
      if(size>.49)shadow(x,z,size*2.2,size*2.3);
      if(!fire&&!ice&&!coast&&i%3===0){
        const k=(forest?1.6:.55)+rand()*.82;
        scatter('fern',side*(5.05+rand()*9),.15*k,z,k,rand()*6.28);
      }
    }
    if(!coast&&!fire)for(let i=0;i<(forest?22:6);i++){
      const x=side*(9.5+rand()*4.5),z=-19+rand()*46;
      scatter('tree',x,.24,z,.68+rand()*.72,rand()*5);
      if(forest){
        scatter('tree',x,4.18,z,2.45,rand()*6.28,1.47);
        for(let j=0;j<4;j++)scatter('fern',x+rand()-.5,6+rand()*4,z,6+rand()*2,rand()*6.28,.37);
      }
    }
  }
  for(const x of [-6.2,6.2]){
    for(let i=0;i<4;i++)batch(shaft,cut,x+(i-1.5)*.39,6.95,bz+21.01,0,.76,1.42,.76);
    for(const h of [1.49,1.77,12.2,12.55])batch(band,cut,x,h,bz+20,0,1,1,1.2);
  }
  shadow(biome.bonfirePos.x,biome.bonfirePos.z,5,4.4);
  shadow(world.lyraPos.x,world.lyraPos.z,1.8,1.4);
  for(const [part,matrices] of instances){
    const mesh=new T.InstancedMesh(part.geometry,part.material,matrices.length);
    const crag=geometries.get('cliff')!.includes(part);
    const tint=new T.Color(crag?(ice?'#c0ddff':fire?'#6e5551':forest?'#757d5f':'#8b92a0'):'#ffffff');
    mesh.userData.libraryGeometry=true;
    matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,tint.clone().multiplyScalar((ice?1.4:.49)+rand()*.46));});
    mesh.receiveShadow=true;mesh.castShadow=matrices.length<40;group.add(mesh);
    if(geometries.get('fir')!.includes(part))mesh.castShadow=true;
  }
  for(const [geo,{mat,matrices}] of shapes){
    if(geo===opening||geo===band)stoneUV(geo,2.2);
    const mesh=new T.InstancedMesh(geo,mat,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.castShadow=mesh.receiveShadow=mat!==shade;
    group.add(mesh);
  }
  // Wind-bent ribbons form grass clumps, keeping a navigable bare path.
  if(!coast&&!ice&&!fire){
    const positions:number[]=[],colors:number[]=[],indices:number[]=[];
    const blades=lite?120:forest?4200:1700;
    for(let tuft=0;tuft<blades;tuft++){
      const z=rand()*48-15,x=(rand()>.5?-1:1)*(3.6+rand()*11);
      for(let j=0;j<6;j++){
        const a=rand()*2*Math.PI,px=x+rand()*.42,pz=z+rand()*.42;
        const height=(forest?.21:.06)+rand()*(forest?.69:.31),w=.015+rand()*.022;
        const s=Math.sin(a),c=Math.cos(a),idx=positions.length/3;
        positions.push(px-c*w,.018,pz-s*w, px+c*w,.018,pz+s*w, px+.34*height*s,height,pz-.34*height*c);
        const light=.25+rand()*.35;
        colors.push(.018,.022,.01,.027,.037,.01, light*.62,light*.74,light*.2);
        indices.push(idx,idx+1,idx+2);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);
    const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uTime=world.skyMat.uniforms.uTime;
      shader.vertexShader='uniform float uTime;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x+=position.y*.19*sin(position.x+position.z*.69+uTime*1.86);');
    };
    const grass=new T.Mesh(geo,mat);grass.receiveShadow=true;group.add(grass);
  }
}
