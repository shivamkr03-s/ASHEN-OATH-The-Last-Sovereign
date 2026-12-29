import * as T from 'three';

// A depth-buffered compatibility renderer for browsers without WebGL2.
// It consumes the same animated scene and camera as the hardware renderer.
type Surface={pixels:Uint8ClampedArray,dim:number};
const sun=new T.Vector3(), tmp=new T.Vector3(),world=new T.Matrix4(),normal=new T.Matrix3();
const pv=new T.Matrix4(),clip=new T.Matrix4(),inst=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere();
const image=new WeakMap<T.Texture,Surface>();
function texture(t:T.Texture|undefined|null):Surface|undefined{
  const src=t?.image as HTMLImageElement|ImageBitmap|HTMLCanvasElement;
  if(!t||!src?.width || src.width<4)return;
  const found=image.get(t);if(found)return found;
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true})!;
  const dim=Math.min(512,2**Math.floor(Math.log2(src.width)));
  c.width=c.height=dim;
  if(t.flipY){ctx.translate(0,dim);ctx.scale(1,-1);}
  ctx.drawImage(src,0,0,dim,dim);
  const cached={pixels:ctx.getImageData(0,0,dim,dim).data,dim};
  image.set(t,cached);return cached;
}
const channels=(c:T.Color)=>c.clone().convertLinearToSRGB().toArray();
export class CpuRenderer {
  domElement=document.createElement('canvas');
  capabilities={getMaxAnisotropy:()=>1};
  shadowMap={enabled:false,type:0};
  ctx=this.domElement.getContext('2d',{alpha:false})!;
  private frame!:ImageData;
  private depth!:Float32Array;
  private w=0;private h=0;
  private bg?:Uint8ClampedArray;
  private bgZ?:Float32Array;
  private view=new T.Matrix4();
  private room=-1;
  private sceneryCount=0;
  private vertices=new Float32Array(1);
  private readonly lights:T.PointLight[]=[];
  private readonly particles:T.Object3D[]=[];
  private calls=0;
  private tris=0;
  private frames=0;
  private last=0;
  constructor(){
    this.domElement.setAttribute('aria-label','3D game · compatibility rendering');
    this.domElement.style.width=this.domElement.style.height='100%';
  }
  setPixelRatio(_:number){}
  setSize(width:number,height:number){
    const scale=Math.min(1,736/width,438/height);
    this.w=this.domElement.width=Math.max(1,Math.round(width*scale));
    this.h=this.domElement.height=Math.max(1,Math.round(height*scale));
    this.room=-1;
    this.frame=this.ctx.createImageData(this.w,this.h);
    this.depth=new Float32Array(this.w*this.h);
  }
  dispose(){}
  render(scene:T.Scene,camera:T.PerspectiveCamera){
    scene.updateMatrixWorld();camera.updateMatrixWorld();
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(pv);
    this.calls=this.tris=0;this.lights.length=this.particles.length=0;
    const fog=scene.fog as T.FogExp2;
    const [fr,fg,fb]=channels(fog.color).map(c=>c*255);
    const data=this.frame.data,w=this.w,h=this.h;
    const room=scene.children.find(c=>c.userData.terrain)?.id??0;
    const cache=!!this.bg&&room===this.room&&pv.elements.every((a,i)=>Math.abs(a-this.view.elements[i])<.00035);
    if(cache){data.set(this.bg!);this.depth.set(this.bgZ!);this.tris=this.sceneryCount;}
    else{
    for(let y=0;y<h;y++){
      const k=.45+.81*Math.sin(y/h*3.47);
      for(let idx=y*w*4,stop=idx+w*4;idx<stop;idx+=4){
        data[idx]=fr*k;data[idx+1]=fg*k+4;data[idx+2]=fb*k+14;data[idx+3]=255;
      }
    }
    this.depth.fill(0);
    }
    const objects:T.Mesh[]=[],land:T.Mesh[]=[];
    scene.traverseVisible(node=>{
      if(node instanceof T.DirectionalLight && node.castShadow)sun.copy(node.position).normalize();
      if(node instanceof T.PointLight&&node.intensity>1)this.lights.push(node);
      if(node instanceof T.Sprite || node instanceof T.Points){this.particles.push(node);return;}
      if(!(node instanceof T.Mesh))return;
      const mat=node.material;
      if(mat.opacity<.045 || !mat.visible)return;
      if(mat.isShaderMaterial){
        if(mat.uniforms.uColor&&node.geometry.parameters.height<3)this.particles.push(node);
        if(!mat.uniforms.uDeepColor&&Object.keys(mat.uniforms).length!==1)return;
      }
      if(mat.transparent&&mat.map&&node.geometry.type==='PlaneGeometry'&&node.geometry.parameters.width>5.5)return;
      if(node.userData.scenery){if(!cache)land.push(node);return;}
      if(node instanceof T.InstancedMesh&&node.count>=160&&node.geometry.type==='OctahedronGeometry'){this.particles.push(node);return;}
      if(node instanceof T.SkinnedMesh)node.skeleton.update();
      objects.push(node);
    });
    const lights=this.lights.map(l=>({p:l.getWorldPosition(new T.Vector3()),power:l.intensity,red:l.color.r,blue:l.color.b}));
    const nearby:typeof lights=[];
    land.sort((a,b)=>Number((a.material as T.Material).transparent)-Number((b.material as T.Material).transparent));
    for(const layer of [land,objects]){
    for(const mesh of layer){
      const geo=mesh.geometry,mat=mesh.material as T.MeshStandardMaterial;
      const {position:v,normal:n,uv}=geo.attributes;
      if(!v||!n)continue;
      const skinned=mesh instanceof T.SkinnedMesh;
      const repeated=mesh instanceof T.InstancedMesh;
      const shadow=mat.transparent&&mat.map&&geo.type==='PlaneGeometry';
      const isShader=mat instanceof T.ShaderMaterial;
      const color=mat.color??new T.Color(isShader&&mat.uniforms.uDeepColor?'#39718a':'#ff6426');
      const [cr,cg,cb]=channels(color);
      const map=texture(mat.map);
      const alphaMap=mat.alphaMap?texture(mat.alphaMap):undefined;
      const ts=map?.dim??1,mask=ts-1,pixels=map?.pixels;
      const rx=(mat.map?.repeat.x??1)*ts,ry=(mat.map?.repeat.y??1)*ts;
      const metal=mat.metalness||0;
      const emission=mat.emissiveMap?texture(mat.emissiveMap):undefined;
      const bright=Math.min(1.4,(mat.emissive?.r||0)*(mat.emissiveIntensity||0));
      const heat=emission?0:bright;
      const lava=isShader&&!mat.uniforms.uDeepColor;
      const fireMap=emission?.pixels;
      const fireDim=emission?.dim??1;
      const isGlow=heat>.13||mat.type==='MeshBasicMaterial'||isShader;
      const indices=geo.index?.array;
      const limit=indices?indices.length:v.count;
      if(!geo.boundingSphere)geo.computeBoundingSphere();
      const copies=repeated?mesh.count:1;
      for(let j=0;j<copies;j++){
        world.copy(mesh.matrixWorld);
        if(repeated){mesh.getMatrixAt(j,inst);world.multiply(inst);}
        if(!skinned){
          sphere.copy(geo.boundingSphere!).applyMatrix4(world);
          if(!frustum.intersectsSphere(sphere))continue;
          const d2=sphere.center.distanceToSquared(camera.position);
          if(sphere.radius<1&&d2>850 || sphere.radius*sphere.radius<d2*.000042)continue;
        }
        if(skinned){
          sphere.center.setFromMatrixPosition(world);sphere.radius=5;
          if(!frustum.intersectsSphere(sphere)||sphere.center.distanceToSquared(camera.position)>55**2)continue;
        }
        nearby.length=0;
        if(!isGlow)for(const l of lights)if(sphere.center.distanceToSquared(l.p)<(sphere.radius+8.4)**2)nearby.push(l);
        const count=nearby.length;
        clip.multiplyMatrices(pv,world);normal.getNormalMatrix(world);
        const m=clip.elements,wm=world.elements,nm=normal.elements;
        if(this.vertices.length<v.count*7)this.vertices=new Float32Array(v.count*7);
        const out=this.vertices;
        for(let i=0;i<v.count;i++){
          tmp.fromBufferAttribute(v,i);
          if(skinned)mesh.applyBoneTransform(i,tmp);
          const x=tmp.x,y=tmp.y,z=tmp.z;
          const iz=1/(x*m[3]+y*m[7]+z*m[11]+m[15]);
          const a=i*7;out[a+2]=iz;
          if(iz<=0||iz>5)continue;
          out[a]=(1+(x*m[0]+y*m[4]+z*m[8]+m[12])*iz)*w*.5;
          out[a+1]=(1-(x*m[1]+y*m[5]+z*m[9]+m[13])*iz)*h*.5;
          out[a+3]=(uv?uv.getX(i):0)*iz*rx;out[a+4]=(uv?uv.getY(i):0)*iz*ry;
          const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
          const ax=nx*nm[0]+ny*nm[3]+nz*nm[6],ay=nx*nm[1]+ny*nm[4]+nz*nm[7],az=nx*nm[2]+ny*nm[5]+nz*nm[8];
          const len=1/Math.sqrt(ax*ax+ay*ay+az*az+.00000001);
          const diffuse=Math.max(0,(ax*sun.x+ay*sun.y+az*sun.z)*len);
          const a2=ay*ay*len*len; const sheen=metal*(a2*a2*a2*a2*.44+.17);
          let lum=isGlow?1.1:.46+ay*len*.13+diffuse*.58+sheen;
          if(geo.type==='PlaneGeometry' && mat.side===T.DoubleSide&&!isGlow)lum=.44+.79*Math.abs(ax*len)+diffuse*.45;
          let fire=0;
          const wx=x*wm[0]+y*wm[4]+z*wm[8]+wm[12],wy=x*wm[1]+y*wm[5]+z*wm[9]+wm[13],wz=x*wm[2]+y*wm[6]+z*wm[10]+wm[14];
          for(let k=0;k<count;k++){
            const light=nearby[k],p=light.p;
            const d=(wx-p.x)**2+(wy-p.y)**2+(wz-p.z)**2;
            if(d<70)fire+=(light.red-light.blue)*light.power*.24/(3+d);
          }
          if(!map&&geo.attributes.color)lum*=.55+geo.attributes.color.getY(i);
          out[a+5]=lum;out[a+6]=fire;
        }
        this.calls++;
        for(let i=0;i<limit;i+=3){
          const a=(indices?indices[i]:i)*7,b=(indices?indices[i+1]:i+1)*7,c=(indices?indices[i+2]:i+2)*7;
          const za=out[a+2],zb=out[b+2],zc=out[c+2];if(za<=0||zb<=0||zc<=0||za>5||zb>5||zc>5)continue;
          const x1=out[a],y1=out[a+1],x2=out[b],y2=out[b+1],x3=out[c],y3=out[c+1];
          const x0=Math.max(0,Math.ceil(Math.min(x1,x2,x3))),y0=Math.max(0,Math.ceil(Math.min(y1,y2,y3)));
          const xend=Math.min(w-1,Math.floor(Math.max(x1,x2,x3))),yend=Math.min(h-1,Math.floor(Math.max(y1,y2,y3)));
          if(xend<x0||yend<y0)continue;
          const area=(x2-x1)*(y3-y1)-(y2-y1)*(x3-x1);
          if(Math.abs(area)<.035||(mat.side===T.FrontSide&&area>0))continue;
          this.tris++;
          const u0=out[a+3],v0=out[a+4],du=out[b+3]-u0,dv=out[b+4]-v0,eu=out[c+3]-u0,ev=out[c+4]-v0;
          const sx=(y3-y1)/area,sy=(x1-x3)/area,tx=(y1-y2)/area,ty=(x2-x1)/area;
          const lum=(out[a+5]+out[b+5]+out[c+5])/3,fl=(out[a+6]+out[b+6]+out[c+6])/3;
          const colorR=(lum*.93+fl)*cr,colorG=(lum*.985+.32*fl)*cg,colorB=(lum*1.1-.29*fl)*cb;
          for(let y=y0;y<=yend;y++){
            let s=(x0-x1)*sx+(y-y1)*sy,t=(x0-x1)*tx+(y-y1)*ty;
            let idx=y*w+x0;
            for(let x=x0;x<=xend;x++,idx++,s+=sx,t+=tx){
              if(s<0||t<0||s+t>1)continue;
              const z=za+s*(zb-za)+t*(zc-za);
              if(z<this.depth[idx])continue;
              let r=255,g=255,bl=255,em=heat;
              if(pixels){
                const u=Math.floor((u0+s*du+t*eu)/z)&mask, vv=Math.floor((v0+s*dv+t*ev)/z)&mask;
                const k=(vv*ts+u)*4;
                if(shadow){
                  const f=1-pixels[k+3]/255*mat.opacity;
                  const c=idx*4;
                  data[c]*=f;data[c+1]*=f;data[c+2]*=f;continue;
                }
                if(pixels[k+3]<100)continue;
                r=pixels[k];g=pixels[k+1];bl=pixels[k+2];
                if(fireMap){const row=vv*fireDim/ts|0,col=u*fireDim/ts|0;
                  em=bright*fireMap[4*(row*fireDim+col)]/255;
                }
              }else if(lava){
                const wave=Math.sin(x*.37+Math.sin(y*.44)*1.32)+Math.sin(y*.6+x*.1);
                r=164+wave*70;g=114+wave*96;bl=93+wave*53;
              }else if(isShader){
                const k=Math.sin(y*.7+x*.1)*.25+Math.sin(y*.9+x*.02)*.32;
                r=100+72*k;g=141+83*k;bl=143+86*k;
              }
              let coverage=1;
              if(alphaMap){
                const u=Math.floor((u0+s*du+t*eu)/z/Math.max(.0001,rx)*alphaMap.dim)&(alphaMap.dim-1);
                const v=Math.floor((v0+s*dv+t*ev)/z/Math.max(.0001,ry)*alphaMap.dim)&(alphaMap.dim-1);
                coverage=alphaMap.pixels[(v*alphaMap.dim+u)*4+1]/255*Math.max(0,Math.min(1,mat.opacity));
                if(coverage<.012)continue;
              }
              if(!alphaMap||mat.depthWrite)this.depth[idx]=z;
              const haze=fog.density*.91+.008;const f=Math.min(.98,haze*haze/(z*z+haze*haze));
              const light=1-f;
              const k=idx*4;
              const rr=light*(r*colorR+em*135)+fr*f,gg=light*(g*colorG+em*64)+fg*f,bb=light*(bl*colorB+em*17)+fb*f;
              if(alphaMap&&mat.blending===T.AdditiveBlending){
                data[k]+=rr*coverage;data[k+1]+=gg*coverage;data[k+2]+=bb*coverage;
              }else if(alphaMap){
                data[k]=data[k]*(1-coverage)+rr*coverage;data[k+1]=data[k+1]*(1-coverage)+gg*coverage;data[k+2]=data[k+2]*(1-coverage)+bb*coverage;
              }else{data[k]=rr;data[k+1]=gg;data[k+2]=bb;}
            }
          }
        }
      }
    }
    if(layer===land&&!cache){
      if(this.bg?.length!==data.length){this.bg=data.slice();this.bgZ=this.depth.slice();}
      else{this.bg.set(data);this.bgZ!.set(this.depth);}
      this.view.copy(pv);this.room=room;this.sceneryCount=this.tris;
    }
    }
    const ctx=this.ctx;ctx.putImageData(this.frame,0,0);
    ctx.globalCompositeOperation='lighter';
    const glow=(pos:T.Vector3,r:number,color:string)=>{
      pos.project(camera);if(Math.abs(pos.x)>1.1||Math.abs(pos.y)>1.1||pos.z>1||pos.z<0)return;
      const x=(1+pos.x)*w*.5,y=(1-pos.y)*h*.5;
      const sz=Math.max(1,r*(1-pos.z)*h*2.2);
      if(sz<3){ctx.fillStyle=color;ctx.fillRect(x,y,1.35,1.35);return;}
      const g=ctx.createRadialGradient(x,y,0,x,y,sz);g.addColorStop(0,'#fdf0bf');g.addColorStop(.22,color);g.addColorStop(1,'#e6480500');
      ctx.fillStyle=g;ctx.fillRect(x-sz,y-sz,sz*2,sz*2);
    };
    for(const o of this.particles){
      if(o instanceof T.Points){
        const v=o.geometry.attributes.position;
        for(let i=0;i<v.count;i++)glow(tmp.fromBufferAttribute(v,i),.008,'#f8edce92');
      }else if(o instanceof T.InstancedMesh){
        for(let i=0;i<o.count;i++){o.getMatrixAt(i,inst);tmp.setFromMatrixPosition(inst);if(tmp.y>0)glow(tmp,.044,'#ff9834');}
      }else glow(o.getWorldPosition(tmp),o instanceof T.Sprite?1.01:.31,'#ff721255');
    }
    ctx.globalCompositeOperation='source-over';
    if(!this.last)this.last=performance.now();
    this.frames++;
    if(this.frames%15===0){
      const now=performance.now();
      this.domElement.setAttribute('aria-description','CPU · '+Math.round(15000/(now-this.last))+' FPS · '+this.tris+' visible triangles');
      this.last=now;
    }
  }
}
