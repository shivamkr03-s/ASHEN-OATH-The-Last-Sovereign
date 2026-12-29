import {defaults,type Options} from '../game/mobile';
import type {GameSettings} from '../game/types';
import {fullscreen} from './TouchHud';

export function MobileOptions({settings,update}:{settings:GameSettings;update:(s:GameSettings)=>void}){
  const o=settings.mobile??defaults;
  function set(p:Partial<Options>){update({...settings,mobile:{...o,...p}});}
  function choice(key:keyof Options,label:string,values:(number|string)[]){
    return <label>{label}<select value={String(o[key])} onChange={e=>set({[key]:key==='fps'?+e.target.value:e.target.value,...key==='layout'?{buttons:{}}:{}})}>{values.map(v=><option key={v}>{v}</option>)}</select></label>
  }
  function range(key:keyof Options,label:string,min=.4,max=2){
    return <label>{label}<input type="range" min={min} max={max} step=".05" value={Number(o[key])} onChange={e=>set({[key]:+e.target.value})}/><span>{Math.round(Number(o[key])*100)}%</span></label>
  }
  function toggle(key:keyof Options,label:string){return <label>{label}<input type="checkbox" checked={!!o[key]} onChange={async e=>{
    const on=e.target.checked;
    if(on&&key==='gyro'&&typeof (window.DeviceMotionEvent as any)?.requestPermission==='function'){
      try{if(await (window.DeviceMotionEvent as any).requestPermission()!=='granted')return;}catch{return;}
    }
    set({[key]:on,...key==='left'?{buttons:{}}:{}});
  }}/></label>}
  return <div className="v6-settings">
    <section><h3>Touch controls</h3>
      {choice('touch','Touch HUD',['Auto','On','Off'])}
      {choice('layout','Layout',['Two fingers','Three fingers','Four fingers'])}
      {toggle('left','Left-handed')}
      {toggle('floating','Floating joystick')}{toggle('sprint','Sprint on full drag')}
      {range('sens','Stick sensitivity')}{range('dead','Dead zone',0,.4)}
      {range('stick','Joystick size',.7,1.4)}{range('size','Button size',.8,1.15)}{range('opacity','Opacity',.3,1)}
      <p>In a fight, tap the sliders to move and resize individual buttons. Changing layout resets positions.</p>
      <button className="btn-stone py-2" onClick={()=>set({buttons:{},layout:defaults.layout,left:false,size:1,stick:1,opacity:.89})}>Reset layout</button>
    </section>
    <section><h3>Combat & view</h3>
      {choice('difficulty','Difficulty',['Easy','Normal','Hard','Nightmare'])}
      {range('cameraX','Horizontal')}{range('cameraY','Vertical')}
      {toggle('invert','Invert camera Y')}{toggle('recenter','Recenter on run')}{toggle('assist','Melee aim assist')}
      {toggle('bars','Enemy health')}{toggle('damage','Damage numbers')}{toggle('tutorial','Training hints')}
      {typeof navigator.vibrate==='function'&&toggle('haptics','Vibration')}
      {typeof window.DeviceMotionEvent!=='undefined'&&toggle('gyro','Gyroscope')}
      {document.fullscreenEnabled&&<button className="btn-stone py-2" onClick={fullscreen}>Toggle fullscreen</button>}
    </section>
    <section><h3>Performance</h3>
      {choice('fps','FPS limit',[30,45,60,90,120])}
      {toggle('showFPS','FPS counter')}{toggle('battery','Battery saver · 30 FPS')}{toggle('adaptive','Dynamic resolution')}
      {range('scale','Render scale',.6,1.2)}{range('particles','Particles',.3,1.2)}
      {toggle('cycle','Daylight cycle')}{toggle('shine','Environment reflections')}{toggle('shadows','Shadows above Low')}
      <p>Frame rate depends on your display and GPU. On iPhone, use Share and Add to Home Screen for a larger view.</p>
    </section>
  </div>
}

