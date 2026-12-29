import {useEffect,useRef,useState,type PointerEvent as PE,type CSSProperties} from 'react';
import {Swords, Sword, Shield, ShieldPlus, ShieldCheck, Scan, Moon, Sun, Zap, Flame, Crosshair, RotateCcw, Footprints, Rabbit, Wind, ChevronsUp, EyeOff, Hand, CircleDot, Snowflake, Ghost, Axe, Plus, FlaskConical, Crown, Feather, Move, Settings, Pause, X, Maximize, Backpack, Compass, Joystick, ScrollText, PersonStanding, BowArrow, SkipForward, SlidersHorizontal, ChevronsRight, Sparkles, WandSparkles, Droplets, Bolt, CircleDashed, MousePointer2} from 'lucide-react';
import type {AshenGameEngine} from '../game/engine';
import type {GameSettings,HudSnapshot,SaveState} from '../game/types';
import {WEAPONS} from '../game/catalog';
import {buttons,type ButtonID} from '../game/layout';
import {analog,arts,defaults,lessonActions,type Act,type Art,type Options,type Pos} from '../game/mobile';

const icons={stick:Move,light:Swords,heavy:Axe,block:Shield,parry:ShieldCheck,jump:ChevronsUp,dodge:RotateCcw,dash:Wind,sprint:ChevronsRight,run:Footprints,stealth:EyeOff,lock:Scan,spell:WandSparkles,heal:FlaskConical,mana:Droplets,weapon:Sword,inferno:Flame,thunder:Zap,ultimate:Crown,use:Hand,wheel:Plus,finish:SkullMark,aim:Crosshair,clone:Ghost,frost:Snowflake};
function SkullMark(){return <Swords/>}
const labels:Record<ButtonID,string>={stick:'Move',light:'Strike',heavy:'Heavy',dodge:'Dodge',block:'Guard',parry:'Parry',jump:'Jump',dash:'Dash',lock:'Lock',spell:'Spell',heal:'Heal',mana:'Mana',run:'Auto-run',sprint:'Sprint',stealth:'Crouch',weapon:'Weapon',wheel:'Quick items',inferno:'Inferno',thunder:'Thunder',ultimate:'Awaken',use:'Interact',finish:'Finish',aim:'Aim',clone:'Shadow Clone',frost:'Frozen Eclipse'};
const tones:Partial<Record<ButtonID,string>>={light:'#ffe3a0',heavy:'#ffbb86',ultimate:'#d9acff',spell:'#72e5ff',heal:'#ff9484',inferno:'#ff9a61',thunder:'#9fcaff',dash:'#baa1ff',finish:'#ffaf77',use:'#fff3b3'};
type Props={engine:AshenGameEngine;hud:HudSnapshot;save:SaveState;settings:GameSettings;change:(o:Options)=>void;open:(name:string)=>void};
type Finger={id:ButtonID|'camera';x:number;y:number;sx:number;sy:number;t:number;timer?:number;pos?:Pos};
export function fullscreen(){
  if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
  else document.documentElement.requestFullscreen?.().then(()=>{(screen.orientation as any)?.lock?.('landscape')?.catch(()=>{})}).catch(()=>{});
}
export function TouchHud({engine:g,hud:h,save,settings,change,open}:Props){
  const opt=settings.mobile??defaults;
  const live=h.live;
  const [sheet,setSheet]=useState<'gear'|'more'|'edit'|''>('');
  const [selected,select]=useState<ButtonID>('light');
  const [draft,setDraft]=useState(opt);
  const edit=sheet==='edit';
  const opts=edit?draft:opt;
  const root=useRef<HTMLDivElement>(null);
  const [viewport,resize]=useState({w:innerWidth,h:innerHeight});
  const fingers=useRef(new Map<number,Finger>()).current;
  const joy=useRef<HTMLDivElement>(null);
  const [pressed,setPressed]=useState<string[]>([]);
  const params=buttons(viewport.w,viewport.h,opts,edit);
  const u=Math.min(viewport.w/720,viewport.h/380,1.55);
  const list=()=>[...fingers.values()];
  const cameras=()=>list().filter(i=>i.id==='camera');
  function releaseAll(){
    fingers.forEach(f=>clearTimeout(f.timer));fingers.clear();g.clearInputs();
    if(joy.current){joy.current.style.transform='';(joy.current.firstElementChild as HTMLElement).style.transform='';}
    setPressed([]);
  }
  useEffect(()=>{
    const ro=new ResizeObserver(([ev])=>{releaseAll();resize({w:ev.contentRect.width,h:ev.contentRect.height});});
    ro.observe(root.current!);
    const cancel=()=>releaseAll();
    window.addEventListener('blur',cancel);
    return ()=>{ro.disconnect();window.removeEventListener('blur',cancel);fingers.forEach(f=>clearTimeout(f.timer));g.clearInputs();g.overlay=false;};
  },[]);
  useEffect(()=>{
    if(!opt.gyro)return;
    const gyro=(ev:DeviceMotionEvent)=>{const rate=ev.rotationRate;if(rate&&!g.overlay)g.look((rate.beta??0)*.06,(rate.alpha??0)*.05);};
    window.addEventListener('devicemotion',gyro);return()=>window.removeEventListener('devicemotion',gyro);
  },[opt.gyro]);
  const show=(which:typeof sheet)=>{releaseAll();g.overlay=!!which;setSheet(which);if(which==='edit')setDraft(opt);};
  const updateDraft=(id:ButtonID,patch:Partial<Pos>)=>{
    const p=params[id]!;
    setDraft(d=>({...d,buttons:{...d.buttons,[id]:{...(d.buttons[id]??{x:p.x/viewport.w,y:p.y/viewport.h,size:1,opacity:d.opacity}),...patch}}}));
  };
  const onDown=(e:PE<HTMLDivElement>)=>{
    const target=e.target as HTMLElement;
    if(target.closest('[data-ui]')||sheet&&!edit)return;
    const rect=root.current!.getBoundingClientRect();
    const x=e.clientX-rect.left,y=e.clientY-rect.top;
    const key=target.closest<HTMLElement>('[data-act]')?.dataset.act as ButtonID|undefined;
    const left=(opts.left?viewport.w-x:x)<viewport.w*.39;
    const id=key||(!edit&&left&&y>viewport.h*.33&&opts.floating&&!list().some(f=>f.id==='stick')?'stick':'camera');
    if(edit&&!key||id!=='camera'&&list().some(f=>f.id===id))return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    const f:Finger={id,x,y,sx:x,sy:y,t:performance.now(),pos:id==='camera'?undefined:params[id]};
    fingers.set(e.pointerId,f);setPressed(list().map(i=>i.id));
    if(edit&&id!=='camera'){select(id);return;}
    if(id==='stick'){
      const p=params.stick!;
      if(!opts.floating){f.sx=p.x;f.sy=p.y;}
      else if(joy.current)joy.current.style.transform='translate('+(x-p.x)+'px,'+(y-p.y)+'px)';
      onMove(e);
    }else if(id==='weapon')f.timer=window.setTimeout(()=>show('gear'),400);
    else if(id==='wheel')show('more');
    else if(id!=='camera')g.action(id);
  };
  const onMove=(e:PE<HTMLDivElement>)=>{
    const f=fingers.get(e.pointerId);if(!f)return;
    const rect=root.current!.getBoundingClientRect();
    const x=e.clientX-rect.left,y=e.clientY-rect.top;
    if(edit&&f.id!=='camera'&&f.pos){
      updateDraft(f.id,{x:Math.max(.03,Math.min(.97,(f.pos.x+x-f.sx)/viewport.w)),y:Math.max(.05,Math.min(.95,(f.pos.y+y-f.sy)/viewport.h))});
    }else if(f.id==='stick'){
      const r=params.stick!.size*.37;
      const a=analog(x-f.sx,y-f.sy,r,opts.dead,opts.sens);
      const nub=joy.current?.firstElementChild as HTMLElement;
      if(nub)nub.style.transform='translate('+a.x*r+'px,'+a.z*r+'px)';
      g.stick(a.x,a.z);
    }else if(f.id==='camera'){
      const other=cameras().find(a=>a!==f);
      if(other){g.zoom((Math.hypot(f.x-other.x,f.y-other.y)-Math.hypot(x-other.x,y-other.y))*.023);}
      else g.look(x-f.x,y-f.y);
    }
    f.x=x;f.y=y;
  };
  function onUp(e:PE<HTMLDivElement>){
    const f=fingers.get(e.pointerId);if(!f)return;
    const cancel=e.type!=='pointerup';
    clearTimeout(f.timer);fingers.delete(e.pointerId);setPressed(list().map(i=>i.id));
    if(edit)return;
    if(f.id==='stick'){
      g.stick(0,0);if(joy.current){joy.current.style.transform='';(joy.current.firstElementChild as HTMLElement).style.transform='';}
    }else if(f.id==='camera'){
      if(!cancel&&h.lockedOn&&Math.abs(f.x-f.sx)>57&&performance.now()-f.t<420)g.switchTarget(f.x>f.sx?1:-1);
    }else if(f.id==='weapon'&&!cancel)g.action('weapon');
    else g.action(f.id,false,cancel);
  }
  const meter=(val:number,max:number,color:string)=><div className="v6-track"><i style={{width:Math.max(0,val/max*100)+'%',backgroundColor:color}}/></div>;
  const d=h.activeDialogue;
  const heading=Math.round((360-h.headingDeg)%360);
  const badge=live?.goal||h.questObjective;
  const word=live?.finish||'Finish';
  const focus=live?.mode==='training'&&opt.tutorial?lessonActions[live.lesson]:'';
  return <div className={'v6-stage '+(h.lowHpRatio<.3?'v6-hurt':'')} onContextMenu={e=>e.preventDefault()}>
    <div ref={root} className="v6-plane" style={{'--u':u+'px'} as CSSProperties} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp}>
    <div className="v6-vitals">
      <div className="v6-face"><span>{h.level}</span></div>
      <div className="v6-bars"><div className="v6-name"><b>{save.playerName}</b><span>{h.hp} / {h.maxHp}</span></div>
        {meter(h.hp,h.maxHp,'#df4d4b')}{meter(h.stamina,h.maxStamina,'#90ce71')}{meter(h.mana,h.maxMana,'#49c0e5')}{meter(live?.soul??0,100,'#bb83ee')}
      </div>
    </div>
    <div className="v6-compass"><b>·　{['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]}　{heading}°　·</b>
      {h.bossActive?<><strong>{h.bossName} · {h.bossPhase===2?'II':'I'}</strong>{meter(h.bossHp,h.bossMaxHp,'#d84832')}</>:<><span>{badge}</span>
      {opt.bars&&live?.target&&<div>{live.target}{meter(live.hp,1,'#d05b4d')}</div>}</>}
    </div>
    <div data-ui className="v6-top" style={{visibility:edit?'hidden':'visible'}}>
      <button aria-label="Customize HUD" onClick={()=>show('edit')}><SlidersHorizontal/></button>
      <button aria-label="Gear" onClick={()=>open('equipment')}><Backpack/></button>
      {document.fullscreenEnabled&&<button aria-label="Fullscreen" onClick={fullscreen}><Maximize/></button>}
      <button aria-label="Settings" onClick={()=>open('settings')}><Settings/></button>
      <button aria-label="Pause" onClick={()=>g.setMode('paused')}><Pause/></button>
    </div>
    <button data-ui aria-label="Quests and map" className="v6-map" style={{visibility:edit?'hidden':'visible'}} onClick={()=>open('quests')}>
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="29" fill="none" stroke="#c2aa8255"/><path d="M0 50H100 M50 0V100" stroke="#c2aa8244"/><text x="50" y="13" textAnchor="middle" fill="#fdd88e" fontSize="13">N</text>
      {h.minimapEntities.map((a,i)=>{const dx=(a.x-h.playerX)*1.6,dz=(a.z-h.playerZ)*1.6,c=Math.max(1,Math.hypot(dx,dz)/42);
        return <circle key={i} cx={50+dx/c} cy={50+dz/c} r={a.kind==='boss'?5:3.1} fill={a.kind==='enemy'||a.kind==='boss'?'#ff7565':a.kind==='bonfire'?'#ffcb52':'#69e0ff'}/>})}
      <path fill="#fff3ce" d="M50 40L56 58 50 55 44 58Z" transform={'rotate('+heading+' 50 50)'}/></svg>
    </button>
    {h.lockScreenPos&&<Crosshair className="v6-mark" style={{left:h.lockScreenPos.x+'%',top:h.lockScreenPos.y+'%'}}/>}
    {live?.aim&&!h.lockedOn&&<Crosshair className="v6-mark" style={{left:'50%',top:'50%'}}/>}
    {h.callouts.map(c=><b key={c.id} className="v6-label" style={{left:c.x+'%',top:c.y+'%',color:c.color}}>{c.text}</b>)}
    {h.bannerText&&!edit&&<div key={h.bannerNonce} className="v6-banner banner-reveal">{h.bannerText}</div>}
    <div className="v6-caption">{opt.showFPS&&live?.fps?live.fps+' FPS · ':''}{h.weaponName}{live?.boost?' · '+Math.ceil(live.boost)+'s':''}{h.comboStep>1?' · ×'+h.comboStep:''}</div>
    {(Object.keys(params) as ButtonID[]).map(id=>{
      const p=params[id]!,Icon=id==='light'&&h.weaponKind==='bow'?BowArrow:icons[id];
      if(!edit&&((id==='use'&&!h.promptText)||(id==='finish'&&!live?.finish)||(id==='aim'&&!['bow','staff'].includes(h.weaponKind))))return null;
      const on=pressed.includes(id)||(id==='lock'&&h.lockedOn)||(id==='block'&&h.shieldBlocking)||(id==='sprint'&&live?.sprint)||(id==='run'&&live?.run)||(id==='stealth'&&live?.stealth)||(id==='aim'&&live?.aim);
      const cd=id==='spell'?h.spellCooldown:live?.cds[id]||0;
      const fill=id==='ultimate'?(live?.boost?(live.boost/(save.talents?.includes('surge')?14:10)):(live?.soul??0)/100):id==='heavy'?live?.charged||0:cd?cd/(arts[id as Art]?.[2]??4):0;
      const cost=arts[id as Art]?.[1]??0;
      const quiet=!edit&&(id==='heal'&&(h.flasks<=0||h.hp>=h.maxHp)||id==='spell'&&h.mana<h.spellManaCost||h.mana<cost||id==='ultimate'&&fill<1&&!live?.boost);
      const style={left:p.x,top:p.y,width:p.size,height:p.size,opacity:on||edit?1:p.opacity*(quiet?.6:1),'--tone':tones[id]??'#fff2d5','--progress':fill*360+'deg'} as CSSProperties;
      const cls='v6-control '+(on?'is-down ':'')+((edit&&selected===id)||(!edit&&(focus===id||focus==='move'&&id==='stick'||focus==='skill'&&id==='thunder'||id==='finish'||id==='ultimate'&&fill===1))?'v6-active ':'');
      if(id==='stick')return <div key={id} data-act={id} className={cls+'v6-stick'} style={style}><div ref={joy}><i/></div></div>;
      return <button key={id} type="button" data-act={id} aria-label={labels[id]} title={labels[id]} className={cls} style={style}>
        <Icon strokeWidth={1.6}/>{cd>0&&<em>{Math.ceil(cd)}</em>}
        {id==='heal'&&<b>{h.flasks}</b>}
        <span>{id==='wheel'?'More':id==='use'?h.promptText?.replace('[E] ','')||labels.use:id==='finish'?word:id==='ultimate'?(live?.boost?Math.ceil(live.boost)+'s':Math.floor(live?.soul||0)+'%'):id==='light'&&h.weaponKind==='bow'?'Fire':labels[id]}</span>
      </button>
    })}
    {d&&(settings.subtitlesEnabled||d.choices?.length)&&!edit&&<div data-ui className="v6-dialog"><strong>{d.speaker}</strong> {settings.subtitlesEnabled&&d.text}
      <div>{d.choices?.map(a=><button key={a.id} className="btn-stone" onClick={()=>g.handleDialogueChoice(a)}>{settings.voiceLanguage==='hi'?a.labelHi:a.labelEn}</button>)}</div></div>}
    {edit&&<div data-ui className="v6-edit">
      <div><strong>{labels[selected]}</strong> · Drag a control</div>
      <label>Size <input type="range" min=".7" max="1.55" step=".05" value={draft.buttons[selected]?.size??1} onChange={e=>updateDraft(selected,{size:+e.target.value})}/></label>
      <label>Opacity <input type="range" min=".25" max="1" step=".05" value={draft.buttons[selected]?.opacity??draft.opacity} onChange={e=>updateDraft(selected,{opacity:+e.target.value})}/></label>
      <div><button onClick={()=>setDraft({...draft,buttons:{},size:1,stick:1,opacity:.89})}>Reset</button><button onClick={()=>show('')}>Cancel</button><button className="btn-gold" onClick={()=>{change(draft);show('')}}>Save</button></div>
    </div>}
    </div>
    {(sheet==='more'||sheet==='gear')&&<section data-ui className="v6-sheet" onClick={()=>show('')}>
      <div className="v6-wheel" onClick={e=>e.stopPropagation()}>
        <h2>{sheet==='gear'?'Select weapon':'Quick actions'}</h2>
        {sheet==='gear'?save.unlockedWeapons.map(id=><button key={id} className={id===save.equippedWeaponId?'btn-gold':'btn-stone'} onClick={()=>{g.equipNow(id);show('')}}><Sword/>{WEAPONS[id]?.name}</button>):
          (['mana','clone','frost','heal','weapon','aim'] as Act[]).map(id=>{const Icon=icons[id];return <button key={id} className="btn-stone" disabled={!!live?.cds[id]||h.mana<(arts[id as Art]?.[1]??0)||id==='mana'&&!live?.manaPots} onClick={()=>{if(id==='weapon'){show('gear');return;}show('');g.action(id);}}><Icon/>{labels[id]}{id==='mana'?' ×'+live?.manaPots:live?.cds[id]?' '+Math.ceil(live.cds[id])+'s':''}</button>})}
        <button className="btn-stone v6-done" onClick={()=>show('')}>Close</button>
      </div>
    </section>}
  </div>
}

