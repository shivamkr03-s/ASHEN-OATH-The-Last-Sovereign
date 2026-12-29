import type {Options,Act,Pos} from './mobile';
export type ButtonID=Act|'stick';
const bound=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export function buttons(width:number,height:number,opt:Options,editing=false){
  const u=Math.min(width/720,height/380,1.55);
  const w=width/u,h=height/u;
  const layout:Partial<Record<ButtonID,Pos>>={};
  function add(key:ButtonID,x:number,y:number,d=48){
    const o=opt.buttons[key];
    const size=(o?.size??1)*d*u*(key==='stick'?opt.stick:opt.size);
    const posX=o?width*o.x:((opt.left?w-x:x)*u);
    const posY=o?height*o.y:(h-y)*u;
    layout[key]={x:bound(posX,size/2+2,width-size/2-2),y:bound(posY,size/2+2,height-size/2-2),size,opacity:o?.opacity??opt.opacity};
  }
  const claw=opt.layout!=='Two fingers';
  add('stick',93,89,122);
  add('sprint',40,177,44);add('stealth',94,192,44);add('run',148,179,44);
  add('weapon',193,34,48);add('heal',189,96,48);
  add('light',w-94,95,78);
  add('heavy',w-35,146,53);add('dodge',w-36,40,56);
  add('block',claw?32:w-160,claw?h-106:136,52);
  add('parry',w-163,74,48);
  add('jump',w-100,28,44);add('dash',w-95,170,48);
  add('lock',w-35,208,45);
  add('spell',w/2-55,35,48);add('inferno',w/2,35,48);
  add('thunder',w/2+55,35,48);add('ultimate',w-221,46,56);
  add('wheel',238,39,39);
  add('use',w/2,100,47);
  add('finish',w-216,113,48);
  add('aim',opt.layout==='Four fingers'?w-117:w-147,opt.layout==='Four fingers'?h-92:197,44);
  if(!editing){
    const entries=Object.entries(layout);
    // Restore safe spacing after rotating or switching screen shape.
    for(let step=0;step<12;step++){
      let changed=false;
      for(const [id,p] of entries)for(const [other,q] of entries){
        if(id>=other)continue;
        const dx=p.x-q.x,dy=p.y-q.y,dist=Math.hypot(dx,dy);
        const need=(p.size+q.size)*.5+u;
        if(dist>=need-.1)continue;
        const k=opt.buttons[id]&&!opt.buttons[other]?1:(!opt.buttons[id]&&opt.buttons[other]?0:.5);
        const sx=(dist?dx/dist:1)*(need-dist),sy=(dist?dy/dist:0)*(need-dist);
        p.x=bound(p.x+sx*k,p.size/2+1,width-p.size/2-1);p.y=bound(p.y+sy*k,p.size/2+1,height-p.size/2-1);
        q.x=bound(q.x-sx*(1-k),q.size/2+1,width-q.size/2-1);q.y=bound(q.y-sy*(1-k),q.size/2+1,height-q.size/2-1);
        changed=true;
      }
      if(!changed)break;
    }
  }
  return layout;
}

