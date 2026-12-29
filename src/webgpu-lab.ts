// Separate WebGPU compatibility test of the original GLB. The gameplay
// renderer intentionally remains WebGL2 until original GLSL/TSL migration.
import * as T from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const status=document.querySelector<HTMLDivElement>('#status')!;
const area=document.querySelector<HTMLElement>('#stage')!;
const fps=document.querySelector<HTMLElement>('#fps')!;
const keySlider=document.querySelector<HTMLInputElement>('#intensity')!;
const orbit=document.querySelector<HTMLInputElement>('#orbit')!;
async function main(){
  const renderer=new T.WebGPURenderer({antialias:true,powerPreference:'high-performance',forceWebGL:!navigator.gpu});
  try{await renderer.init();}catch(error){status.textContent='Renderer unsupported on this device';fps.textContent=String(error).slice(0,130);return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setSize(innerWidth,innerHeight);
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;area.append(renderer.domElement);
  const actualGPU=Boolean((renderer.backend as unknown as {isWebGPUBackend?:boolean}).isWebGPUBackend);
  document.body.dataset.backend=actualGPU?'webgpu':'webgl2';
  status.textContent=actualGPU?'WebGPU backend active':'WebGL2 fallback active';
  const scene=new T.Scene();scene.background=new T.Color('#151922');
  const camera=new T.PerspectiveCamera(35,innerWidth/innerHeight,.01,40);
  camera.position.set(.66,.34,.98);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.target.set(0,.04,0);controls.enableDamping=true;controls.minDistance=.48;controls.maxDistance=2.5;
  const warm=new T.DirectionalLight('#ffe0ab',4.2);warm.position.set(.8,1.3,1.5);scene.add(warm);
  const rim=new T.DirectionalLight('#91b6e9',3.5);rim.position.set(-1.4,.5,-1);scene.add(rim);
  scene.add(new T.HemisphereLight('#cbd7ff','#43302c',1.2));
  const floor=new T.Mesh(new T.CircleGeometry(.55,64),new T.MeshStandardMaterial({color:'#30323a',roughness:.84,metalness:.1}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.18;scene.add(floor);
  const plinth=new T.Mesh(new T.CylinderGeometry(.185,.215,.055,48),new T.MeshStandardMaterial({color:'#34373e',roughness:.59,metalness:.32}));plinth.position.y=-.16;scene.add(plinth);
  try{const hdr=await new HDRLoader().loadAsync('/assets/world/abbey.hdr');hdr.mapping=T.EquirectangularReflectionMapping;scene.environment=hdr;scene.environmentIntensity=.8;}catch{/* Directional lights remain sufficient */}
  let model:T.Object3D;
  try{
    model=(await new GLTFLoader().loadAsync('/assets/forged/oath-helm.glb')).scene;
    try{
      const map=await new T.TextureLoader().loadAsync('/assets/world/armor.webp');map.colorSpace=T.SRGBColorSpace;map.flipY=false;
      model.traverse(o=>{if(o instanceof T.Mesh&&o.geometry.hasAttribute('uv')){
        const m=o.material as T.MeshStandardMaterial;if(m.name==='oath_plate_steel'){m.map=map;m.needsUpdate=true;}
      }});
    }catch{/* Original GLB PBR material remains. */}
    scene.add(model);document.body.dataset.model='loaded';
  }
  catch{status.textContent+=' · GLB failed to load';return;}
  keySlider.addEventListener('input',()=>{warm.intensity=Number(keySlider.value);});
  addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
  let start=performance.now(),frames=0,previous=start;
  renderer.setAnimationLoop(()=>{
    const now=performance.now(),dt=Math.min((now-previous)/1000,.05);previous=now;
    if(orbit.checked)model.rotation.y+=dt*.34;
    controls.update();renderer.render(scene,camera);frames++;
    if(now-start>=1000){fps.textContent=Math.round(frames*1000/(now-start))+' FPS · '+renderer.domElement.width+' × '+renderer.domElement.height+' preview';frames=0;start=now;}
  });
}
main().catch(e=>{status.textContent='Preview unavailable';fps.textContent=String(e).slice(0,130);});
