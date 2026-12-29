export const trials = {
  training:['Training Arena','Practise on a sparring knight with unlimited recovery.'],
  duel:['Duel','One knight. One life.'],
  survival:['Survival','Survive three waves without a refill.'],
  rush:['Boss Rush','Face the five guardians in succession.'],
  endless:['Endless','Fight increasingly strong waves for a personal best.'],
  explore:['Free Exploration','Roam the five realms without enemies.'],
} as const;
export type Trial = keyof typeof trials;
export type TrialMode = Trial | 'story';
export const arts = {
  dash: ['Phantom Dash', 0, 3],
  inferno: ['Inferno Slash', 20, 4],
  thunder: ['Thunder Breaker', 32, 7],
  frost: ['Frozen Eclipse', 26, 9],
  clone: ['Shadow Clone', 44, 22]
} as const;
export type Art = keyof typeof arts;
export const skills=Object.keys(arts) as Art[];
export type Act = Art | 'light'|'heavy'|'block'|'dodge'|'jump'|'parry'|'lock'|'spell'|'heal'|'mana'|'ultimate'|'use'|'sprint'|'run'|'stealth'|'weapon'|'wheel'|'finish'|'aim';
export type Pos={x:number;y:number;size:number;opacity:number};
export const defaults={
  layout:'Two fingers', touch:'Auto', left:false, sens:1, dead:.12, cameraX:1,cameraY:1, invert:false,
  assist:true, sprint:true, haptics:true, floating:true, gyro:false, recenter:false,
  difficulty:'Normal', showFPS:false, fps:60, scale:1, adaptive:true, battery:false, damage:true, bars:true, particles:1, cycle:true, shine:true, shadows:true,
  buttons:{} as Record<string,Pos>, size:1, opacity:.89, stick:1, tutorial:true
};
export type Options=typeof defaults;
export function analog(x:number,z:number,r:number,dead:number,sens:number){
  const len=Math.hypot(x,z);
  if (!len||len<=r*dead)return {x:0,z:0};
  const k=Math.min(1,(len/r-dead)/(1-dead)*sens)/len;
  return {x:x*k,z:z*k};
}
export function velocity(input:number,crouch:boolean,block:boolean,sprint:boolean,auto:boolean){
  if(!input)return 0;
  const amount=Math.min(1,input);
  if(crouch||block)return amount*(crouch?2.9:3.5);
  return sprint?11.8:amount>.90&&auto?11.8:Math.min(8.6,amount*9.6);
}
export const padKeys:Partial<Record<number,Act>>={0:'jump',1:'dodge',2:'light',3:'heavy',4:'block',5:'parry',6:'aim',7:'spell',10:'sprint',11:'lock',12:'heal',13:'weapon',14:'dash',15:'ultimate'};
export const desktop:Record<string,Act>={KeyV:'jump',KeyX:'dash',KeyZ:'stealth',KeyG:'sprint',KeyT:'run',KeyH:'mana',KeyU:'ultimate',KeyL:'weapon',KeyY:'aim',KeyN:'finish',Digit5:'inferno',Digit6:'thunder',Digit7:'frost',Digit8:'clone'};
export const skillLabels = ['Move with the left stick','Drag the view to aim','Lock on to the knight','Strike with your weapon','Hold and release Heavy','Dodge the next attack','Hold Guard','Time a parry','Cast a skill','Awaken your soul'];
export const lessonActions=['move','look','lock','light','heavy','dodge','block','parry','skill','ultimate'];
export type Live = {
  soul:number; charged:number; cds:Record<string,number>; sprint:boolean; stealth:boolean; run:boolean; aim:boolean; boost:number; manaPots:number;
  mode:TrialMode; wave:number; fps:number; goal:string; result:string; lesson:number; target:string; hp:number; finish:string; waveBest:number
};

