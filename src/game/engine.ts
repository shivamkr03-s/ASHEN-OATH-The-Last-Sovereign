import {EnvironmentPhysics,loadRapier} from './environmentPhysics';
import {poseForgedGait,attachOathHelm} from './forgedActors';
import {defaults,arts,skills,padKeys,desktop,velocity,trials,lessonActions,skillLabels,type Art,type Act,type Trial,type TrialMode,type Live} from './mobile';
import {spiritWings,stormBolt} from './awaken';
import {CpuRenderer} from './cpuRenderer';
import {Character, readRealm, disposeRealm, releaseObject, setPublicSceneryLOD, type RealmArt} from './realmArt';
import {dressRuins} from './scenery';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {assetUrl} from './assetUrl';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AshenAudioEngine } from './audio';
import { ARMORS, BIOMES, BOSSES, SPELLS, WEAPONS } from './catalog';
import {
  BOSS_INTRO_LINE_BY_ID,
  DialogueEngine,
  type ActiveDialogue,
  type DialogueChoice,
  type DialogueHistoryItem,
} from './dialogueEngine';
import {
  buildBossModel,
  buildEnemyModel,
  buildPlayerKnight,
  type ArticulatedRig,
} from './models';
import {
  CombatStateMachine,
  pointToSegmentDistSqXZ,
  type CombatActionSpec,
} from './combatStateMachine';
import {
  applyBossDefeat,equippedArmor,
  canAcquireAttackToken,
  checkParryTiming,
  computeAngleDelta,
  computeDamageWithResist,
  computeDerivedStats,
  computeSpellDamage,
  resolveMeleeHit,
  selectNextEnemyAction,
  sovereignPowerScale,
  updateInputBuffer,
} from './rules';
import { createGameTextures, type GameTextureSet } from './textures';
import type {
  BiomeId,
  BossDef,
  EnemyArchetype,
  EnemyBehaviorState,
  FloatingCallout,
  GameMode,
  GameSettings,
  HudSnapshot,
  MinimapEntity,
  SaveState,
} from './types';
import { buildBiomeWorld, type BuiltBiomeWorld } from './world';

interface EnemyActor {
  id: number;
  archetype: EnemyArchetype;
  variant?:string;
  rig: ArticulatedRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  damage: number;
  shardReward: number;
  state: EnemyBehaviorState;
  stateTimer: number;
  cooldown: number;
  attackHitDone: boolean;
  hasToken: boolean;
  hitFlashTimer: number;
  deadTimer: number;
  strafeDir: number;
  gaitPhase: number;
  homeX: number;
  homeZ: number;
  telegraphRing: THREE.Mesh;
}

interface BossActor {
  def: BossDef;
  rig: ArticulatedRig;
  x: number;
  z: number;
  facing: number;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  phase: 1 | 2;
  active: boolean;
  state: 'idle' | 'chase' | 'windup' | 'attack' | 'recover' | 'stagger' | 'dead';
  attackPattern: 'sweep' | 'slam' | 'nova';
  stateTimer: number;
  cooldown: number;
  attackHitDone: boolean;
  hitFlashTimer: number;
  deadTimer: number;
  gaitPhase: number;
  telegraphRing: THREE.Mesh;
}

interface Projectile {
  arrow?:boolean;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  fromPlayer: boolean;
  damage: number;
  radius: number;
  life: number;
  color: string;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onSaveChange: (nextSave: SaveState) => void;
  onModeChange: (mode: GameMode) => void;
  onOpenSanctuary: (initialTab?: string) => void;
  onSettingsChange?: (settings: GameSettings)=>void;
  onProgress?:(value:number)=>void;
  onArtReady?: (ready:boolean)=>void;
  onWebglError?: () => void;
}

const PARTICLE_POOL_SIZE = 180;

// Reusable scratch math objects (zero GC in loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class AshenGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: GameTextureSet;
  private audio: AshenAudioEngine;
  private dialogue: DialogueEngine;
  private compatibility=false;
  private isSoftwareGl: boolean;
  private rafId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;

  // Cinematic sequence timers
  private introLines = ['intro_01_kingdom', 'intro_02_catastrophe', 'intro_03_awakening', 'intro_04_lyra'];
  private introSceneIndex = 0;
  private introSceneElapsed = 0;
  private bossIntroElapsed = 0;
  private bossIntroDuration = 4.2;
  private thunderTimer = 14;

  // Game state
  private mode: GameMode = 'title';
  private save: SaveState;
  private settings: GameSettings;

  // World & actors
  private world: BuiltBiomeWorld | null = null;
  private environmentPhysics?:EnvironmentPhysics;
  private art?:RealmArt;
  private wanderer?:Character;
  private cast=new Map<THREE.Group,Character>();
  private environment?:THREE.WebGLRenderTarget;
  private readonly impactLight = new THREE.PointLight(0xff9038,0,5.3,1.85);
  private impactRing!: THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;
  private impactLife=0;
  private sceneryLow=false; private lastShadowUpdate=0;
  private lowShadowMode=false; private slowShadowWindows=0; private fastShadowWindows=0;
  private introPreview=false;
  private previousMode:GameMode='title';
  private playerRig: ArticulatedRig;
  private slashArc: THREE.Mesh;
  private enemies: EnemyActor[] = [];
  private boss: BossActor | null = null;
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  // Player kinematic & combat state
  private px = 0;
  private pz = 28;
  private pFacing = Math.PI; // Facing north (-Z) toward bonfire & cathedral
  private pSpeed = 0;
  private pGait = 0;
  private hp = 320;
  private hpGhost = 320;
  private staminaGhost = 160;
  private mana = 168;
  private flasks = 4;
  private bossHpGhost = 0;

  private combatSM = new CombatStateMachine();
  private prevWeaponTipX = 0;
  private prevWeaponTipZ = 0;
  private prevWeaponTipValid = false;
  private pDodgeDirX = 0;
  private pDodgeDirZ = -1;
  private pSpellCooldown = 0;
  private pHitFlashTimer = 0;
  private pFootstepAccum = 0;

  // Juice
  private hitstopTimer = 0;
  private trauma = 0;
  private callouts: FloatingCallout[] = [];
  private calloutIdCounter = 1;
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerKind: HudSnapshot['bannerKind'] = null;
  private bannerTimer = 0;
  private bannerNonce = 0;

  // Camera — heroic third-person over-the-shoulder Souls framing
  private camYaw = 0; // 0 => behind player looking north (-Z)
  private camPitch = 0.205;
  private camDist = 4.77;
  private camPosCurrent = new THREE.Vector3(0, 3.2, 34);
  private camTargetCurrent = new THREE.Vector3(0, 1.9, 20);
  private lockedEnemyId: number | 'boss' | null = null;
  private titleOrbitAngle = 0.4;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Input buffers
  private keys = new Set<string>();
  private bufLight = 0;
  private bufHeavy = 0;
  private bufDodge = 0;
  private bufParry = 0;
  private bufSpell = 0;
  private bufHeal = 0;
  private bufInteract = 0;
  private hudThrottle = 0;
  private saveTimeAccum = 0;

  private resizeObserver: ResizeObserver;
  private nextEnemyId = 1;

  public overlay=false;
  private get opts(){return this.settings.mobile??defaults}
  private stickX=0; private stickZ=0;
  private gameX=0; private gameZ=0; private pad=new Set<number>();
  private charge=-1; private pendingPower=0; private strikePower=1; private shot=false;
  private height=0; private lift=0; private land=0; private sprint=false; private crouch=false; private run=false;
  private dashLeft=0; private dashX=0; private dashZ=0;
  private targetAim=false; private guarding=false; private quietCam=0;
  private counterTime=0; private slow=0; private frozen=0; private flash=0; private boost=0;
  private soul=0; private manaPots=3; private cds:Record<string,number>={};
  private readonly wings=spiritWings();
  private readonly storm=stormBolt();
  private readonly soulLight=new THREE.PointLight(0xb188ff,0,5);
  private echo?:Character; private phantom=new THREE.Group(); private echoTime=0; private echoHit=0;
  private fps=0; private countFrames=0; private fpsTime=0; private adaptiveScale=1;
  private lesson=0; private wave=1; private nextWave=0; private bestWave=0;
  private campaign?:SaveState; private result=''; private epoch=0;
  public trial:TrialMode='story';
  private rush:BiomeId[]=['infernal_forge','whispering_forest','abyssal_coast','frozen_kingdom','forgotten_kingdom'];
  private achievement(title:string){
    try{
      const key='ashen_realm_badges_v6';
      const badges:string[]=JSON.parse(localStorage.getItem(key)??'[]');
      if(!badges.includes(title)){localStorage.setItem(key,JSON.stringify([...badges,title]));this.pushCallout(title,.5,.31,'#ffdc88','info');}
    }catch{}
  }
  public enterTrial(mode:Trial){
    if(!this.campaign)this.campaign=structuredClone(this.save);
    this.trial=mode;
    this.wave=1;this.lesson=0;this.result='';this.nextWave=0;
    try{this.bestWave=Number(localStorage.getItem('ashen_best_'+mode))||0;}catch{}
    const temp={...structuredClone(this.campaign),introSeen:true,unlockedWeapons:Object.keys(WEAPONS),currentBiome:mode==='rush'?this.rush[0]:this.campaign.currentBiome};
    this.startNewJourney(temp);this.callbacks.onSaveChange(temp);
    this.startPlaying(true);
    this.showBanner(trials[mode][0],null,'area');
  }
  private restoreStory(){
    if(!this.campaign)return;
    const original=this.campaign;
    this.trial='story';this.campaign=undefined;
    this.wave=1;this.result='';this.nextWave=0;
    this.startNewJourney(original);
    this.callbacks.onSaveChange(original);
  }
  private stageTrial(){
    if(this.trial==='story'||!this.world)return;
    const m=this.trial;
    const solo=m==='duel'||m==='training';
    if(m!=='rush'&&this.boss){
      const b=this.boss;
      b.state='dead';b.deadTimer=0;b.rig.root.visible=false;b.telegraphRing.visible=false;
    }
    if(m==='rush'&&this.boss){
      this.boss.def={...this.boss.def,name:['The Ashen King','Crimson Warden','The Void Serpent','Fallen Celestial','Lord of the Hollow Realm'][this.wave-1]};
      this.px=0;this.pz=this.boss.z+12;
      this.playerRig.root.position.set(0,0,this.pz);
    }
    const num=solo?1:m==='rush'||m==='explore'?0:Math.min(4,this.wave+1);
    this.enemies.forEach((e,i)=>{
      if(i>=num){e.state='dead';e.rig.root.visible=false;e.telegraphRing.visible=false;return;}
      const at=this.resolveCollisions(this.px+[0,4,-4,1][i],this.pz-(solo?6:9+i),.7);
      e.x=e.homeX=at.x;e.z=e.homeZ=at.z;
      e.rig.root.position.set(e.x,0,e.z);
      e.hp=e.maxHp= m==='training'?700:Math.round(e.maxHp*(m==='duel'?3:1+(this.wave-1)*.28));
      e.damage=Math.round(e.damage*(1+.14*(this.wave-1)));
      e.cooldown=m==='training'?3.5:1.3;e.facing=Math.PI;
    });
    this.soul=m==='training'?100:40;
    if(m==='duel')this.toggleLockOn();
  }
  private updateTrial(dt:number){
    if(this.trial==='story'||this.trial==='explore'||this.hp<=0)return;
    if(this.trial==='training'){
      const e=this.enemies[0];
      if(e.state==='dead'&&e.deadTimer<-.65){
        e.hp=e.maxHp;e.state='patrol';e.hasToken=false;e.cooldown=1.6;e.rig.root.visible=true;e.rig.root.rotation.x=0;
        const p=this.resolveCollisions(this.px,this.pz>0?this.pz-5:this.pz+5,.7);e.x=p.x;e.z=p.z;
      }
      this.hp=Math.min(this.getDerivedStats().maxHp,this.hp+32*dt);
      this.mana=Math.min(this.getDerivedStats().maxMana,this.mana+26*dt);
      if(!this.boost)this.soul=Math.min(100,this.soul+24*dt);
      return;
    }
    const cleared=this.trial==='rush'?this.boss?.state==='dead':this.enemies.every(e=>e.state==='dead');
    if(!cleared)return;
    if(!this.nextWave){
      this.nextWave=2;
      this.bestWave=Math.max(this.bestWave,this.wave);
      try{localStorage.setItem('ashen_best_'+this.trial,String(this.bestWave));}catch{}
      this.showBanner('Victory','Stage '+this.wave+' cleared','boss_slain');return;
    }
    this.nextWave-=dt;
    if(this.nextWave>0)return;
    this.nextWave=0;
    if(this.trial==='duel'||this.trial==='survival'&&this.wave===3||this.trial==='rush'&&this.wave===5){
      this.result=trials[this.trial][0]+' complete';this.achievement(this.result);this.setMode('victory');return;
    }
    const vitals=[this.hp,this.flasks,this.manaPots,this.soul];this.wave++;
    if(this.trial==='rush'){
      this.save={...this.save,currentBiome:this.rush[this.wave-1]};this.callbacks.onSaveChange(this.save);
    }
    this.loadBiome(this.save.currentBiome,true);
    if(this.trial!=='rush'){
      [this.hp,this.flasks,this.manaPots,this.soul]=vitals;this.hpGhost=this.hp;
    }
    this.showBanner('Wave '+this.wave,null,'area');
  }
  private learn(act:string){if(this.trial==='training'&&lessonActions[this.lesson]===act)this.lesson++;}
  public stick(x:number,z:number){
    this.stickX=x;this.stickZ=z;
    if(x||z){this.run=false;this.learn('move');}
  }
  public look(dx:number,dy:number){
    if(this.mode!=='playing')return;
    if(Math.abs(dx)+Math.abs(dy)>1)this.learn('look');
    this.quietCam=0;
    const sens=.0053*(this.targetAim?.52:1);
    if(this.lockedEnemyId===null)this.camYaw-=dx*sens*this.opts.cameraX;
    this.camPitch=THREE.MathUtils.clamp(this.camPitch+dy*sens*this.opts.cameraY*(this.opts.invert?-1:1),.035,.94);
  }
  public zoom(delta:number){this.camDist=THREE.MathUtils.clamp(this.camDist+delta,3.1,10);}
  private candidates(range:number){
    const all:(EnemyActor|BossActor)[]=[...this.enemies];if(this.boss)all.push(this.boss);
    const dist=(e:EnemyActor|BossActor)=>Math.hypot(e.x-this.px,e.z-this.pz);
    return all.filter(e=>e.state!=='dead'&&dist(e)<range&&!this.obscured(this.px,this.pz,e.x,e.z)).sort((a,b)=>dist(a)-dist(b));
  }
  private obscured(x:number,z:number,tx:number,tz:number){
    return this.world?.obstacles.some(o=>pointToSegmentDistSqXZ(o.x,o.z,x,z,tx,tz)<o.radius*o.radius*.86)??false;
  }
  public switchTarget(dir:number){
    const a=this.candidates(33);
    const n=a.findIndex(e=>('id' in e?e.id:'boss')===this.lockedEnemyId);
    if(n<0)return;
    const next=a[(n+dir+a.length)%a.length];
    this.lockedEnemyId='id' in next?next.id:'boss';
  }
  public equipNow(id:string){
    if(!this.save.unlockedWeapons.includes(id)||!WEAPONS[id]||this.hp<=0)return;
    const s={...this.save,equippedWeaponId:id};
    this.applySaveFromUI(s,true);this.callbacks.onSaveChange(s);
    this.pushCallout(WEAPONS[id].name,.5,.65,'#ffe3ae','info');
  }
  public pauseForRotation(){if(this.mode==='playing')this.setMode('paused');}
  public clearInputs(){
    this.stickX=this.stickZ=this.gameX=this.gameZ=0;this.guarding=this.run=this.sprint=this.isDraggingCamera=false;
    this.charge=-1;this.pendingPower=0;this.keys.clear();this.combatSM.queuedInput=null;
    this.bufLight=this.bufHeavy=this.bufDodge=this.bufParry=this.bufInteract=this.bufHeal=this.bufSpell=0;
  }
  private opportunity(){
    const e=this.candidates(4.6).find(e=>e.hp<=e.maxHp*.18||e.state==='stagger');
    return e?{e,label:e.hp<=e.maxHp*.18?'Finish':this.counterTime>0?'Counter':'Riposte'}:null;
  }
  public action(act:Act,down=true,cancel=false){
    if(this.mode!=='playing'||this.hp<=0)return;
    const sm=this.combatSM;
    if(act==='block')this.guarding=down;
    if(!down){
      if(act==='heavy'&&this.charge>=0){
        if(!cancel){this.pendingPower=Math.min(1,this.charge/1.05);this.bufHeavy=.28;}
        this.charge=-1;
      }
      return;
    }
    this.audio.unlock();this.learn(act);
    if(this.opts.haptics)navigator.vibrate?.(9);
    switch(act){
      case 'light':this.bufLight=.28;break;
      case 'heavy':this.charge=0;break;
      case 'dodge':this.bufDodge=.27;break;
      case 'parry':this.bufParry=.22;break;
      case 'lock':this.toggleLockOn();if(this.lockedEnemyId===null)this.quietCam=0;break;
      case 'spell':this.bufSpell=.3;break;
      case 'heal':this.bufHeal=.3;break;
      case 'use':this.bufInteract=.3;break;
      case 'aim':this.targetAim=!this.targetAim;break;
      case 'sprint':this.sprint=!this.sprint;this.crouch=false;break;
      case 'run':this.run=!this.run;this.crouch=false;break;
      case 'stealth':this.crouch=!this.crouch;this.run=this.sprint=false;break;
      case 'jump':
        if(!this.lift&&this.height===0&&sm.stamina>=12&&sm.state!=='hurt'){
          this.lift=7.3;this.crouch=false;sm.drainBlockStamina(12);this.audio.playDodge();
        }break;
      case 'weapon':{
        const w=this.save.unlockedWeapons;this.equipNow(w[(w.indexOf(this.save.equippedWeaponId)+1)%w.length]);break;
      }
      case 'mana':{
        const max=this.getDerivedStats().maxMana;
        if(this.manaPots>0&&this.mana<max){this.manaPots--;this.mana=Math.min(max,this.mana+max*.65);this.audio.playSpell('heal');this.spawnBurst(this.px,1,this.pz,20,.3,.7,1);}
        break;
      }
      case 'finish':{
        const opp=this.opportunity();if(!opp||sm.state==='hurt')return;
        const {e,label}=opp;
        this.pFacing=Math.atan2(e.x-this.px,e.z-this.pz);
        this.slow=.46;this.counterTime=0;
        this.combatSM.queueInput('heavy',.36);
        this.pushCallout(label.toUpperCase(),.5,.39,'#ffdd99','crit');
        this.finishing='id' in e?e.id:-999;
        this.finishingTime=.83;
        break;
      }
      case 'ultimate':
        if(this.soul>=100&&!this.boost){
          this.boost=this.save.talents?.includes('surge')?14:10;this.soul=0;this.audio.playBossSlam();this.slow=.34;
          this.radial(8,150,0xc398ff);this.achievement('Soul awakened');this.showBanner('Soul Awakening',null,'phase');
        }break;
      case 'wheel': case 'block': break;
      default:this.castArt(act);
    }
  }
  private finishing=0;private finishingTime=0;
  private radial(radius:number,dmg:number,color:number){
    this.impactLife=.52;this.impactRing.position.set(this.px,.09,this.pz);this.impactRing.material.color.setHex(color);
    this.impactRing.visible=true;
    const c=new THREE.Color(color);
    this.spawnBurst(this.px,1,this.pz,45,c.r,c.g,c.b,10);
    this.impactLight.color.copy(c);this.impactLight.position.set(this.px,3,this.pz);this.impactLight.intensity=46;
    this.trauma=.68;
    for(const e of this.candidates(radius)){
      if('id' in e)this.damageEnemy(e,dmg,55,false);else this.damageBoss(dmg,55,false);
    }
  }
  private castArt(id:Art){
    const [,cost,cd]=arts[id];
    if(this.cds[id]>0||this.mana<cost||this.combatSM.state==='hurt')return;
    if(id==='dash'){
      if(this.combatSM.stamina<17)return;
      this.combatSM.drainBlockStamina(17);
      let x=this.stickX+this.gameX+Number(this.keys.has('KeyD'))-Number(this.keys.has('KeyA'));
      let z=this.stickZ+this.gameZ+Number(this.keys.has('KeyS'))-Number(this.keys.has('KeyW'));
      const a=Math.hypot(x,z)>.1?Math.atan2(x,z)+this.camYaw:this.pFacing;
      this.dashX=Math.sin(a);this.dashZ=Math.cos(a);this.dashLeft=.23;this.audio.playDodge();
      for(const e of this.candidates(7)){
        if(pointToSegmentDistSqXZ(e.x,e.z,this.px,this.pz,this.px+6*this.dashX,this.pz+6*this.dashZ)<2.2){
          if('id' in e)this.damageEnemy(e,67,32,false);else this.damageBoss(67,32,false);
        }
      }
    }else{
      if(!this.combatSM.startCustomAction('spell',.38))return;
      if(id==='inferno')this.castSpell({...SPELLS.ember_wave,damage:132});
      if(id==='thunder'){this.audio.playThunder();this.flash=.32;this.storm.position.set(this.px,0,this.pz);this.radial(7,146,0x75bbff);}
      if(id==='frost'){this.audio.playSpell('nova');this.frozen=4;this.radial(9,77,0x99eaff);}
      if(id==='clone'){
        this.echoTime=13;this.echoHit=.25;
        if(this.art?.hero&&!this.echo){
          this.echo=new Character(this.art,this.phantom,'knight',this.textures);
          this.phantom.traverse(o=>{if(o instanceof THREE.Mesh){o.material.transparent=true;o.material.opacity=.56;o.material.color.setHex(0x9284ff);}});
        }
        if(!this.art?.hero&&!this.phantom.children.length){const ghost=this.playerRig.body.clone(true);ghost.traverse(o=>{if(o instanceof THREE.Mesh){o.material=o.material.clone();o.material.transparent=true;o.material.opacity=.56;o.material.color.setHex(0x9284ff);}});this.phantom.add(ghost);}
        this.audio.playSpell('bolt');this.spawnBurst(this.px,1,this.pz,22,.41,.3,1);
      }
    }
    this.learn('skill');this.cds[id]=cd;this.mana-=cost;
  }
  private advanceExtra(dt:number){
    const dec=(n:number)=>Math.max(0,n-dt);
    this.frozen=dec(this.frozen);this.boost=dec(this.boost);this.counterTime=dec(this.counterTime);
    this.flash=dec(this.flash);this.echoTime=dec(this.echoTime);this.land=dec(this.land);
    this.finishingTime=dec(this.finishingTime);if(!this.finishingTime)this.finishing=0;
    this.storm.visible=this.flash>0;this.storm.rotation.y+=dt*8;
    this.wings.visible=this.boost>0;
    this.soulLight.intensity=this.boost?9+Math.sin(this.elapsed*5)*3:this.charge>.12?this.charge*4:0;
    this.wings.children.forEach((w,i)=>w.rotation.y=(i?1:-1)*Math.sin(this.elapsed*5)*.39);
    for(const id of skills)this.cds[id]=dec(this.cds[id]||0);
    if(this.charge>=0)this.charge=Math.min(1.05,this.charge+dt);
    if(this.height>0||this.lift){
      this.lift-=19*dt;this.height+=this.lift*dt;
      if(this.height<=0){this.height=this.lift=0;this.land=.16;this.audio.playFootstep();this.spawnBurst(this.px,.12,this.pz,12,.54,.45,.32,2);}
    }
    if(this.dashLeft>0){
      const d=Math.min(this.dashLeft,dt)*26;
      this.dashLeft=dec(this.dashLeft);
      const p=this.resolveCollisions(this.px+d*this.dashX,this.pz+d*this.dashZ,.5);
      this.px=p.x;this.pz=p.z;
      this.spawnBurst(this.px,.8,this.pz,5,.6,.41,1,2);
    }
    this.phantom.visible=this.echoTime>0;
    if(this.echoTime>0){
      const target=this.candidates(22)[0];this.echoHit-=dt;
      this.phantom.position.set(this.px+1.5*Math.cos(this.camYaw),0,this.pz-1.5*Math.sin(this.camYaw));
      if(target){
        const dx=target.x-this.phantom.position.x,dz=target.z-this.phantom.position.z;
        this.phantom.rotation.y=Math.atan2(dx,dz);
        if(this.echoHit<=0){
          this.echoHit=1.6;const d=Math.hypot(dx,dz)||1;
          this.spawnProjectile(this.phantom.position.x,1.2,this.phantom.position.z,dx/d,dz/d,19,true,64,'#bf80ff',.43);
        }
      }
      this.echo?.actor(dt,this.echoHit>1.25?'attack':'idle',.2,0);
    }
    const locked=this.getLockedTargetPos();
    if(locked&&(Math.hypot(this.px-locked.x,this.pz-locked.z)>38||this.obscured(this.px,this.pz,locked.x,locked.z)))this.lockedEnemyId=null;
  }
  private readPad(dt:number){
    const g=navigator.getGamepads?.()?.[0];
    this.gameX=this.gameZ=0;
    if(!g){
      if(this.pad.size){this.clearInputs();this.pad.clear();}
      return;
    }
    const axis=(i:number)=>Math.abs(g.axes[i]??0)>.16?g.axes[i]:0;
    this.gameX=axis(0);this.gameZ=axis(1);
    if(axis(2)||axis(3))this.look(axis(2)*515*dt,axis(3)*400*dt);
    g.buttons.forEach((b,i)=>{
      if(b.pressed===this.pad.has(i))return;
      if(b.pressed)this.pad.add(i);else this.pad.delete(i);
      if(i===9&&b.pressed)this.setMode('paused');
      if(padKeys[i])this.action(padKeys[i]!,b.pressed);
    });
  }
  private snapshotV6():Live{
    const target=this.enemies.find(e=>e.id===this.lockedEnemyId&&e.state!=='dead')??this.candidates(9).find(e=>'id' in e);
    const goal=this.trial==='story'?'':this.trial==='training'&&this.opts.tutorial?skillLabels[this.lesson]??'Training complete':trials[this.trial as Trial][0]+(['rush','endless','survival'].includes(this.trial)?' · '+this.wave:'');
    return {soul:this.soul,charged:Math.max(0,this.charge)/1.05,cds:{...this.cds},sprint:this.sprint,run:this.run,stealth:this.crouch,aim:this.targetAim,boost:this.boost,manaPots:this.manaPots,mode:this.trial,wave:this.wave,fps:this.fps,goal,result:this.result,lesson:this.lesson,target:target&&'archetype' in target?target.variant??({knight:'Fallen Knight',archer:'Corrupted Archer',vanguard:'Armored Guardian',sorcerer:'Fire Mage'})[target.archetype]:'',hp:target?target.hp/target.maxHp:0,finish:this.opportunity()?.label??'',waveBest:this.bestWave};
  }

  constructor(
    container: HTMLElement,
    initialSave: SaveState,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.save = initialSave;
    this.settings = initialSettings;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) {this.compatibility=true;return true;}
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);

    this.renderer = this.compatibility ? new CpuRenderer() as unknown as THREE.WebGLRenderer : new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setSize(w, h);
    this.applyGraphicsTier();
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.clearInputs();
      if(this.mode==='playing')this.setMode('paused');
      this.callbacks.onWebglError?.();
    });

    this.renderer.domElement.addEventListener('webglcontextrestored',()=>window.location.reload());
    this.scene = new THREE.Scene();

    // Bounce from the sky and the ruined abbey is convolved once for all roughnesses.
    this.scene.environmentIntensity=.61;
    const radiance=new HDRLoader();
    if(!this.compatibility)radiance.load(assetUrl('/assets/world/abbey.hdr'),hdr=>{
      if(!this.disposed){
        const pmrem=new THREE.PMREMGenerator(this.renderer);
        this.environment=pmrem.fromEquirectangular(hdr);
        this.scene.environment=this.environment.texture;
        pmrem.dispose();
      }
      hdr.dispose();
    },undefined,()=>{
      if(this.disposed)return;
      const pmrem=new THREE.PMREMGenerator(this.renderer);
      const room=new RoomEnvironment();
      this.environment=pmrem.fromScene(room,.04);
      this.scene.environment=this.environment.texture;
      room.dispose();pmrem.dispose();
    });
    this.impactRing=new THREE.Mesh(new THREE.RingGeometry(.91,1,64),new THREE.MeshBasicMaterial({
      color:0xffb467,transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending
    }));
    this.impactRing.rotation.x=-Math.PI/2;
    this.impactRing.visible=false;
    this.scene.add(this.impactLight,this.impactRing);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, w / h, 0.25, 420);
    this.textures = createGameTextures(this.renderer);
    this.audio = new AshenAudioEngine();
    this.audio.setVolumes(
      this.settings.masterVolume,
      this.settings.musicVolume,
      this.settings.sfxVolume,
      this.settings.muted,
      this.settings.voiceVolume,
      this.settings.ambienceVolume
    );
    this.dialogue = new DialogueEngine(
      this.settings.voiceLanguage ?? 'en',
      this.save.heardDialogues ?? []
    );

    // Player articulated knight rig
    this.playerRig = buildPlayerKnight(
      this.textures,
      this.save.equippedWeaponId,
      this.save.equippedArmorId
    );
    this.scene.add(this.playerRig.root,this.storm,this.phantom);
    this.soulLight.position.set(0,1.3,.5);
    this.playerRig.root.add(this.wings,this.soulLight);

    // Weapon slash trail crescent mesh centered along local +Z (forward) with feathered alpha
    const slashCanvas = document.createElement('canvas');
    slashCanvas.width = 256;
    slashCanvas.height = 64;
    const sCtx = slashCanvas.getContext('2d');
    if (sCtx) {
      // Alpha map uses the GREEN channel in Three.js. Write an opaque
      // grayscale mask, not partially transparent white pixels.
      const img=sCtx.createImageData(256,64);
      for(let y=0;y<64;y++){
        const v=y/63;
        const edge=Math.pow(Math.max(0,Math.sin(v*Math.PI)),.7)*(.12+.88*Math.pow(v,2.6));
        for(let x=0;x<256;x++){
          const u=x/255;
          const tail=Math.pow(Math.max(0,Math.sin(u*Math.PI)),.72)*(.22+.78*u);
          const value=Math.round(255*tail*edge);
          const i=(y*256+x)*4;img.data[i]=img.data[i+1]=img.data[i+2]=value;img.data[i+3]=255;
        }
      }
      sCtx.putImageData(img,0,0);
    }
    const slashAlphaTex = new THREE.CanvasTexture(slashCanvas);
    slashAlphaTex.colorSpace=THREE.NoColorSpace;
    // In RingGeometry rotated -PI/2 on X, local (x, y, 0) -> (x, 0, -y), so -PI/2 centers on +Z forward
    const arcGeo = new THREE.RingGeometry(1.46, 2.75, 48, 1, -Math.PI * 0.92, Math.PI * 0.84);
    const uvAttr = arcGeo.attributes.uv as THREE.BufferAttribute;
    const posAttr = arcGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const angle = Math.atan2(vy, vx);
      const u = THREE.MathUtils.clamp((angle + Math.PI * 0.92) / (Math.PI * 0.84), 0, 1);
      const r = Math.hypot(vx, vy);
      const v = THREE.MathUtils.clamp((r - 1.46) / (2.75 - 1.46), 0, 1);
      uvAttr.setXY(i, u, v);
    }
    uvAttr.needsUpdate = true;
    const arcMat = new THREE.MeshBasicMaterial({
      color: '#ffdb99',
      alphaMap: slashAlphaTex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.slashArc = new THREE.Mesh(arcGeo, arcMat);
    this.slashArc.rotation.x = -Math.PI / 2;
    this.slashArc.position.y = 1.15;
    this.playerRig.root.add(this.slashArc);

    // Zero-GC InstancedMesh particle ring buffer
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.scene.add(this.particleMesh);

    this.loadBiome(this.save.currentBiome, true);
    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    readRealm(false,this.callbacks.onProgress).then(art=>{
      if(this.disposed){disposeRealm(art);return;}
      this.art=art;
      if(art.hero){this.wanderer=new Character(art,this.playerRig.root,'player',this.textures,this.playerRig);
      this.wanderer.equip(this.save.equippedWeaponId,this.save.equippedArmorId);}
      this.stageCharacters();
      this.callbacks.onArtReady?.(true);
      document.body.dataset.detail='ready';
    }).catch(error=>{
      console.warn('Using lightweight scene',error);
      this.callbacks.onArtReady?.(false);
      document.body.dataset.detail='fallback';
    });

    // Lazy WASM physics is intentionally cosmetic and cannot block startup.
    loadRapier().then(api=>{
      if(this.disposed||!this.world)return;
      this.environmentPhysics=new EnvironmentPhysics(api,this.textures,this.compatibility?12:28);
      this.scene.add(this.environmentPhysics.root);
      const spawn=this.world.biome.playerSpawnPos;
      this.environmentPhysics.reset(spawn.x,spawn.z);
      document.body.dataset.physics='rapier';
    }).catch(()=>{document.body.dataset.physics='fallback';});
    this.lastTime = performance.now();
    this.tick();
  }


  private stageCharacters(){
    const w=this.world,art=this.art;
    if(!art||!w)return;
    if(art.forged_helm&&!art.hero){
      attachOathHelm(this.playerRig,art.forged_helm.scene,'player');
      for(const e of this.enemies)if(e.archetype==='knight')attachOathHelm(e.rig,art.forged_helm.scene,'knight');
    }
    const spawn=(root:THREE.Group,role:string,rig?:ArticulatedRig)=>{
      if(art.hero)this.cast.set(root,new Character(art,root,role,this.textures,rig));
    };
    spawn(w.lyraMesh,'lyra');
    spawn(w.blacksmithMesh,'smith');
    for(const e of this.enemies)spawn(e.rig.root,e.archetype,e.rig);
    const boss=this.boss;
    if(boss)spawn(boss.rig.root,boss.def.id,boss.rig);
    for(const o of w.group.children)if(o.name==='old_tree'||o.name==='old_rubble')o.visible=false;
    dressRuins(w,art,this.textures,this.compatibility);
    this.applySceneryLOD();
    if(this.compatibility){
      w.group.userData.terrain=true;
      for(const child of w.group.children){
        if(child!==w.lyraMesh&&child!==w.blacksmithMesh && child!==w.fogGateMesh && !w.shrines.some(s=>s.mesh===child))
          child.traverse(node=>{if(node instanceof THREE.Mesh)node.userData.scenery=w.group.id;});
      }
    }
  }

  private perform(dt:number){
    const w=this.world;
    if(!w||!this.art)return;
    this.cast.get(w.lyraMesh)?.actor(dt,'idle',0,0);
    this.cast.get(w.blacksmithMesh)?.actor(dt,'idle',0,0);
    for(const e of this.enemies){
      if(e.rig.root.visible)this.cast.get(e.rig.root)?.actor(dt,e.state,e.stateTimer,e.hitFlashTimer);
    }
    const b=this.boss;
    if(b&&b.rig.root.visible)this.cast.get(b.rig.root)?.actor(dt,b.state,b.stateTimer,b.hitFlashTimer,b.attackPattern,
      this.mode==='boss_intro'?this.bossIntroElapsed/this.bossIntroDuration:undefined);
  }

  private applyGraphicsTier(): void {
    const tier = this.settings.graphicsTier;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(Math.min(1, 1300/Math.max(1,this.container.clientWidth)));
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const maxPr = tier === 'cinematic' || tier === 'ultra' ? 2 : tier === 'high' ? 1.5 : tier === 'medium' ? 1.25 : 1;
    this.renderer.setPixelRatio(Math.max(.52,Math.min(window.devicePixelRatio || 1, maxPr)*this.opts.scale*this.adaptiveScale*(this.opts.battery?.74:1)));
    this.renderer.shadowMap.enabled = tier !== 'low'&&this.opts.shadows&&!this.opts.battery&&!this.lowShadowMode;
    document.body.dataset.shadowMode=this.renderer.shadowMap.enabled?'dynamic':'contact';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMappingExposure = tier === 'cinematic' ? 1.12 : 1.06;
  }

  private applySceneryLOD(){
    if(!this.world)return;
    const tier=this.settings.graphicsTier;
    // High/medium default to reduced CC0 scenery when adaptive is enabled.
    // Ultra/cinematic retains full assets until frame measurements demand it.
    const strong=tier==='ultra'||tier==='cinematic';
    const low=this.compatibility||tier==='low'||tier==='medium'||(this.opts.adaptive&&(!strong||this.adaptiveScale<.88));
    const changed=setPublicSceneryLOD(this.world.group,low);
    this.sceneryLow=low;
    document.body.dataset.sceneryLod=low?'optimized':'full';
    return changed;
  }

  private tuneWorld(){
    const w=this.world;if(!w)return;
    this.applySceneryLOD();
    const tier=this.settings.graphicsTier;
    const targetSize=tier==='low'?512:tier==='medium'?1024:tier==='cinematic'&&!this.isSoftwareGl?3072:2048;
    const size=this.opts.adaptive&&this.adaptiveScale<.78?Math.min(targetSize,1024):targetSize;
    const sh=w.sunLight.shadow;
    if(sh.mapSize.x!==size){sh.map?.dispose();sh.map=null;sh.mapSize.set(size,size);}
    this.scene.environmentIntensity=this.opts.shine?(tier==='cinematic'?.87:.73):.18;
    const geo=w.weatherPoints.geometry;
    geo.setDrawRange(0,Math.min(geo.attributes.position.count,Math.floor(geo.attributes.position.count*(tier==='low'?.45:tier==='medium'?.7:1)*this.opts.particles*(this.opts.adaptive?Math.max(.55,this.adaptiveScale):1))));
  }
  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private menuAudio = (e:PointerEvent) => {
    if(!(e.target instanceof Element)||!e.target.closest('button'))return;
    this.audio.unlock();
    this.audio.playUiTick();
  };

  private bindEvents(): void {
    window.addEventListener('pointerdown',this.menuAudio);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onWindowBlur);
    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'playing') return;
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.004, 4.6, 12.0);
  };

  private onWindowBlur = () => {
    this.clearInputs();
    if(this.mode==='playing'&&this.hp>0)this.setMode('paused');
  };

  private onMouseDown = (e: MouseEvent) => {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (e.button === 0) {
      this.bufLight = updateInputBuffer(this.bufLight, true, 0);
    } else if (e.button === 2) {
      this.bufHeavy = updateInputBuffer(this.bufHeavy, true, 0);
    } else if (e.button === 1) {
      this.toggleLockOn();
    }
    this.isDraggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onMouseUp = () => {
    this.isDraggingCamera = false;
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode !== 'playing') return;
    if (this.lockedEnemyId !== null) return;
    if (document.pointerLockElement === this.renderer.domElement || this.isDraggingCamera) {
      const dx = document.pointerLockElement ? e.movementX : e.clientX - this.lastPointerX;
      const dy = document.pointerLockElement ? e.movementY : e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const sens = 0.0042 * this.settings.mouseSensitivity;
      this.camYaw -= dx * sens;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens * 0.75, 0.14, 0.88);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if(this.overlay&&code!=='Escape')return;
    if(this.mode==='title'){
      this.audio.unlock();
      if((code==='Space'||code==='Enter')&&!e.repeat && !(e.target instanceof HTMLButtonElement)){
        e.preventDefault();document.querySelector<HTMLButtonElement>('[data-start]')?.click();
      }
      return;
    }
    if (this.mode==='playing' && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();



    if (this.mode === 'intro') {
      if (!e.repeat && (code === 'Escape' || code === 'Space' || code === 'Enter')) {
        this.skipIntro();
      }
      return;
    }

    if (this.mode === 'boss_intro') {
      if (!e.repeat && (code === 'Escape' || code === 'Space' || code === 'Enter')) {
        this.finishBossIntro();
      }
      return;
    }

    if (code === 'KeyM' && !e.repeat) {
      this.callbacks.onSettingsChange?.({ ...this.settings, muted: !this.settings.muted });
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) {
        if (this.mode === 'playing') this.setMode('paused');
        else if (this.mode === 'paused' || this.mode === 'sanctuary') this.setMode(this.mode==='sanctuary'&&this.previousMode==='title'?'title':'playing');
      }
      return;
    }

    if ((code === 'KeyI' || code === 'KeyB') && !e.repeat) {
      if (this.mode === 'playing') {
        this.setMode('sanctuary');
        this.callbacks.onOpenSanctuary('character');
      } else if (this.mode === 'sanctuary') {
        this.setMode('playing');
      }
      return;
    }

    if (this.mode !== 'playing') return;

    if(desktop[code]&&!e.repeat){this.action(desktop[code]);return;}
    if(code==='KeyK'){if(!e.repeat)this.action('heavy');return;}
    this.keys.add(code);
    if (!e.repeat) {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.bufDodge = updateInputBuffer(this.bufDodge, true, 0);
      } else if (code === 'KeyJ') {
        this.bufLight = updateInputBuffer(this.bufLight, true, 0);
      } else if (code === 'KeyK') {
        this.bufHeavy = updateInputBuffer(this.bufHeavy, true, 0);
      } else if (code === 'KeyQ') {
        this.bufParry = updateInputBuffer(this.bufParry, true, 0);
      } else if (code === 'KeyR') {
        this.bufSpell = updateInputBuffer(this.bufSpell, true, 0);
      } else if (code === 'KeyF') {
        this.bufHeal = updateInputBuffer(this.bufHeal, true, 0);
      } else if (code === 'KeyE') {
        this.bufInteract = updateInputBuffer(this.bufInteract, true, 0);
      } else if (code === 'Tab') {
        this.toggleLockOn();
      } else if (code === 'Digit1') {
        this.cycleSpell('soul_lance');
      } else if (code === 'Digit2') {
        this.cycleSpell('ember_wave');
      } else if (code === 'Digit3') {
        this.cycleSpell('rime_nova');
      } else if (code === 'Digit4') {
        this.cycleSpell('vital_ward');
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);if(e.code==='KeyK')this.action('heavy',false);
  };

  private cycleSpell(spellId: string): void {
    if (!SPELLS[spellId]) return;
    this.save = { ...this.save, equippedSpellId: spellId };
    this.callbacks.onSaveChange(this.save);
    this.pushCallout(SPELLS[spellId].name, 0.5, 0.72, SPELLS[spellId].color, 'info');
  }

  private playDialogueLine(id: string, force = false): ActiveDialogue | null {
    const started = this.dialogue.trigger(id, force);
    if (started) {
      this.audio.playVoiceLine(started.audioUrl);
      this.persistHeardDialogues();
      this.emitHud();
    }
    return started;
  }

  private persistHeardDialogues(): void {
    const heard = this.dialogue.getHeardIds();
    this.save = { ...this.save, heardDialogues: heard };
  }

  public getDialogueHistory(): DialogueHistoryItem[] {
    return this.dialogue.history;
  }

  public handleDialogueChoice(choice: DialogueChoice): void {
    this.audio.playUiTick();
    if (choice.nextLineId) {
      this.playDialogueLine(choice.nextLineId, true);
      return;
    }
    this.audio.stopVoice();
    this.dialogue.dismissCurrent();
    if (choice.action === 'open_blacksmith') {
      this.setMode('sanctuary');
      this.callbacks.onOpenSanctuary('equipment');
    } else if (choice.action === 'open_realms') {
      this.setMode('sanctuary');
      this.callbacks.onOpenSanctuary('travel');
    }
    this.emitHud();
  }

  public notifyWeaponUpgraded(): void {
    this.playDialogueLine('blacksmith_upgrade', true);
  }

  public startNewJourney(next:SaveState):void{
    this.save=next;
    this.playerRig.setWeapon(next.equippedWeaponId);
    this.playerRig.setArmor(next.equippedArmorId);
    this.wanderer?.equip(next.equippedWeaponId,next.equippedArmorId);
    this.dialogue=new DialogueEngine(this.settings.voiceLanguage,next.heardDialogues??[]);
    this.loadBiome(next.currentBiome,true);
  }

  public startOpeningCinematic(preview=false): void {
    this.introPreview=preview;
    this.audio.unlock();
    if (this.save.currentBiome !== 'forgotten_kingdom') {
      this.loadBiome('forgotten_kingdom', true);
    }
    this.introSceneIndex = 0;
    this.introSceneElapsed = 0;
    this.dialogue.clear();
    this.audio.setMood('intro');
    this.audio.playBellToll(false);
    this.audio.playThunder();
    this.setMode('intro');
    this.playDialogueLine(this.introLines[0], true);
  }

  public skipIntro(): void {
    this.audio.stopVoice();
    this.dialogue.clear();
    if(this.introPreview){
      this.introPreview=false;
      if(this.world?.biome.id!==this.save.currentBiome)this.loadBiome(this.save.currentBiome,true);
      this.setMode('title');return;
    }
    this.save = { ...this.save, introSeen: true, heardDialogues: this.dialogue.getHeardIds() };
    this.callbacks.onSaveChange(this.save);
    this.audio.setMood('explore');
    this.setMode('playing');
    this.showBanner(BIOMES[this.save.currentBiome].name, BIOMES[this.save.currentBiome].subtitle, 'area');
  }

  private startBossIntro(): void {
    const b = this.boss;
    if (!b) return;
    b.active = true;
    b.state = 'idle';
    this.bossIntroElapsed = 0;
    this.audio.playThunder();
    this.audio.playBellToll(false);
    this.audio.setMood('boss_p1');
    const lineId = BOSS_INTRO_LINE_BY_ID[b.def.id];
    const line = lineId ? this.playDialogueLine(lineId, false) : null;
    this.bossIntroDuration = line ? Math.max(3.8, line.durationSec + 0.5) : 3.2;
    this.setMode('boss_intro');
  }

  public finishBossIntro(): void {
    this.audio.stopVoice();
    this.dialogue.clear();
    if (!this.boss) {
      this.setMode('playing');
      return;
    }
    this.boss.state = 'chase';
    this.audio.setBossMode(true, this.boss.phase);
    this.setMode('playing');
    this.showBanner(this.boss.def.name, this.boss.def.title, 'phase');
  }

  public startPlaying(fromUserGesture = true, withIntroIfUnseen = false): void {
    if (fromUserGesture) {
      this.audio.unlock();
    }
    if (this.mode === 'defeat' || this.mode === 'victory'||this.hp<=0) {
      this.respawnPlayer(true);
    }
    this.keys.clear();
    if (withIntroIfUnseen && !this.save.introSeen) {
      this.startOpeningCinematic();
      return;
    }
    this.audio.setMood(this.boss?.active && this.boss.state !== 'dead' ? (this.boss.phase === 2 ? 'boss_p2' : 'boss_p1') : 'explore');
    this.setMode('playing');
    this.showBanner(BIOMES[this.save.currentBiome].name, BIOMES[this.save.currentBiome].subtitle, 'area');
  }

  public setMode(mode: GameMode): void {
    if(mode!=='playing'){this.clearInputs();this.overlay=false;}
    if(mode==='title'){this.epoch++;this.restoreStory();}
    if(mode==='paused'&&this.trial==='story')this.callbacks.onSaveChange({...this.save});
    this.previousMode=this.mode;
    this.mode = mode;
    if(mode==='title'||mode==='sanctuary'||mode==='paused'){
      this.audio.stopVoice();this.dialogue.clear();
    }
    document.body.dataset.state =
      mode === 'victory' || mode === 'defeat'
        ? 'gameover'
        : mode === 'sanctuary'
          ? 'paused'
          : mode === 'intro' || mode === 'boss_intro'
            ? 'playing'
            : mode;
    if (mode !== 'playing' && mode !== 'intro' && mode !== 'boss_intro') {
      this.keys.clear();
      this.isDraggingCamera = false;
      document.exitPointerLock?.();
      if (mode === 'title') {
        this.audio.setMood('menu');
      } else if (mode === 'victory') {
        this.audio.setMood('ending');
      } else if (mode === 'paused' || mode === 'sanctuary') {
        this.audio.setBossMode(false);
      }
    } else if (mode === 'playing' && this.boss?.active && this.boss.state !== 'dead') {
      this.audio.setBossMode(true, this.boss.phase);
    }
    this.callbacks.onModeChange(mode);
    this.emitHud();
  }

  public updateSettings(next: GameSettings): void {
    this.settings = next;this.adaptiveScale=1;this.lowShadowMode=false;this.slowShadowWindows=this.fastShadowWindows=0;this.tuneWorld();
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    this.applyGraphicsTier();
    this.dialogue.setLanguage(next.voiceLanguage ?? 'en');
    this.audio.setVolumes(
      next.masterVolume,
      next.musicVolume,
      next.sfxVolume,
      next.muted,
      next.voiceVolume ?? 0.95,
      next.ambienceVolume ?? 0.52
    );
  }

  public applySaveFromUI(nextSave: SaveState, reloadEquipment = true): void {
    const biomeChanged = nextSave.currentBiome !== this.save.currentBiome;
    this.save = nextSave;
    if (reloadEquipment) {
      this.playerRig.setWeapon(nextSave.equippedWeaponId);
      this.playerRig.setArmor(nextSave.equippedArmorId);
      this.wanderer?.equip(nextSave.equippedWeaponId,nextSave.equippedArmorId);
      const stats = this.getDerivedStats();
      this.hp = Math.min(this.hp, stats.maxHp);
      this.combatSM.configureStamina(stats.maxStamina, stats.staminaRegen);
      this.mana = Math.min(this.mana, stats.maxMana);
    }
    if (biomeChanged) {
      this.loadBiome(nextSave.currentBiome, true);
      this.showBanner(BIOMES[nextSave.currentBiome].name, BIOMES[nextSave.currentBiome].subtitle, 'area');
    }
    this.emitHud();
  }

  public refillAtBonfire(): void {
    const stats = this.getDerivedStats();
    this.hp = stats.maxHp;
    this.hpGhost = stats.maxHp;
    this.combatSM.reset(stats.maxStamina, stats.staminaRegen);
    this.staminaGhost = stats.maxStamina;
    this.mana = stats.maxMana;
    this.manaPots=3;this.flasks = stats.maxFlasks;
    this.audio.playSpell('heal');
    this.spawnBurst(this.px, 1.0, this.pz, 18, 1.0, 0.72, 0.28, 3.6);
    this.emitHud();
  }

  public respawnPlayer(resetRegion = true): void {
    if (resetRegion) {
      this.loadBiome(this.save.currentBiome, true);
    }
    const stats = this.getDerivedStats();
    this.hp = stats.maxHp;
    this.hpGhost = stats.maxHp;
    this.combatSM.reset(stats.maxStamina, stats.staminaRegen);
    this.staminaGhost = stats.maxStamina;
    this.mana = stats.maxMana;
    this.manaPots=3;this.flasks = stats.maxFlasks;
    this.prevWeaponTipValid = false;
    this.lockedEnemyId = null;
    this.audio.setBossMode(false);
    if (this.world) {
      this.px = this.world.biome.playerSpawnPos.x;
      this.pz = this.world.biome.playerSpawnPos.z;
      this.pFacing = Math.PI;
      this.camYaw = 0;
      this.playerRig.root.position.set(this.px, 0, this.pz);
      this.playerRig.root.rotation.set(0, this.pFacing, 0);this.playerRig.root.scale.y=1;
    }
    this.emitHud();
  }

  public travelToBiome(biomeId: BiomeId): void {
    const discovered = this.save.discoveredBiomes.includes(biomeId)
      ? this.save.discoveredBiomes
      : [...this.save.discoveredBiomes, biomeId];
    this.save = { ...this.save, currentBiome: biomeId, discoveredBiomes: discovered };
    this.callbacks.onSaveChange(this.save);
    this.loadBiome(biomeId, true);
    this.setMode('playing');
    this.showBanner(BIOMES[biomeId].name, BIOMES[biomeId].subtitle, 'area');
  }

  private getDerivedStats() {
    const weapon = WEAPONS[this.save.equippedWeaponId] ?? WEAPONS.ashen_longsword;
    const weaponLevel = this.save.weaponLevels[weapon.id] ?? 0;
    const armor=equippedArmor(this.save);
    const defeatedCount = this.save.defeatedBosses.length;
    return computeDerivedStats(this.save.attributes, weapon, weaponLevel, armor, defeatedCount);
  }

  private clearActors(): void {
    for(const actor of this.cast.values())actor.dispose();
    this.cast.clear();
    for (const e of this.enemies) {
      releaseObject(e.rig.root);this.scene.remove(e.rig.root);
      this.scene.remove(e.telegraphRing);
      e.telegraphRing.geometry.dispose();
      (e.telegraphRing.material as THREE.Material).dispose();
    }
    this.enemies = [];
    if (this.boss) {
      releaseObject(this.boss.rig.root);this.scene.remove(this.boss.rig.root);
      this.scene.remove(this.boss.telegraphRing);
      this.boss.telegraphRing.geometry.dispose();
      (this.boss.telegraphRing.material as THREE.Material).dispose();
      this.boss = null;
    }
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.projectiles = [];
    this.lockedEnemyId = null;
  }

  private loadBiome(biomeId: BiomeId, resetStats: boolean): void {
    this.epoch++;
    this.clearInputs();
    this.cds={};this.height=this.lift=this.land=this.dashLeft=this.frozen=this.echoTime=this.boost=this.flash=this.counterTime=this.slow=this.nextWave=this.finishing=this.soul=0;
    this.crouch=this.targetAim=this.phantom.visible=this.storm.visible=this.wings.visible=false;
    this.soulLight.intensity=0;this.manaPots=3;
    this.bannerText=null;this.bannerTimer=0;this.callouts=[];this.impactLight.color.setHex(0xff9038);
    this.impactRing.material.color.setHex(0xffb467);
    this.clearActors();
    this.impactRing.visible=false;
    this.impactLight.intensity=this.impactLife=0;
    this.pSpeed=this.pSpellCooldown=this.hitstopTimer=this.trauma=0;
    this.bufLight=this.bufHeavy=this.bufDodge=this.bufParry=this.bufInteract=this.bufHeal=this.bufSpell=0;
    this.slashArc.visible=true;
    (this.slashArc.material as THREE.MeshBasicMaterial).opacity=0;
    this.particles.forEach(p=>{p.life=0;});
    this.audio.stopVoice();this.dialogue.clear();
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dispose();
      this.world = null;
    }

    const w = buildBiomeWorld(biomeId, this.textures, this.save.collectedShrines);
    this.world = w;
    this.scene.add(w.group);
    this.scene.fog = new THREE.FogExp2(w.biome.fogColor, w.biome.fogDensity);
    this.scene.background = new THREE.Color(w.biome.fogColor);
    this.audio.setBiome(biomeId);
    this.audio.setBossMode(false);

    this.px = w.biome.playerSpawnPos.x;
    this.pz = w.biome.playerSpawnPos.z;
    this.environmentPhysics?.reset(this.px,this.pz);
    this.pFacing = Math.PI;
    this.camYaw = 0;
    this.playerRig.root.position.set(this.px, 0, this.pz);
    this.playerRig.root.rotation.set(0, this.pFacing, 0);this.playerRig.root.scale.y=1;

    // Spawn Enemies
    const ngMult = 1 + this.save.newGamePlus * 0.3;
    const biomeScale =
      biomeId === 'forgotten_kingdom'
        ? 1.0
        : biomeId === 'infernal_forge'
          ? 1.15
          : biomeId === 'whispering_forest'
            ? 1.25
            : biomeId === 'frozen_kingdom'
              ? 1.38
              : 1.5;

    for (const sp of w.enemySpawns) {
      const rig = buildEnemyModel(this.textures, sp.archetype, sp.tint);
      rig.root.position.set(sp.x, 0, sp.z);
      this.scene.add(rig.root);

      const baseHp = sp.archetype === 'vanguard' ? 230 : sp.archetype === 'knight' ? 165 : 115;
      const baseDmg = sp.archetype === 'vanguard' ? 28 : sp.archetype === 'knight' ? 20 : 18;
      const ringGeo = new THREE.RingGeometry(0.9, 2.3, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#ff4e2a',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const telegraphRing = new THREE.Mesh(ringGeo, ringMat);
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.set(sp.x, 0.05, sp.z);
      this.scene.add(telegraphRing);

      this.enemies.push({
        id: this.nextEnemyId++,
        archetype: sp.archetype,
        variant:sp.archetype==='knight'?(biomeId==='whispering_forest'?'Shadow Assassin':biomeId==='frozen_kingdom'?'Undead Warrior':undefined):sp.archetype==='vanguard'?(biomeId==='abyssal_coast'?'Abyss Beast':biomeId==='infernal_forge'?'Elite Soul Hunter':undefined):undefined,
        rig,
        x: sp.x,
        z: sp.z,
        vx: 0,
        vz: 0,
        facing: 0,
        hp: Math.round(baseHp * biomeScale * ngMult),
        maxHp: Math.round(baseHp * biomeScale * ngMult),
        poise: sp.archetype === 'vanguard' ? 65 : sp.archetype === 'knight' ? 42 : 24,
        maxPoise: sp.archetype === 'vanguard' ? 65 : sp.archetype === 'knight' ? 42 : 24,
        damage: Math.round(baseDmg * biomeScale * ngMult),
        shardReward: Math.round((sp.archetype === 'vanguard' ? 190 : 120) * biomeScale),
        state: 'patrol',
        stateTimer: 0,
        cooldown: 0.6 + Math.random() * 0.8,
        attackHitDone: false,
        hasToken: false,
        hitFlashTimer: 0,
        deadTimer: 0,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        gaitPhase: Math.random() * 6,
        homeX: sp.x,
        homeZ: sp.z,
        telegraphRing,
      });
    }

    // Spawn Biome Boss
    const bossDef = BOSSES[w.biome.bossId];
    if (bossDef) {
      const rig = buildBossModel(this.textures, bossDef);
      rig.root.position.set(w.biome.bossSpawnPos.x, 0, w.biome.bossSpawnPos.z);
      this.scene.add(rig.root);

      const ringGeo = new THREE.RingGeometry(1.6, 5.2, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: bossDef.emissiveColor,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const telegraphRing = new THREE.Mesh(ringGeo, ringMat);
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.set(w.biome.bossSpawnPos.x, 0.06, w.biome.bossSpawnPos.z);
      this.scene.add(telegraphRing);

      const scaledHp = Math.round(bossDef.maxHp * ngMult);
      this.boss = {
        def: bossDef,
        rig,
        x: w.biome.bossSpawnPos.x,
        z: w.biome.bossSpawnPos.z,
        facing: 0,
        hp: scaledHp,
        maxHp: scaledHp,
        poise: bossDef.poise,
        maxPoise: bossDef.poise,
        phase: 1,
        active: false,
        state: 'idle',
        attackPattern: 'sweep',
        stateTimer: 0,
        cooldown: 1.0,
        attackHitDone: false,
        hitFlashTimer: 0,
        deadTimer: 0,
        gaitPhase: 0,
        telegraphRing,
      };
      this.bossHpGhost = scaledHp;
    }

    if (resetStats) {
      const stats = this.getDerivedStats();
      this.hp = stats.maxHp;
      this.hpGhost = stats.maxHp;
      this.combatSM.reset(stats.maxStamina, stats.staminaRegen);
      this.staminaGhost = stats.maxStamina;
      this.mana = stats.maxMana;
      this.manaPots=3;this.flasks = stats.maxFlasks;
    }

    this.stageTrial();this.stageCharacters();this.tuneWorld();
    this.camPosCurrent.set(this.px+.62, 2.6, this.pz + 5.2);
    this.camTargetCurrent.set(this.px+.5, 1.8, this.pz);
  }

  private toggleLockOn(): void {
    if (this.lockedEnemyId !== null) {
      this.lockedEnemyId = null;
      return;
    }
    const candidate=this.candidates(33)[0];
    if(candidate){this.lockedEnemyId='id' in candidate?candidate.id:'boss';return;}
    this.pushCallout('No visible target',.5,.6,'#f9dda5','info');
    return;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    r: number,
    g: number,
    b: number,
    speed = 4.5
  ): void {
    count=Math.round(count*this.opts.particles*(this.opts.battery?.55:1));
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * speed * 0.9;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(a) * spd;
      p.vy = elev + 1.4;
      p.vz = Math.sin(a) * spd;
      p.maxLife = 0.28 + Math.random() * 0.36;
      p.life = p.maxLife;
      p.scale = 0.6 + Math.random() * 0.9;
      p.r = r;
      p.g = g;
      p.b = b;
    }
  }

  private projectToScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    _v3A.set(x, y, z).project(this.camera);
    if (_v3A.z < -1 || _v3A.z > 1) return null;
    return {
      x: (_v3A.x * 0.5 + 0.5) * 100,
      y: (-_v3A.y * 0.5 + 0.5) * 100,
    };
  }

  private pushCallout(
    text: string,
    nx: number,
    ny: number,
    color: string,
    kind: FloatingCallout['kind']
  ): void {
    const id = this.calloutIdCounter++;
    this.callouts.push({ id, text, x: nx * 100, y: ny * 100, color, kind });
    if (this.callouts.length > 6) this.callouts.shift();
    window.setTimeout(() => {
      this.callouts = this.callouts.filter((c) => c.id !== id);
    }, 900);
  }

  private showBanner(text: string, subtext: string | null, kind: HudSnapshot['bannerKind']): void {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerKind = kind;
    this.bannerTimer = 2.6;
    this.bannerNonce++;
    this.emitHud();
  }

  private resolveCollisions(x: number, z: number, radius: number): { x: number; z: number } {
    let nx = x;
    let nz = z;
    if (this.world) {
      for (const obs of this.world.obstacles) {
        const dx = nx - obs.x;
        const dz = nz - obs.z;
        const minDist = radius + obs.radius;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 0.001) {
          const push = minDist - dist;
          nx += (dx / dist) * push;
          nz += (dz / dist) * push;
        }
      }
      // Keep smoothly bounded within natural arena cliffs / ocean edge
      if (this.world.biome.id === 'abyssal_coast') {
        const inBoss = nz < -8;
        if (inBoss) {
          const dx = nx;
          const dz = nz - (this.world.biome.bossSpawnPos.z + 2);
          const dist = Math.hypot(dx, dz);
          if (dist > 20.5) {
            nx = (dx / dist) * 20.5;
            nz = this.world.biome.bossSpawnPos.z + 2 + (dz / dist) * 20.5;
          }
        } else {
          nx = THREE.MathUtils.clamp(nx, -7.2, 7.2);
          nz = THREE.MathUtils.clamp(nz, -38, 34);
        }
      } else {
        const bound=nz > -6 ? 14.28-radius : Math.min(24,14+(-6-nz)*1.5-radius);
        nx = THREE.MathUtils.clamp(nx, -bound,bound);
        nz = THREE.MathUtils.clamp(nz, -48, 36);
      }
    }
    return { x: nx, z: nz };
  }

  private spawnProjectile(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    speed: number,
    fromPlayer: boolean,
    damage: number,
    color: string,
    radius = 0.45
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 0.65, 1),
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      x,
      y,
      z,
      vx: dirX * speed,
      vz: dirZ * speed,
      fromPlayer,
      damage,
      radius,
      life: 3.2,
      color,
    });
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    if(this.overlay||this.mode==='title'||this.mode==='paused'||this.mode==='sanctuary'){
      this.lastTime=now;
      this.rafId=requestAnimationFrame(this.tick);
      return;
    }
    if(!this.art&&document.body.dataset.detail!=='fallback'){this.lastTime=now;this.rafId=requestAnimationFrame(this.tick);return;}
    if(document.hidden){this.lastTime=now;this.rafId=requestAnimationFrame(this.tick);return;}
    const limit=this.opts.battery?30:this.opts.fps;
    if(now-this.lastTime<1000/limit-1.3){this.rafId=requestAnimationFrame(this.tick);return;}
    const rawDt = (now - this.lastTime) / 1000;
    this.countFrames++;this.fpsTime+=rawDt;
    if(this.fpsTime>=1.4){
      this.fps=Math.round(this.countFrames/this.fpsTime);
      // Local live diagnostics only; no telemetry or GPU timing claims.
      document.body.dataset.frameFps=String(this.fps);
      document.body.dataset.renderScale=this.adaptiveScale.toFixed(2);
      const info=this.renderer.info?.render;
      if(info){document.body.dataset.drawCalls=String(info.calls);document.body.dataset.triangles=String(info.triangles);}
      this.fpsTime=this.countFrames=0;
      if(this.opts.adaptive&&!this.isSoftwareGl){
        const goal=Math.min(56,limit), k=THREE.MathUtils.clamp(this.adaptiveScale+(this.fps<goal*.74?-.1:this.fps>goal*.96?.05:0),.58,1);
        if(k!==this.adaptiveScale){this.adaptiveScale=k;this.applyGraphicsTier();this.tuneWorld();}
        // Only under sustained low cadence at minimum resolution, drop the
        // expensive dynamic shadow pass. Original contact shadows stay visible.
        this.slowShadowWindows=this.fps<29&&k<=.62?this.slowShadowWindows+1:0;
        this.fastShadowWindows=this.fps>47?this.fastShadowWindows+1:0;
        if(!this.lowShadowMode&&this.slowShadowWindows>=2){
          this.lowShadowMode=true;this.fastShadowWindows=0;this.applyGraphicsTier();
        }else if(this.lowShadowMode&&this.fastShadowWindows>=6&&k>.84){
          this.lowShadowMode=false;this.slowShadowWindows=0;this.applyGraphicsTier();
        }
      }
    }
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), this.compatibility?.085:.05);
    this.elapsed += dt;

    // Update shaders & flickering bonfire light even on title screen
    if (this.world) {
      for (const s of this.world.animatedShaders) {
        s.uniforms.uTime.value = this.elapsed;
      }
      this.world.bonfireLight.intensity = 15.5 + Math.sin(this.elapsed * 9.5) * 1.1 + Math.cos(this.elapsed * 17.2) * 0.6;
      this.updateWeather(dt);
      const w=this.world,phase=this.opts.cycle?this.elapsed*.017:0;
      const light=.83+.17*Math.cos(phase);
      w.sunLight.intensity=w.biome.sunIntensity*light+(this.flash>0?3:0);
      w.sunLight.position.x=-20+Math.sin(phase)*24;
      w.hemiLight.intensity=w.biome.hemiIntensity*(.45+.71*light);
      if(this.opts.cycle&&!(this.boss?.phase===2&&this.boss.def.id==='last_sovereign')){
        w.skyMat.uniforms.uHorizonColor.value.set(w.biome.skyHorizon).lerp(_color.set('#222d54'),(1-light)*1.72);
        w.skyMat.uniforms.uTopColor.value.set(w.biome.skyTop).multiplyScalar(light);
      }
      // Spin collectible shrines gently
      for (const sh of this.world.shrines) {
        if (!sh.collected) {
          const crystal = sh.mesh.getObjectByName('shrine_crystal');
          if (crystal) {
            crystal.rotation.y += dt * 1.4;
            crystal.position.y = 1.35 + Math.sin(this.elapsed * 2.4) * 0.14;
          }
        }
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) {
        this.bannerText = null;
      }
    }

    // Gentle ambient thunder on stormy biomes & Lyra floating spirit lantern
    if (this.world) {
      const lyraOrb = this.world.lyraMesh.getObjectByName('lyra_orb');
      if (lyraOrb) {
        lyraOrb.position.y = 1.18 + Math.sin(this.elapsed * 2.2) * 0.08;
      }
      this.world.lyraMesh.position.y = Math.sin(this.elapsed * 1.4) * 0.05;
      if (this.mode === 'playing' && (this.world.biome.id === 'forgotten_kingdom' || this.world.biome.id === 'abyssal_coast')) {
        this.thunderTimer -= dt;
        if (this.thunderTimer <= 0) {
          this.thunderTimer = 18 + Math.random() * 14;
          this.flash=.14;this.storm.position.set(10,0,-34);this.audio.playThunder();
        }
      }
    }

    const realTimeStep=Math.min(.4,rawDt);
    if(this.mode==='intro'){
      this.updateIntroCinematic(realTimeStep);
      this.animatePlayerIdle(dt);
    } else if (this.mode === 'boss_intro') {
      this.updateBossIntroCinematic(realTimeStep);
      this.animatePlayerIdle(dt);
    } else if (this.mode === 'playing') {
      // Tick active dialogue subtitle & queue
      const dequeued = this.dialogue.tick(realTimeStep, true);
      if (dequeued) {
        this.audio.playVoiceLine(dequeued.audioUrl);
        this.emitHud();
      }
      // Real-time hitstop freezes gameplay physics briefly while camera shake/particles tick
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.readPad(dt);
        const speed=this.slow>0?.45:1;this.slow=Math.max(0,this.slow-dt);
        this.updatePlaying(dt*speed);
        if(this.hitstopTimer<=0)this.perform(dt*speed);
      }
      // Adaptive orchestral music mood transitions (explore <-> combat <-> boss)
      if (this.boss?.active && this.boss.state !== 'dead') {
        this.audio.setBossMode(true, this.boss.phase);
      } else {
        const anyAggro = this.enemies.some((e) => e.state !== 'dead' && e.state !== 'patrol' && Math.hypot(e.x - this.px, e.z - this.pz) < 18);
        this.audio.setMood(anyAggro ? 'combat' : 'explore');
      }
      this.updateParticles(dt);
      this.environmentPhysics?.step(dt);
      this.updatePlayingCamera(dt);
      this.saveTimeAccum += dt;
      if (this.saveTimeAccum >= 1.0) {
        this.saveTimeAccum = 0;
        this.save.playTimeSec += 1;
      }
    }

    // Trailing ghost bars smooth decay
    this.hpGhost = THREE.MathUtils.damp(this.hpGhost, this.hp, 3.2, dt);
    this.staminaGhost = THREE.MathUtils.damp(this.staminaGhost, this.combatSM.stamina, 5.2, dt);
    if (this.boss) {
      this.bossHpGhost = THREE.MathUtils.damp(this.bossHpGhost, this.boss.hp, 2.8, dt);
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.85);

    if(this.mode==='intro'||this.mode==='boss_intro')this.perform(dt);
    if(this.world) this.world.fogGateMesh.visible=!!this.boss&&!this.boss.active&&this.boss.state!=='dead';
    this.impactLight.intensity*=Math.exp(-dt*22);
    if(this.impactLife>0){
      this.impactLife=Math.max(0,this.impactLife-dt);
      this.impactRing.scale.setScalar(.4+(1-this.impactLife/.52)*6.45);
      this.impactRing.material.opacity=this.impactLife*.88;
      this.impactRing.visible=this.impactLife>0;
    }
    if(!this.compatibility&&this.renderer.shadowMap.enabled){
      const slowShadow=this.opts.adaptive&&this.adaptiveScale<.82;
      this.renderer.shadowMap.autoUpdate=!slowShadow;
      if(slowShadow&&now-this.lastShadowUpdate>120){
        this.renderer.shadowMap.needsUpdate=true;this.lastShadowUpdate=now;
      }
    }
    this.renderer.render(this.scene, this.camera);

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.08 && (this.mode === 'playing' || this.mode === 'intro' || this.mode === 'boss_intro')) {
      this.hudThrottle = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl&&!this.compatibility) {
      this.afterDraw(this.tick);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 2);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private updateTitleCamera(dt: number): void {
    this.titleOrbitAngle += dt * 0.14;
    const cx = Math.sin(this.titleOrbitAngle) * 10.5;
    const cz = 22 + Math.cos(this.titleOrbitAngle) * 9.5;
    this.camera.position.set(cx, 3.8 + Math.sin(this.elapsed * 0.4) * 0.25, cz);
    this.camera.lookAt(0, 3.2, 6);
  }

  private updateIntroCinematic(dt: number): void {
    this.introSceneElapsed += dt;
    this.dialogue.tick(dt, false);
    const active = this.dialogue.active;
    const sceneDur = active ? Math.max(3.6, active.durationSec + 0.55) : 4.2;
    const t = Math.min(1, this.introSceneElapsed / sceneDur);

    if (this.introSceneIndex === 0) {
      // Scene 1: Sweeping aerial approach across ruined twin-spire cathedral in storm mist
      this.camera.position.set(
        THREE.MathUtils.lerp(-14, 6, t),
        THREE.MathUtils.lerp(13.5, 6.2, t),
        THREE.MathUtils.lerp(36, 12, t)
      );
      this.camera.lookAt(0, THREE.MathUtils.lerp(7.5, 6.5, t), -28);
    } else if (this.introSceneIndex === 1) {
      // Scene 2: The Obsidian Throne, Eternal Flame braziers & Last Sovereign
      const bz = this.world?.biome.bossSpawnPos.z ?? -30;
      this.camera.position.set(
        THREE.MathUtils.lerp(7.5, -5.5, t),
        THREE.MathUtils.lerp(4.6, 3.8, t),
        bz + THREE.MathUtils.lerp(14, 9.5, t)
      );
      this.camera.lookAt(0, 4.2, bz - 3.5);
    } else if (this.introSceneIndex === 2) {
      // Scene 3: Awakening close-up orbiting the Ashen Wanderer beside fallen knight swords
      const ang = THREE.MathUtils.lerp(2.4, 0.3, t);
      this.camera.position.set(
        this.px + Math.sin(ang) * 4.1,
        THREE.MathUtils.lerp(1.4, 2.2, t),
        this.pz + Math.cos(ang) * 4.1
      );
      this.camera.lookAt(this.px, 1.4, this.pz);
    } else {
      // Scene 4: Ethereal Lyra standing beside the archway, transitioning toward gameplay
      const lp = this.world?.lyraPos ?? { x: -2.4, z: 19.9 };
      this.camera.position.set(
        THREE.MathUtils.lerp(lp.x + 1.8, this.px, t),
        THREE.MathUtils.lerp(1.9, 2.75, t),
        THREE.MathUtils.lerp(lp.z + 3.4, this.pz + 6.2, t)
      );
      this.camera.lookAt(
        THREE.MathUtils.lerp(lp.x, this.px, t),
        THREE.MathUtils.lerp(1.5, 2.1, t),
        THREE.MathUtils.lerp(lp.z, this.pz, t)
      );
    }

    if (this.introSceneElapsed >= sceneDur) {
      this.introSceneElapsed = 0;
      this.introSceneIndex++;
      if (this.introSceneIndex >= this.introLines.length) {
        this.skipIntro();
        return;
      }
      if (this.introSceneIndex === 1) this.audio.playThunder();
      this.playDialogueLine(this.introLines[this.introSceneIndex], true);
      this.emitHud();
    }
  }

  private updateBossIntroCinematic(dt: number): void {
    const b = this.boss;
    if (!b) {
      this.finishBossIntro();
      return;
    }
    this.bossIntroElapsed += dt;
    this.dialogue.tick(dt, false);
    const t = Math.min(1, this.bossIntroElapsed / Math.max(0.5, this.bossIntroDuration));
    // Dramatic low-angle heroic arc revealing the boss & obsidian throne behind
    const ang = THREE.MathUtils.lerp(-0.55, 0.42, t);
    const dist = THREE.MathUtils.lerp(9.6, 6.75, t);
    this.camera.position.set(
      b.x + Math.sin(ang) * dist,
      THREE.MathUtils.lerp(1.8, 3.3, t),
      b.z + Math.cos(ang) * dist
    );
    this.camera.lookAt(b.x, 3.0 * b.def.scale * 0.65, b.z);
    // Boss majestic idle breathe / rise pose
    b.rig.body.position.y = 1.65 * b.def.scale + Math.sin(this.elapsed * 2.1) * 0.08;
    b.rig.rightArm.rotation.x = THREE.MathUtils.lerp(-0.6, -1.25, Math.sin(t * Math.PI));

    if (this.bossIntroElapsed >= this.bossIntroDuration) {
      this.finishBossIntro();
    }
  }

  private animatePlayerIdle(dt: number): void {
    this.wanderer?.player(dt,this.combatSM,0,false,0);
    poseForgedGait(this.playerRig,0,0,dt);
    this.playerRig.body.position.y = 0.98 + Math.sin(this.elapsed * 2.1) * 0.02;
    this.playerRig.rightArm.rotation.set(-0.22, 0, -0.15);
    this.playerRig.leftArm.rotation.set(-0.15, 0, 0.18);
    this.playerRig.leftLeg.rotation.x = 0;
    this.playerRig.rightLeg.rotation.x = 0;
    this.updateCapeWave(dt, 0.2);
  }

  private updateCapeWave(dt: number, speedFactor: number): void {
    const cape = this.playerRig.capeMesh;
    if (!cape) return;
    cape.rotation.x = THREE.MathUtils.damp(cape.rotation.x, 0.18 + speedFactor * 0.55 + Math.sin(this.elapsed * 4.5) * 0.06, 6, dt);
    cape.rotation.z = Math.sin(this.elapsed * 3.2) * 0.06;
  }

  private updateWeather(dt: number): void {
    if (!this.world) return;
    const attr = this.world.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const vels = this.world.weatherVelocities;
    const isEmber = this.world.biome.weather === 'embers';
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += vels[i] * dt;
      arr[i + 1] += vels[i + 1] * dt;
      arr[i + 2] += vels[i + 2] * dt;
      if (isEmber && arr[i + 1] > 26) {
        arr[i + 1] = 0.2;
        arr[i] = this.px + (Math.random() - 0.5) * 70;
        arr[i + 2] = this.pz + (Math.random() - 0.5) * 70;
      } else if (!isEmber && arr[i + 1] < 0) {
        arr[i + 1] = 24 + Math.random() * 4;
        arr[i] = this.px + (Math.random() - 0.5) * 70;
        arr[i + 2] = this.pz + (Math.random() - 0.5) * 70;
      }
    }
    attr.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 11.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.06) {
        p.y = 0.06;
        p.vy *= -0.3;
      }
      const s = p.scale * (p.life / p.maxLife);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(this.elapsed * 6 + i, this.elapsed * 4, 0);
      _dummy.scale.set(.23*s, .93*s,.23*s);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(p.r, p.g, p.b);
      this.particleMesh.setColorAt(i, _color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updatePlaying(dt: number): void {
    this.advanceExtra(dt);
    const stats = this.getDerivedStats();
    const weapon = WEAPONS[this.save.equippedWeaponId] ?? WEAPONS.ashen_longsword;
    const isIdleOrBlock = this.combatSM.state === 'idle' || this.combatSM.state === 'block';
    const isBlocking = (this.guarding || this.keys.has('KeyC') || this.keys.has('ControlLeft')) && isIdleOrBlock;

    // Tick input buffers & sync stamina cap from derived stats
    this.combatSM.configureStamina(stats.maxStamina, stats.staminaRegen);
    this.bufLight = updateInputBuffer(this.bufLight, false, dt);
    this.bufHeavy = updateInputBuffer(this.bufHeavy, false, dt);
    this.bufDodge = updateInputBuffer(this.bufDodge, false, dt);
    this.bufParry = updateInputBuffer(this.bufParry, false, dt);
    this.bufSpell = updateInputBuffer(this.bufSpell, false, dt);
    this.bufHeal = updateInputBuffer(this.bufHeal, false, dt);
    this.bufInteract = updateInputBuffer(this.bufInteract, false, dt);
    this.pSpellCooldown = Math.max(0, this.pSpellCooldown - dt);
    this.mana = Math.min(stats.maxMana, this.mana + (this.save.talents?.includes('focus')?8.25:5.5)*dt);

    // Hit flash reset
    if (this.pHitFlashTimer > 0) {
      this.pHitFlashTimer = Math.max(0, this.pHitFlashTimer - dt);
      for (const m of this.playerRig.hitFlashMaterials) {
        m.emissive.setHex(this.pHitFlashTimer > 0 ? 0xcc3322 : 0x000000);
        m.emissiveIntensity = this.pHitFlashTimer > 0 ? 0.65 : 0;
      }
    }

    // Check interactable Lyra / Blacksmith / Bonfire / Shrine
    if (this.bufInteract > 0 && isIdleOrBlock && this.world&&['story','explore'].includes(this.trial)) {
      const lyraDist = Math.hypot(this.px - this.world.lyraPos.x, this.pz - this.world.lyraPos.z);
      if (lyraDist < 3.6) {
        this.bufInteract = 0;
        this.playDialogueLine('lyra_campfire', true);
        return;
      }
      const smithDist = Math.hypot(this.px - this.world.blacksmithPos.x, this.pz - this.world.blacksmithPos.z);
      if (smithDist < 3.6) {
        this.bufInteract = 0;
        this.playDialogueLine('blacksmith_greet', true);
        return;
      }
      const bfDist = Math.hypot(this.px - this.world.biome.bonfirePos.x, this.pz - this.world.biome.bonfirePos.z);
      if (bfDist < 4.2) {
        this.bufInteract = 0;
        this.refillAtBonfire();
        this.setMode('sanctuary');
        this.callbacks.onOpenSanctuary('character');
        return;
      }
      for (const sh of this.world.shrines) {
        if (!sh.collected && Math.hypot(this.px - sh.x, this.pz - sh.z) < 3.4) {
          this.bufInteract = 0;
          sh.collected = true;
          sh.mesh.visible = false;
          this.save = {
            ...this.save,
            shards: this.save.shards + sh.rewardShards,
            totalShardsEarned: this.save.totalShardsEarned + sh.rewardShards,
            upgradeStones: this.save.upgradeStones + sh.rewardStones,
            collectedShrines: [...this.save.collectedShrines, sh.id],
          };
          this.callbacks.onSaveChange(this.save);
          this.audio.playSpell('heal');
          this.spawnBurst(sh.x, 1.2, sh.z, 22, 0.96, 0.8, 0.42, 4.2);
          this.showBanner('RELIC FOUND', `+${sh.rewardShards} Shards · +${sh.rewardStones} Upgrade Stone`, 'shrine');
          break;
        }
      }
    }

    // Movement vector relative to camera yaw
    let moveX = this.stickX+this.gameX;
    let moveZ = this.stickZ+this.gameZ-(this.run?1:0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const worldMoveX = moveX * cosY + moveZ * sinY;
    const worldMoveZ = -moveX * sinY + moveZ * cosY;

    // Queue combat inputs into the state machine (supports buffering & combo window cancel)
    if (this.bufDodge > 0) {
      this.combatSM.queueInput('dodge', 0.24);
      this.bufDodge = 0;
    } else if (this.bufParry > 0) {
      this.combatSM.queueInput('parry', 0.22);
      this.bufParry = 0;
    } else if (this.bufHeavy > 0) {
      this.combatSM.queueInput('heavy', 0.26);
      this.bufHeavy = 0;
    } else if (this.bufLight > 0) {
      this.combatSM.queueInput('light', 0.26);
      this.bufLight = 0;
    }

    // Trigger non-combo custom actions (heal / spell) when idle or blocking
    if (this.combatSM.state === 'idle' || this.combatSM.state === 'block') {
      if (this.bufHeal > 0 && this.flasks > 0 && this.hp < stats.maxHp) {
        if (this.combatSM.startCustomAction('heal', 0.48)) {
          this.bufHeal = 0;
          this.flasks--;
          this.hp = Math.min(stats.maxHp, this.hp + stats.flaskHeal);
          this.audio.playSpell('heal');
          this.spawnBurst(this.px, 1.1, this.pz, 16, 0.96, 0.72, 0.25, 3.0);
          this.pushCallout(`+${stats.flaskHeal}`, 0.5, 0.44, '#f5cc69', 'heal');
        }
      } else if (this.bufSpell > 0 && this.pSpellCooldown <= 0) {
        const spell = SPELLS[this.save.equippedSpellId] ?? SPELLS.soul_lance;
        if (this.mana >= spell.manaCost && this.combatSM.startCustomAction('spell', 0.42)) {
          this.bufSpell = 0;
          this.mana -= spell.manaCost;
          this.pSpellCooldown = spell.cooldown;
          this.castSpell(spell);
        }
      }
    }

    // Advance combat state machine & handle animation notifies
    const tickRes = this.combatSM.tick(dt*(this.boost?1.28:1), weapon, isBlocking);
    if (tickRes.actionStarted) {
      this.onCombatActionStarted(tickRes.actionStarted, moveLen, worldMoveX, worldMoveZ);
    }
    if (tickRes.hitWindowJustOpened) {
      this.prevWeaponTipValid = false;
    }
    if (tickRes.actionEnded && !tickRes.actionStarted) {
      this.playerRig.body.rotation.set(0, 0, 0);
      this.prevWeaponTipValid = false;
    }

    // Update active player locomotion / animation pose
    const slashMat = this.slashArc.material as THREE.MeshBasicMaterial;
    slashMat.opacity = Math.max(0, slashMat.opacity - dt * 9.0);

    const state = this.combatSM.state;
    const spec = this.combatSM.currentSpec;
    if (state === 'dodge' || state === 'hurt' || state === 'dead') {
      slashMat.opacity = 0;
    }
    if (state === 'idle' || state === 'block') {
      const targetSpd=velocity(moveLen,this.crouch,state==='block'||this.charge>=0,this.sprint,this.opts.sprint&&!!(this.stickX||this.stickZ||this.gameX||this.gameZ||this.run));
      this.quietCam+=dt;
      if(this.charge>0&&moveLen===0&&this.lockedEnemyId!==null){
        const at=this.getLockedTargetPos();if(at)this.pFacing=Math.atan2(at.x-this.px,at.z-this.pz);
      }
      if(this.opts.recenter&&this.quietCam>1.6&&moveZ<-.55&&Math.abs(moveX)<.3&&!this.targetAim)
        this.camYaw+=computeAngleDelta(this.camYaw,this.pFacing-Math.PI)*dt*2;
      this.pSpeed = THREE.MathUtils.damp(this.pSpeed, targetSpd, 10, dt);
      if (moveLen > 0) {
        const nextPos = this.resolveCollisions(
          this.px + worldMoveX * this.pSpeed * dt,
          this.pz + worldMoveZ * this.pSpeed * dt,
          0.55
        );
        this.px = nextPos.x;
        this.pz = nextPos.z;
        const lockPos = this.getLockedTargetPos();
        const targetFacing = lockPos
          ? Math.atan2(lockPos.x - this.px, lockPos.z - this.pz)
          : Math.atan2(worldMoveX, worldMoveZ);
        this.pFacing += computeAngleDelta(this.pFacing, targetFacing) * Math.min(1, dt * 12);

        this.pGait += this.pSpeed * dt * 1.45;
        this.pFootstepAccum += this.pSpeed * dt;
        if (this.pFootstepAccum > 2.6) {
          this.pFootstepAccum = 0;
          this.audio.playFootstep();
        }
      }
      const stride = moveLen > 0 ? Math.sin(this.pGait) * 0.52 : 0;
      this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLeg.rotation.x, stride, 14, dt);
      this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLeg.rotation.x, -stride, 14, dt);
      this.playerRig.body.position.y = 0.98 + Math.abs(stride) * 0.08 + Math.sin(this.elapsed * 2.2) * 0.015;
      this.playerRig.body.rotation.set(moveLen > 0 ? 0.12 : 0, 0, 0);
      this.playerRig.rightArm.rotation.set(-0.22 - stride * 0.35, 0, -0.15);
      this.playerRig.leftArm.rotation.set(state === 'block' ? -1.15 : -0.15 + stride * 0.35, state === 'block' ? 0.45 : 0, 0.18);
      this.updateCapeWave(dt, this.pSpeed / 8.6);
    } else if (spec) {
      const duration = Math.max(0.001, spec.duration);
      const norm = Math.min(1, this.combatSM.actionElapsed / duration);
      if (state === 'dodge') {
        const nextPos = this.resolveCollisions(
          this.px + this.pDodgeDirX * tickRes.lungeSpeed * dt,
          this.pz + this.pDodgeDirZ * tickRes.lungeSpeed * dt,
          0.52
        );
        this.px = nextPos.x;
        this.pz = nextPos.z;
        this.playerRig.body.rotation.x = norm * Math.PI * 2;
        this.playerRig.body.position.y = 0.85;
        this.updateCapeWave(dt, 1.4);
      } else if (state === 'light_attack' || state === 'heavy_attack') {
        const isHeavy = spec.isHeavy;
        const windup = isHeavy ? weapon.windupHeavy : weapon.windupLight;
        const active = isHeavy ? weapon.activeHeavy : weapon.activeLight;
        const elapsed = this.combatSM.actionElapsed;
        if (!tickRes.hitWindowActive && elapsed < windup) {
          const t = elapsed / Math.max(0.001, windup);
          this.playerRig.rightArm.rotation.set(-1.9 * t, -0.9 * t, -0.3);
          this.playerRig.body.rotation.y = -0.38 * t;
        } else if (tickRes.hitWindowActive) {
          const t = Math.max(0, Math.min(1, (elapsed - windup) / Math.max(0.001, active)));
          const swingDir = spec.comboStep % 2 === 0 ? -1 : 1;
          this.playerRig.rightArm.rotation.set(-0.35 + t * 0.65, swingDir * (-1.1 + t * 2.2), 0.2);
          this.playerRig.body.rotation.y = swingDir * (-0.35 + t * 0.85);
          if (tickRes.lungeSpeed > 0&&weapon.kind!=='bow') {
            const lunge = this.resolveCollisions(
              this.px + Math.sin(this.pFacing) * tickRes.lungeSpeed * dt,
              this.pz + Math.cos(this.pFacing) * tickRes.lungeSpeed * dt,
              0.55
            );
            this.px = lunge.x;
            this.pz = lunge.z;
          }
          slashMat.color.set(weapon.glowColor ?? '#ffdb99');
          slashMat.opacity = weapon.kind==='bow'?0:isHeavy ? 0.73 : 0.48;
          this.slashArc.scale.setScalar(weapon.range / 2.8);
          this.slashArc.rotation.set(-Math.PI/2+(isHeavy?.22:.11)*Math.sin(t*Math.PI),.14*swingDir, -.20*swingDir);
        } else {
          this.playerRig.rightArm.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArm.rotation.x, -0.22, 10, dt);
          this.playerRig.body.rotation.y = THREE.MathUtils.damp(this.playerRig.body.rotation.y, 0, 10, dt);
        }
      } else if (state === 'parry') {
        this.playerRig.leftArm.rotation.set(-1.45, Math.sin(norm * Math.PI) * 0.9, 0.35);
      } else if (state === 'spell') {
        this.playerRig.rightArm.rotation.set(-1.55, 0, 0);
      } else if (state === 'hurt') {
        this.playerRig.body.rotation.x = -0.22;
      }
    }

    if((state==='light_attack'||state==='heavy_attack')&&moveLen>0){
      const p=this.resolveCollisions(this.px+worldMoveX*dt*2.75,this.pz+worldMoveZ*dt*2.75,.55);this.px=p.x;this.pz=p.z;
    }
    this.playerRig.root.position.set(this.px, this.height, this.pz);
    this.playerRig.root.rotation.x=this.height>.1?.14:this.crouch?.20:0;
    this.playerRig.root.scale.y=this.crouch?.75:1-this.land*.52;
    if(this.targetAim&&this.lockedEnemyId===null)this.pFacing=this.camYaw+Math.PI;
    this.playerRig.root.rotation.y = this.pFacing;
    poseForgedGait(this.playerRig,this.pGait,moveLen>0&&state==='idle'?Math.min(1,this.pSpeed/5):0,dt,state!=='idle');
    this.wanderer?.player(dt,this.combatSM,this.pSpeed,moveLen>0,this.pHitFlashTimer,this.height,this.charge);
    if (tickRes.hitWindowActive && spec && (state === 'light_attack' || state === 'heavy_attack')) {
      this.playerRig.root.updateMatrixWorld(true);
      if(weapon.kind==='bow'){
        if(!this.shot){
          this.shot=true;const a=this.getLockedTargetPos()?this.pFacing:this.camYaw+Math.PI;
          this.spawnProjectile(this.px,1.35,this.pz,Math.sin(a),Math.cos(a),32,true,Math.round(stats.attackPower*this.strikePower*(spec.isHeavy?1.6:1)),'#ffcc62',.29);
          const arrow=this.projectiles.at(-1)!;arrow.arrow=true;
          arrow.mesh.scale.set(.4,.4,4);arrow.mesh.rotation.y=a;
        }
      }else this.checkPlayerMeleeHits(weapon,spec);
    }

    // Update AI & Projectiles
    const ai=dt*(this.frozen?.27:1)*(this.opts.difficulty==='Easy'?.82:this.opts.difficulty==='Nightmare'?1.22:this.opts.difficulty==='Hard'?1.10:1);
    this.updateEnemies(ai, state === 'block');
    this.updateBoss(ai, state === 'block');
    this.updateProjectiles(dt, state === 'block');
    this.updateTrial(dt);
  }

  private onCombatActionStarted(
    spec: CombatActionSpec,
    moveLen: number,
    worldMoveX: number,
    worldMoveZ: number
  ): void {
    this.prevWeaponTipValid = false;
    if (spec.state === 'dodge') {
      if (moveLen > 0) {
        this.pDodgeDirX = worldMoveX;
        this.pDodgeDirZ = worldMoveZ;
      } else {
        this.pDodgeDirX = -Math.sin(this.pFacing);
        this.pDodgeDirZ = -Math.cos(this.pFacing);
      }
      if(moveLen>0)this.pFacing = Math.atan2(this.pDodgeDirX,this.pDodgeDirZ);
      this.audio.playDodge();
    } else if (spec.state === 'parry') {
      this.audio.playSwing(false);
    } else if (spec.state === 'light_attack' || spec.state === 'heavy_attack') {
      this.shot=false;
      this.strikePower=(1+(spec.isHeavy?this.pendingPower*.95:0))*(this.height>.14?1.38:1)*(this.boost?1.56:1);
      if(spec.isHeavy&&this.pendingPower>.12)this.combatSM.drainBlockStamina(this.pendingPower*12);
      this.pendingPower=0;
      const lockPos = this.getLockedTargetPos()??(this.opts.assist&&!this.targetAim?this.candidates(4.5)[0]:null);
      if (lockPos) {
        this.pFacing = Math.atan2(lockPos.x - this.px, lockPos.z - this.pz);
      } else if (moveLen > 0) {
        this.pFacing = Math.atan2(worldMoveX, worldMoveZ);
      }
      this.audio.playSwing(spec.isHeavy);
    }
  }

  private castSpell(spell: (typeof SPELLS)[string]): void {
    const weapon = WEAPONS[this.save.equippedWeaponId] ?? WEAPONS.ashen_longsword;
    const dmg = computeSpellDamage(spell.damage, this.save.attributes.intelligence, weapon);
    this.audio.playSpell(spell.kind);

    if (spell.kind === 'heal') {
      this.hp = Math.min(this.getDerivedStats().maxHp, this.hp + dmg);
      this.spawnBurst(this.px, 1.0, this.pz, 22, 0.96, 0.8, 0.4, 3.8);
      this.pushCallout(`+${dmg}`, 0.5, 0.44, '#f5cc69', 'heal');
      return;
    }

    if (spell.kind === 'nova') {
      this.spawnBurst(this.px, 0.8, this.pz, 36, 0.42, 0.88, 1.0, 9.5);
      this.trauma = Math.min(1, this.trauma + 0.45);
      for (const e of this.enemies) {
        if (e.state === 'dead') continue;
        if (Math.hypot(e.x - this.px, e.z - this.pz) <= spell.radius) {
          this.damageEnemy(e, dmg, 40, false);
        }
      }
      if (this.boss && this.boss.active && this.boss.state !== 'dead') {
        if (Math.hypot(this.boss.x - this.px, this.boss.z - this.pz) <= spell.radius + 1.5) {
          this.damageBoss(dmg, 40, false);
        }
      }
      return;
    }

    // Directional bolt or wave aimed at locked enemy or forward
    const lockPos = this.getLockedTargetPos();
    let dirX = Math.sin(this.pFacing);
    let dirZ = Math.cos(this.pFacing);
    if (lockPos) {
      const dx = lockPos.x - this.px;
      const dz = lockPos.z - this.pz;
      const l = Math.hypot(dx, dz) || 1;
      dirX = dx / l;
      dirZ = dz / l;
      this.pFacing = Math.atan2(dirX, dirZ);
    }
    this.spawnProjectile(
      this.px + dirX * 1.1,
      1.35,
      this.pz + dirZ * 1.1,
      dirX,
      dirZ,
      spell.kind === 'wave' ? 16 : 24,
      true,
      dmg,
      spell.color,
      spell.kind === 'wave' ? 1.1 : 0.48
    );
  }

  private checkPlayerMeleeHits(weapon: (typeof WEAPONS)[string], spec: CombatActionSpec): void {
    const stats = this.getDerivedStats();
    const otherBossesDefeated = this.save.defeatedBosses.filter((id) => id !== 'last_sovereign').length;
    const sovScale = sovereignPowerScale(otherBossesDefeated, this.save.newGamePlus);

    // Swept weapon blade trace from hand socket to blade tip in world XZ
    _v3A.set(0, 0, 0);
    _v3B.set(0, Math.min(weapon.range * 0.92, 2.6), 0);
    const hand=this.wanderer?.socket??this.playerRig.weaponMount;
    hand.localToWorld(_v3A);
    hand.localToWorld(_v3B);
    if(this.wanderer)_v3B.sub(_v3A).normalize().multiplyScalar(weapon.range*.83).add(_v3A);

    const baseX = _v3A.x;
    const baseZ = _v3A.z;
    const tipX = _v3B.x;
    const tipZ = _v3B.z;

    // Also include swept tip segment across previous frame to prevent tunneling at low FPS
    const bladeLenXZ = Math.hypot(tipX - baseX, tipZ - baseZ);
    const fx = Math.sin(this.pFacing);
    const fz = Math.cos(this.pFacing);
    const fallbackTipX = this.px + fx * weapon.range;
    const fallbackTipZ = this.pz + fz * weapon.range;
    const traceTipX = bladeLenXZ >= 0.45 ? tipX : fallbackTipX;
    const traceTipZ = bladeLenXZ >= 0.45 ? tipZ : fallbackTipZ;
    if(this.environmentPhysics?.breakAlong(baseX,baseZ,traceTipX,traceTipZ)){this.audio.playFootstep();}

    const hitsTarget = (tx: number, tz: number, hitRadius: number): boolean => {
      if(this.obscured(this.px,this.pz,tx,tz))return false;
      const rSq = hitRadius * hitRadius;
      // A slow frame can straddle the blade's central crossing.
      if(this.wanderer && pointToSegmentDistSqXZ(tx,tz,this.px,this.pz,fallbackTipX,fallbackTipZ)<=rSq*.61)return true;
      if (pointToSegmentDistSqXZ(tx, tz, baseX, baseZ, traceTipX, traceTipZ) <= rSq) {
        return true;
      }
      if (this.prevWeaponTipValid && pointToSegmentDistSqXZ(tx, tz, this.prevWeaponTipX, this.prevWeaponTipZ, traceTipX, traceTipZ) <= rSq) {
        return true;
      }
      return false;
    };

    for (const e of this.enemies) {
      if (e.state === 'dead' || this.combatSM.hitActorIds.has(e.id)) continue;
      if (hitsTarget(e.x, e.z, e.archetype === 'vanguard' ? 1.25 : 1.05)) {
        this.combatSM.hitActorIds.add(e.id);
        const hit = resolveMeleeHit({
          attackPower: stats.attackPower,
          comboStep: spec.comboStep,
          isHeavy: spec.isHeavy,
          isCritical: e.state === 'stagger',
          targetStaggered: e.state === 'stagger',
          attackerPos: { x: this.px, z: this.pz },
          targetPos: { x: e.x, z: e.z },
          targetFacingRad: e.facing,
          damageMultiplier: spec.damageMultiplier*this.strikePower,
        });
        this.damageEnemy(e,this.finishing===e.id?(e.hp<=e.maxHp*.18?e.hp:hit.damage*2):hit.damage, weapon.poiseDamage * spec.poiseMultiplier * hit.poiseMult, hit.isCrit);
      }
    }

    if (this.boss && this.boss.state !== 'dead' && !this.combatSM.hitActorIds.has(-999)) {
      if (hitsTarget(this.boss.x, this.boss.z, 2.05)) {
        this.combatSM.hitActorIds.add(-999);
        const mult = (this.boss.def.id === 'last_sovereign' ? sovScale.playerBonusMult : 1.0) * spec.damageMultiplier;
        const hit = resolveMeleeHit({
          attackPower: stats.attackPower,
          comboStep: spec.comboStep,
          isHeavy: spec.isHeavy,
          isCritical: this.boss.state === 'stagger',
          targetStaggered: this.boss.state === 'stagger',
          attackerPos: { x: this.px, z: this.pz },
          targetPos: { x: this.boss.x, z: this.boss.z },
          targetFacingRad: this.boss.facing,
          damageMultiplier: mult*this.strikePower,
        });
        this.damageBoss(this.finishing===-999?(this.boss.hp<=this.boss.maxHp*.18?this.boss.hp:hit.damage*2):hit.damage, weapon.poiseDamage * spec.poiseMultiplier * hit.poiseMult, hit.isCrit);
      }
    }

    this.prevWeaponTipX = traceTipX;
    this.prevWeaponTipZ = traceTipZ;
    this.prevWeaponTipValid = true;
  }

  private damageEnemy(e: EnemyActor, amount: number, poiseDmg: number, isCrit: boolean): void {
    if(!this.boost)this.soul=Math.min(100,this.soul+14);
    if(e.variant==='Elite Soul Hunter'&&e.state==='strafe'&&!isCrit&&poiseDmg<44){amount=Math.ceil(amount*.38);this.audio.playBlock();}
    e.hp = Math.max(0, e.hp - amount);
    e.poise -= poiseDmg;
    e.hitFlashTimer = 0.09;
    this.audio.playHit(amount > 70, isCrit);
    this.hitstopTimer = isCrit ? 0.07 : 0.038;
    this.trauma = Math.min(1, this.trauma + (isCrit ? 0.42 : 0.22));
    this.impactLight.position.set(e.x,1.25,e.z);this.impactLight.intensity=13;
    this.spawnBurst(e.x, 1.3, e.z, isCrit ? 22 : 12, 1.0, isCrit ? 0.85 : 0.45, isCrit ? 0.2 : 0.16, 5.2);

    const screen = this.projectToScreen(e.x, 2.2, e.z);
    if (screen) {
      this.pushCallout(
        isCrit ? `${amount}!` : `${amount}`,
        screen.x / 100,
        screen.y / 100,
        isCrit ? '#ffd166' : '#f2ece1',
        isCrit ? 'crit' : 'damage'
      );
    }

    // Knockback
    const dx = e.x - this.px;
    const dz = e.z - this.pz;
    const l = Math.hypot(dx, dz) || 1;
    e.vx += (dx / l) * 3.8;
    e.vz += (dz / l) * 3.8;

    if (e.hp <= 0) {
      e.state = 'dead';
      e.deadTimer = 0.7;
      e.hasToken = false;
      (e.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0;
      if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
      this.save = {
        ...this.save,
        shards: this.save.shards + e.shardReward,
        totalShardsEarned: this.save.totalShardsEarned + e.shardReward,
        enemiesSlain: this.save.enemiesSlain + 1,
      };
      if(this.trial==='story'){
        if(this.save.enemiesSlain===1)this.achievement('First strike');
        const day=new Date().toISOString().slice(0,10);
        try{
          const old=JSON.parse(localStorage.getItem('ashen_hunt')||'{}');
          const count=old.day===day?old.count+1:1;
          localStorage.setItem('ashen_hunt',JSON.stringify({day,count}));
          if(count===5){this.save={...this.save,shards:this.save.shards+350,totalShardsEarned:this.save.totalShardsEarned+350};this.showBanner('Daily hunt','Five slain · +350 Shards','shrine');}
        }catch{}
      }
      this.callbacks.onSaveChange(this.save);
      this.spawnBurst(e.x, 1.0, e.z, 26, 0.92, 0.76, 0.42, 6.2);
    } else if (e.poise <= 0) {
      e.poise = e.maxPoise;
      e.state = 'stagger';
      e.stateTimer = 1.25;
      e.hasToken = false;
    }
  }

  private damageBoss(amount: number, poiseDmg: number, isCrit: boolean): void {
    const b = this.boss;
    if (!b || b.state === 'dead') return;
    if (!b.active) {
      b.active = true;
      b.state = 'chase';
      this.audio.setBossMode(true);
    }
    if(!this.boost)this.soul=Math.min(100,this.soul+10);
    b.hp = Math.max(0, b.hp - amount);
    b.poise -= poiseDmg;
    b.hitFlashTimer = 0.09;
    this.audio.playHit(true, isCrit);
    this.hitstopTimer = isCrit ? 0.075 : 0.04;
    this.trauma = Math.min(1, this.trauma + (isCrit ? 0.48 : 0.25));
    this.impactLight.position.set(b.x,1.62,b.z);this.impactLight.intensity=27;
    this.spawnBurst(b.x, 2.2, b.z, isCrit ? 24 : 14, 1.0, isCrit ? 0.85 : 0.52, 0.25, 6.0);

    const screen = this.projectToScreen(b.x, 3.6, b.z);
    if (screen) {
      this.pushCallout(
        isCrit ? `${amount}!` : `${amount}`,
        screen.x / 100,
        screen.y / 100,
        isCrit ? '#ffd166' : '#f2ece1',
        isCrit ? 'crit' : 'damage'
      );
    }

    // Phase 2 transition at 55% HP
    if (b.phase === 1 && b.hp > 0 && b.hp <= b.maxHp * 0.55) {
      b.phase = 2;
      this.audio.playBossSlam();
      this.trauma = Math.min(1, this.trauma + 0.7);
      this.spawnBurst(b.x, 2.0, b.z, 40, 1.0, 0.45, 0.15, 9.0);
      this.showBanner('PHASE II', `${b.def.name} Awakens`, 'phase');
      if (b.def.id === 'last_sovereign' && this.world) {
        // Dramatic eclipse sky shift & Phase 2 spoken dialogue!
        this.world.skyMat.uniforms.uHorizonColor.value.set('#5e2214');
        this.world.skyMat.uniforms.uTopColor.value.set('#14080a');
        this.world.sunLight.color.set('#ff8844');
        (this.scene.fog as THREE.FogExp2).color.set('#301410');
        this.audio.playThunder();
        this.playDialogueLine('boss_sovereign_phase2', false);
      }
      this.audio.setBossMode(true, 2);
    }

    if (b.hp <= 0) {
      b.state = 'dead';
      b.deadTimer = 1.6;
      b.active = false;
      (b.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0;
      this.audio.setBossMode(false);
      this.audio.setMood('victory');
      this.audio.playBellToll(true);
      this.spawnBurst(b.x, 2.4, b.z, 55, 1.0, 0.82, 0.38, 10.0);
      const reward = applyBossDefeat(this.save, b.def.id);
      this.save = reward.save;
      this.callbacks.onSaveChange(this.save);
      if (this.lockedEnemyId === 'boss') this.lockedEnemyId = null;

      const unlockedNote = reward.newWeaponId
        ? ` · Unlocked ${WEAPONS[reward.newWeaponId]?.name ?? ''}`
        : '';
      this.showBanner('BOSS FELLED', `+${reward.shardsGained} Shards${unlockedNote}`, 'boss_slain');

      if(this.trial==='story')this.achievement('Guardian defeated');
      if (b.def.id === 'last_sovereign'&&this.trial==='story') {
        const epoch=this.epoch;
        this.playDialogueLine('ending_narrator', true);
        window.setTimeout(() => {
          if (!this.disposed&&epoch===this.epoch) this.setMode('victory');
        }, 2800);
      }
    } else if (b.poise <= 0) {
      b.poise = b.maxPoise;
      b.state = 'stagger';
      b.stateTimer = 1.7;
      this.pushCallout('STAGGERED', 0.5, 0.36, '#ffd166', 'crit');
    }
  }

  private damagePlayer(
    rawAmount: number,
    damageType: 'physical' | 'fire' | 'frost' | 'arcane' | 'lightning',
    attackerX: number,
    attackerZ: number,
    isBlocking: boolean,
    parryable = true
  ): boolean {
    if(this.hp<=0||this.dashLeft>0||this.height>1.1&&parryable||this.obscured(attackerX,attackerZ,this.px,this.pz))return false;
    rawAmount*=this.opts.difficulty==='Easy'?.62:this.opts.difficulty==='Hard'?1.42:this.opts.difficulty==='Nightmare'?1.88:1;
    if(isBlocking&&this.save.equippedWeaponId==='dawn_guard')rawAmount*=.5;
    // Check notify-driven Dodge i-frames
    if (this.combatSM.state === 'dodge' && this.combatSM.iFramesActive) {
      this.slow=.32;this.soul=Math.min(100,this.soul+12);this.pushCallout('PERFECT DODGE', 0.5, 0.48, '#a8d5ff', 'info');
      return false;
    }

    // Check Perfect Parry!
    if (
      parryable &&
      this.combatSM.state === 'parry' &&
      (this.combatSM.iFramesActive || checkParryTiming(this.combatSM.actionElapsed))
    ) {
      this.counterTime=1.8;this.soul=Math.min(100,this.soul+(this.save.talents?.includes('riposte')?48:24));this.achievement('Perfect parry');this.audio.playParry();
      this.hitstopTimer = 0.08;
      this.trauma = Math.min(1, this.trauma + 0.52);
      this.spawnBurst(this.px, 1.35, this.pz, 24, 1.0, 0.88, 0.38, 6.2);
      this.pushCallout('PARRY!', 0.5, 0.42, '#ffd166', 'parry');
      return true; // Caller staggers attacker
    }

    const armor=equippedArmor(this.save);
    const stats = this.getDerivedStats();
    const dmg = computeDamageWithResist(rawAmount, damageType, stats.defense, armor, isBlocking);

    if (isBlocking) {
      this.audio.playBlock();
      this.combatSM.drainBlockStamina((this.save.equippedWeaponId==='dawn_guard'?8:16)*(this.save.talents?.includes('guard')?.75:1));if(this.combatSM.stamina<1)this.combatSM.triggerHurt(.58);
      this.spawnBurst(this.px, 1.2, this.pz, 8, 0.9, 0.85, 0.7, 3.2);
    } else {
      this.audio.playHit(rawAmount > 30, false);
      this.pHitFlashTimer = 0.14;
      this.trauma = Math.min(1, this.trauma + 0.38);
      this.hitstopTimer = 0.04;
      this.combatSM.triggerHurt(0.24);
    }

    this.hp = Math.max(this.trial==='training'?1:0,this.hp-dmg);
    const dx = this.px - attackerX;
    const dz = this.pz - attackerZ;
    const l = Math.hypot(dx, dz) || 1;
    const knock = this.resolveCollisions(this.px + (dx / l) * 0.7, this.pz + (dz / l) * 0.7, 0.55);
    this.px = knock.x;
    this.pz = knock.z;

    if (this.hp <= 0) {
      const epoch=this.epoch;this.combatSM.triggerDead();
      this.audio.playBossSlam();
      this.audio.playBellToll(false);
      this.save = { ...this.save, deaths: this.save.deaths + 1 };
      this.callbacks.onSaveChange(this.save);
      this.showBanner('YOU DIED', 'The Ash Reclaims Your Ember', 'died');
      window.setTimeout(() => {
        if (!this.disposed&&epoch===this.epoch) this.setMode('defeat');
      }, 950);
    }
    return false;
  }

  private updateEnemies(dt: number, isBlocking: boolean): void {
    let activeTokens = 0;
    for (const e of this.enemies) {
      if (e.hasToken && e.state !== 'dead') activeTokens++;
    }

    for (const e of this.enemies) {
      const ringMat = e.telegraphRing.material as THREE.MeshBasicMaterial;
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        for (const m of e.rig.hitFlashMaterials) {
          m.emissive.setHex(e.hitFlashTimer > 0 ? 0xffffff : 0x000000);
          m.emissiveIntensity = e.hitFlashTimer > 0 ? 0.65 : 0;
        }
      }

      if (e.state === 'dead') {
        e.deadTimer -= dt;
        if(!this.cast.has(e.rig.root))e.rig.root.rotation.x = THREE.MathUtils.damp(e.rig.root.rotation.x, Math.PI * 0.48, 6, dt);
        e.rig.root.position.y = Math.max(-0.4, e.rig.root.position.y - dt * 0.6);
        e.rig.root.visible = e.deadTimer > 0;
        continue;
      }

      if(e.variant==='Undead Warrior'&&e.state==='patrol')e.hp=Math.min(e.maxHp,e.hp+dt*12);
      e.cooldown = Math.max(0, e.cooldown - dt);
      e.vx *= Math.exp(-8 * dt);
      e.vz *= Math.exp(-8 * dt);
      const dx = this.px - e.x;
      const dz = this.pz - e.z;
      const dist = Math.hypot(dx, dz);
      const attackRange = e.archetype === 'archer' || e.archetype === 'sorcerer' ? 17 : e.archetype === 'vanguard' ? 3.8 : 3.0;
      const blocked=this.obscured(e.x,e.z,this.px,this.pz);
      const aggroRange=(e.archetype==='archer'||e.archetype==='sorcerer'?24:18)*(this.crouch&&e.state==='patrol'?.38:1)*(blocked?.6:1);
      if(blocked||dist>aggroRange){if(e.hasToken)activeTokens--;e.hasToken=false;}

      if (e.state === 'stagger') {
        e.stateTimer -= dt;
        ringMat.opacity = 0;
        e.rig.body.rotation.x = -0.35;
        if (e.stateTimer <= 0) {
          e.rig.body.rotation.x = 0;
          e.state = 'chase';
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        const targetFacing = Math.atan2(dx, dz);
        e.facing += computeAngleDelta(e.facing, targetFacing) * Math.min(1, dt * 8);
        e.rig.rightArm.rotation.x = -1.75;
        ringMat.opacity = 0.25 + 0.35 * Math.sin(this.elapsed * 22);
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.stateTimer = 0.28;
          e.attackHitDone = false;
        }
      } else if (e.state === 'attack') {
        e.stateTimer -= dt;
        e.rig.rightArm.rotation.x = 0.55;
        ringMat.opacity = 0;
        if (!e.attackHitDone && e.stateTimer < 0.2) {
          e.attackHitDone = true;
          if (e.archetype === 'archer' || e.archetype === 'sorcerer') {
            const len = Math.max(dist, 0.001);
            this.spawnProjectile(
              e.x + (dx / len) * 0.9,
              1.35,
              e.z + (dz / len) * 0.9,
              dx / len,
              dz / len,
              e.archetype === 'archer' ? 18 : 11,
              false,
              e.damage,
              e.archetype === 'archer' ? '#a6f06e' : '#70b8ff',
              0.38
            );
            this.audio.playSwing(false);
          } else if (dist <= attackRange + 0.7) {
            const parried = this.damagePlayer(e.damage, 'physical', e.x, e.z, isBlocking, true);
            if (parried) {
              e.state = 'stagger';
              e.stateTimer = 2.0;
              e.hasToken = false;
            }
          }
        }
        if (e.stateTimer <= 0 && e.state === 'attack') {
          e.state = 'recover';
          e.stateTimer = 0.65;
          e.cooldown = e.archetype === 'vanguard' ? 1.9 : 1.3;
          e.hasToken = false;
        }
      } else if (e.state === 'recover') {
        e.stateTimer -= dt;
        e.rig.rightArm.rotation.x = THREE.MathUtils.damp(e.rig.rightArm.rotation.x, -0.2, 8, dt);
        if (e.stateTimer <= 0) e.state = 'chase';
      } else {
        ringMat.opacity = 0;
        if (!blocked&&!e.hasToken && dist <= aggroRange && e.cooldown <= 0 && canAcquireAttackToken(activeTokens, 2)) {
          e.hasToken = true;
          activeTokens++;
        }
        const nextState = selectNextEnemyAction({
          archetype: e.archetype,
          distToPlayer: dist,
          hasAttackToken: e.hasToken,
          cooldownRemaining: e.cooldown,
          aggroRange,
          attackRange,
        });
        e.state = nextState;
        if (nextState === 'windup') {
          e.stateTimer = e.variant==='Shadow Assassin'?.36:e.archetype === 'vanguard' ? 0.68 : e.archetype === 'sorcerer' ? 0.72 : 0.52;
          this.audio.playTelegraph((-dx*Math.cos(this.camYaw)+dz*Math.sin(this.camYaw))/Math.max(1,dist),dist);
        } else if (nextState === 'chase') {
          const targetFacing = Math.atan2(dx, dz);
          e.facing += computeAngleDelta(e.facing, targetFacing) * Math.min(1, dt * 8);
          const spd=e.variant==='Shadow Assassin'?6.4:e.variant==='Abyss Beast'&&dist<9?7.2:e.archetype === 'vanguard' ? 4.4 : e.archetype === 'knight' ? 3.8 : 3.2;
          const len = Math.max(dist, 0.001);
          const steer=blocked?1.22*e.strafeDir:0;
          e.x+=((dx-dz*steer)/len)*spd*dt;
          e.z+=((dz+dx*steer)/len)*spd*dt;
          e.gaitPhase += dt * 7;
        } else if (nextState === 'strafe') {
          const targetFacing = Math.atan2(dx, dz);
          e.facing += computeAngleDelta(e.facing, targetFacing) * Math.min(1, dt * 8);
          const len = Math.max(dist, 0.001);
          const sx = (-dz / len) * e.strafeDir;
          const sz = (dx / len) * e.strafeDir;
          e.x += sx * 2.1 * dt;
          e.z += sz * 2.1 * dt;
          e.gaitPhase += dt * 4;
        } else {
          // Gentle patrol return
          const hx = e.homeX - e.x;
          const hz = e.homeZ - e.z;
          if (Math.hypot(hx, hz) > 1.5) {
            e.x += hx * 0.4 * dt;
            e.z += hz * 0.4 * dt;
          }
        }
        e.rig.leftLeg.rotation.x = Math.sin(e.gaitPhase) * 0.4;
        e.rig.rightLeg.rotation.x = -Math.sin(e.gaitPhase) * 0.4;
        e.rig.rightArm.rotation.x = THREE.MathUtils.damp(e.rig.rightArm.rotation.x, -0.25, 8, dt);
      }

      const resolved = this.resolveCollisions(e.x + e.vx * dt, e.z + e.vz * dt, 0.65);
      e.x = resolved.x;
      e.z = resolved.z;
      poseForgedGait(e.rig,e.gaitPhase,(e.state==='chase'||e.state==='strafe')?1:0,dt,e.state==='attack'||e.state==='windup');
      e.rig.root.position.set(e.x, 0, e.z);
      e.rig.root.rotation.y = e.facing;
      e.telegraphRing.position.set(e.x, 0.05, e.z);
    }
  }

  private updateBoss(dt: number, isBlocking: boolean): void {
    const b = this.boss;
    if (!b) return;
    const ringMat = b.telegraphRing.material as THREE.MeshBasicMaterial;

    if (b.hitFlashTimer > 0) {
      b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
      for (const m of b.rig.hitFlashMaterials) {
        m.emissive.setHex(b.hitFlashTimer > 0 ? 0xffffff : 0x000000);
        m.emissiveIntensity = b.hitFlashTimer > 0 ? 0.55 : 0;
      }
    }

    if (b.state === 'dead') {
      b.deadTimer -= dt;
      if(!this.cast.has(b.rig.root) || this.world?.biome.id==="abyssal_coast")b.rig.root.rotation.x = THREE.MathUtils.damp(b.rig.root.rotation.x, Math.PI * 0.48, 3.5, dt);
      b.rig.root.position.y = Math.max(-1.0, b.rig.root.position.y - dt * 0.8);
      b.rig.root.visible = b.deadTimer > 0;
      return;
    }

    const dx = this.px - b.x;
    const dz = this.pz - b.z;
    const dist = Math.hypot(dx, dz);

    // Trigger cinematic boss introduction when player crosses the northern fog gate
    if (!b.active && dist < 24) {
      this.startBossIntro();
      return;
    }
    if (!b.active) {
      b.rig.body.position.y = 1.65 * b.def.scale + Math.sin(this.elapsed * 1.4) * 0.06;
      return;
    }

    const otherBossesDefeated = this.save.defeatedBosses.filter((id) => id !== 'last_sovereign').length;
    const sovScale = b.def.id === 'last_sovereign' ? sovereignPowerScale(otherBossesDefeated, this.save.newGamePlus).bossDamageScale : 1 + this.save.newGamePlus * 0.25;
    const dmg = Math.round(b.def.damage * sovScale * (b.phase === 2 ? 1.18 : 1.0));
    b.cooldown = Math.max(0, b.cooldown - dt);

    if (b.state === 'stagger') {
      b.stateTimer -= dt;
      ringMat.opacity = 0;
      b.rig.body.rotation.x = -0.35;
      if (b.stateTimer <= 0) {
        b.rig.body.rotation.x = 0;
        b.state = 'chase';
      }
    } else if (b.state === 'windup') {
      b.stateTimer -= dt;
      const targetFacing = Math.atan2(dx, dz);
      b.facing += computeAngleDelta(b.facing, targetFacing) * Math.min(1, dt * 6);
      b.rig.rightArm.rotation.x = -2.1;
      ringMat.opacity = 0.28 + 0.4 * Math.sin(this.elapsed * 18);
      b.telegraphRing.scale.setScalar(b.attackPattern === 'nova' ? 1.5 : 1.0);
      if (b.stateTimer <= 0) {
        b.state = 'attack';
        b.stateTimer = 0.42;
        b.attackHitDone = false;
      }
    } else if (b.state === 'attack') {
      b.stateTimer -= dt;
      b.rig.rightArm.rotation.x = 0.7;
      ringMat.opacity = 0;
      if (!b.attackHitDone && b.stateTimer < 0.3) {
        b.attackHitDone = true;
        if (b.attackPattern === 'slam' || b.attackPattern === 'nova') {
          this.impactLife=.52;
          this.impactRing.material.color.set(b.def.emissiveColor);
          this.impactRing.position.set(b.x,.1,b.z);
          this.impactLight.position.set(b.x,1.1,b.z);this.impactLight.intensity=88;
          this.audio.playBossSlam();
          this.environmentPhysics?.burst(b.x,b.z,1.3,12);
          this.trauma = Math.min(1, this.trauma + 0.65);
          const rad = b.attackPattern === 'nova' ? 7.8 : 5.8;
          this.spawnBurst(b.x, 0.35, b.z, 36, 1.0, 0.52, 0.16, 9.2);
          if (dist <= rad) {
            this.damagePlayer(Math.round(dmg * 1.15), b.def.damageType, b.x, b.z, isBlocking, false);
          }
          // Phase 2 radial bolts!
          if (b.phase === 2) {
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2 + this.elapsed;
              this.spawnProjectile(
                b.x,
                1.4,
                b.z,
                Math.sin(a),
                Math.cos(a),
                11,
                false,
                Math.round(dmg * 0.7),
                b.def.emissiveColor,
                0.55
              );
            }
          }
        } else {
          this.audio.playSwing(true);
          if (dist <= 6.2) {
            const parried = this.damagePlayer(dmg, b.def.damageType, b.x, b.z, isBlocking, true);
            if (parried) {
              b.state = 'stagger';
              b.stateTimer = 2.0;
            }
          }
        }
      }
      if (b.stateTimer <= 0 && b.state === 'attack') {
        b.state = 'recover';
        b.stateTimer = b.phase === 2 ? 0.65 : 0.95;
        b.cooldown = b.phase === 2 ? 1.15 : 1.75;
      }
    } else if (b.state === 'recover') {
      b.stateTimer -= dt;
      b.rig.rightArm.rotation.x = THREE.MathUtils.damp(b.rig.rightArm.rotation.x, -0.2, 6, dt);
      if (b.stateTimer <= 0) b.state = 'chase';
    } else {
      ringMat.opacity = 0;
      const targetFacing = Math.atan2(dx, dz);
      b.facing += computeAngleDelta(b.facing, targetFacing) * Math.min(1, dt * 6);
      const spd = b.phase === 2 ? 5.6 : 4.2;
      if (dist > 4.6) {
        const len = Math.max(dist, 0.001);
        b.x += (dx / len) * spd * dt;
        b.z += (dz / len) * spd * dt;
        b.gaitPhase += dt * 6.0;
      }
      b.rig.leftLeg.rotation.x = Math.sin(b.gaitPhase) * 0.42;
      b.rig.rightLeg.rotation.x = -Math.sin(b.gaitPhase) * 0.42;
      b.rig.rightArm.rotation.x = THREE.MathUtils.damp(b.rig.rightArm.rotation.x, -0.2, 6, dt);
      if (dist <= 6.2 && b.cooldown <= 0) {
        b.state = 'windup';
        const r = Math.random();
        b.attackPattern = r < 0.45 ? 'sweep' : r < 0.8 ? 'slam' : 'nova';
        b.stateTimer = b.attackPattern === 'sweep' ? 0.62 : 0.88;
        this.audio.playTelegraph((-dx*Math.cos(this.camYaw)+dz*Math.sin(this.camYaw))/Math.max(1,dist),dist);
      }
    }

    const res = this.resolveCollisions(b.x, b.z, 1.45);
    b.x = res.x;
    b.z = res.z;
    poseForgedGait(b.rig,b.gaitPhase,b.state==='chase'&&dist>4.6?1:0,dt,b.state==='attack'||b.state==='windup');
    b.rig.root.position.set(b.x, 0, b.z);
    b.rig.root.rotation.y = b.facing;
    b.telegraphRing.position.set(b.x, 0.06, b.z);
  }

  private updateProjectiles(dt: number, isBlocking: boolean): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if(p.arrow){p.y-=dt*2.3*(3.2-p.life);}else p.mesh.rotation.y+=dt*8;

      let remove=p.life<=0||p.y<=.04||!!this.world?.obstacles.some(o=>Math.hypot(o.x-p.x,o.z-p.z)<o.radius);
      if (p.fromPlayer && !remove) {
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) < p.radius + 0.9) {
            this.damageEnemy(e, p.damage, 26, false);
            remove = true;
            break;
          }
        }
        if (!remove && this.boss && this.boss.state !== 'dead') {
          if (Math.hypot(this.boss.x - p.x, this.boss.z - p.z) < p.radius + 1.8) {
            this.damageBoss(p.damage, 28, false);
            remove = true;
          }
        }
      } else if (!p.fromPlayer && !remove) {
        if (Math.hypot(this.px - p.x, this.pz - p.z) < p.radius + 0.72) {
          this.damagePlayer(p.damage, 'arcane', p.x, p.z, isBlocking, false);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private getLockedTargetPos(): { x: number; y: number; z: number } | null {
    if (this.lockedEnemyId === 'boss') {
      if (this.boss && this.boss.state !== 'dead') {
        return { x: this.boss.x, y: 2.8, z: this.boss.z };
      }
      this.lockedEnemyId = null;
      return null;
    }
    if (typeof this.lockedEnemyId === 'number') {
      const e = this.enemies.find((it) => it.id === this.lockedEnemyId && it.state !== 'dead');
      if (e) return { x: e.x, y: 1.5, z: e.z };
      this.lockedEnemyId = null;
    }
    return null;
  }

  private updatePlayingCamera(dt: number): void {
    const lockPos = this.getLockedTargetPos();
    if (lockPos) {
      this.camYaw = Math.atan2(this.px - lockPos.x, this.pz - lockPos.z);
    }

    const fov=THREE.MathUtils.damp(this.camera.fov,this.settings.fov+(this.pSpeed>9?6:0)-(this.targetAim?16:this.finishingTime>0?10:0),7,dt);
    if(Math.abs(this.camera.fov-fov)>.001){this.camera.fov=fov;this.camera.updateProjectionMatrix();}
    const offset=lockPos?Math.min(1.41,this.camera.aspect*.84):Math.min(.71,this.camera.aspect*.46);
    const sideX=offset*Math.cos(this.camYaw),sideZ=-offset*Math.sin(this.camYaw);
    const desiredTargetX = lockPos ? THREE.MathUtils.lerp(this.px, lockPos.x, 0.35)+sideX*.29 : this.px+sideX;
    const desiredTargetY = lockPos ? THREE.MathUtils.lerp(1.75, lockPos.y, 0.35) : 1.82;
    const desiredTargetZ = lockPos ? THREE.MathUtils.lerp(this.pz, lockPos.z, 0.35)+sideZ*.29 : this.pz+sideZ;

    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const desiredCamX = this.px + Math.sin(this.camYaw) * horizDist;
    const desiredCamY = Math.max(1.3, 1.55 + Math.sin(this.camPitch) * this.camDist);
    const desiredCamZ = this.pz + Math.cos(this.camYaw) * horizDist;

    const k = 1 - Math.exp(-9.5 * dt);
    _v3B.set(desiredCamX+sideX, desiredCamY, desiredCamZ+sideZ);
    if(this.world?.biome.id!=='abyssal_coast'&&_v3B.z>-6)_v3B.x=THREE.MathUtils.clamp(_v3B.x,-14.45,14.45);
    _v3B.z=THREE.MathUtils.clamp(_v3B.z,-46,49);
    if(this.world){
      const dx=_v3B.x-this.px,dz=_v3B.z-this.pz;
      const d=Math.max(.001,Math.hypot(dx,dz));
      let free=d;
      for(const o of this.world.obstacles){
        const x=o.x-this.px,z=o.z-this.pz;
        const axis=(x*dx+z*dz)/d;
        const margin=o.radius+.22,perpSq=x*x+z*z-axis*axis;
        if(axis<=0||perpSq>margin*margin||axis>d+margin)continue;
        free=Math.min(free,Math.max(1.7,axis-Math.sqrt(margin*margin-perpSq)));
      }
      if(free<d){_v3B.x=this.px+dx*free/d;_v3B.z=this.pz+dz*free/d;_v3B.y+=.21*(d-free);}
    }
    this.camPosCurrent.lerp(_v3B, k);
    _v3A.set(desiredTargetX, desiredTargetY, desiredTargetZ);
    this.camTargetCurrent.lerp(_v3A, k);

    // Trauma squared decaying camera shake
    const shakeAmt = this.trauma * this.trauma * 0.45 * this.settings.cameraShake;
    const sx = (Math.random() * 2 - 1) * shakeAmt;
    const sy = (Math.random() * 2 - 1) * shakeAmt;

    this.camera.position.set(this.camPosCurrent.x + sx, this.camPosCurrent.y + sy, this.camPosCurrent.z);
    this.camera.lookAt(this.camTargetCurrent);
  }

  private emitHud(): void {
    const stats = this.getDerivedStats();
    const weapon = WEAPONS[this.save.equippedWeaponId] ?? WEAPONS.ashen_longsword;
    const spell = SPELLS[this.save.equippedSpellId] ?? SPELLS.soul_lance;
    const biome = BIOMES[this.save.currentBiome];

    const minimapEntities: MinimapEntity[] = [];
    if (this.world) {
      minimapEntities.push({ x: this.world.biome.bonfirePos.x, z: this.world.biome.bonfirePos.z, kind: 'bonfire' });
      for (const sh of this.world.shrines) {
        if (!sh.collected) minimapEntities.push({ x: sh.x, z: sh.z, kind: 'shrine' });
      }
    }
    for (const e of this.enemies) {
      if (e.state !== 'dead') minimapEntities.push({ x: e.x, z: e.z, kind: 'enemy' });
    }
    if (this.boss && this.boss.state !== 'dead') {
      minimapEntities.push({ x: this.boss.x, z: this.boss.z, kind: 'boss' });
    }

    let promptText: string | null = null;
    if (this.world) {
      if (Math.hypot(this.px - this.world.lyraPos.x, this.pz - this.world.lyraPos.z) < 3.6) {
        promptText = '[E] Speak with Lyra';
      } else if (Math.hypot(this.px - this.world.blacksmithPos.x, this.pz - this.world.blacksmithPos.z) < 3.6) {
        promptText = '[E] Speak with Forgotten Blacksmith';
      } else if (Math.hypot(this.px - this.world.biome.bonfirePos.x, this.pz - this.world.biome.bonfirePos.z) < 4.2) {
        promptText = '[E] Rest at Ashen Bonfire';
      } else {
        for (const sh of this.world.shrines) {
          if (!sh.collected && Math.hypot(this.px - sh.x, this.pz - sh.z) < 3.4) {
            promptText = '[E] Claim Relic Shrine';
            break;
          }
        }
      }
    }

    const activeQuest = this.save.quests.find((q) => !q.completed);
    const questObjective = activeQuest
      ? activeQuest.title
      : 'All seals reclaimed — Peace rests over Aethoria';

    const lockPos = this.getLockedTargetPos();
    const lockScreenPos = lockPos ? this.projectToScreen(lockPos.x, lockPos.y, lockPos.z) : null;

    this.callbacks.onHudUpdate({
      live:this.snapshotV6(),
      hp: Math.round(this.hp),
      maxHp: stats.maxHp,
      hpGhost: Math.round(this.hpGhost),
      stamina: Math.round(this.combatSM.stamina),
      maxStamina: stats.maxStamina,
      staminaGhost: Math.round(this.staminaGhost),
      mana: Math.round(this.mana),
      maxMana: stats.maxMana,
      flasks: this.flasks,
      maxFlasks: stats.maxFlasks,
      shards: this.save.shards,
      level: this.save.level,
      biomeId: biome.id,
      biomeName: biome.name,
      biomeSubtitle: biome.subtitle,
      weaponName: weapon.name,
      weaponLevel: this.save.weaponLevels[weapon.id] ?? 0,
      weaponKind: weapon.kind,
      spellName: spell.name,
      spellCooldown: Number(this.pSpellCooldown.toFixed(1)),
      spellManaCost: spell.manaCost,
      shieldBlocking: this.combatSM.state === 'block',
      lockedOn: lockPos !== null,
      lockScreenPos,
      bossActive: Boolean(this.boss?.active && this.boss.state !== 'dead' && this.mode === 'playing'),
      bossName: this.boss?.def.name ?? '',
      bossTitle: this.boss?.def.title ?? '',
      bossHp: Math.round(this.boss?.hp ?? 0),
      bossMaxHp: this.boss?.maxHp ?? 1,
      bossHpGhost: Math.round(this.bossHpGhost),
      bossPhase: this.boss?.phase ?? 1,
      bossStaggered: this.boss?.state === 'stagger',
      headingDeg: ((THREE.MathUtils.radToDeg(this.camYaw) % 360) + 360) % 360,
      playerX: this.px,
      playerZ: this.pz,
      minimapEntities,
      promptText:this.trial==='story'||this.trial==='explore'?promptText:null,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      bannerKind: this.bannerKind,
      bannerNonce: this.bannerNonce,
      callouts: this.opts.damage?[...this.callouts]:this.callouts.filter(c=>c.kind!=='damage'&&c.kind!=='crit'),
      comboStep: this.combatSM.comboStep,
      lowHpRatio: this.hp / Math.max(1, stats.maxHp),
      questObjective,
      introSceneIndex: this.introSceneIndex,
      bossIntroName: this.boss?.def.name ?? '',
      bossIntroTitle: this.boss?.def.title ?? '',
      activeDialogue: this.dialogue.active
        ? {
            id: this.dialogue.active.id,
            speaker: this.dialogue.active.speaker,
            speakerTitle: this.dialogue.active.speakerTitle,
            text: this.dialogue.active.text,
            nativeAudio: this.dialogue.active.nativeAudio,
            choices: this.dialogue.active.choices,
          }
        : null,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.resizeObserver.disconnect();
    window.removeEventListener('pointerdown',this.menuAudio);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onWindowBlur);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('wheel', this.onWheel);
    this.clearActors();
    this.environmentPhysics?.dispose();
    this.world?.dispose();
    this.echo?.dispose();releaseObject(this.storm);this.wanderer?.dispose();
    releaseObject(this.playerRig.root);
    if(this.art)disposeRealm(this.art);
    this.environment?.dispose();
    this.particleMesh.dispose();this.particleMesh.geometry.dispose();(this.particleMesh.material as THREE.Material).dispose();
    this.impactRing.material.dispose();this.impactRing.geometry.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
