import * as T from 'three';

export function spiritWings(){
  const root=new T.Group();
  for(const side of [-1,1]){
    const wing=new T.Group();
    for(let i=0;i<10;i++){
      const t=i/9, x=side*(1.8-.96*t), y=1.46-2.2*t;
      const a=new T.Vector3(.09*side,.06,-.15), b=new T.Vector3(x*.52,y*.4+.36,-.46), c=new T.Vector3(x,y,-.95), d=new T.Vector3(x*.48,y*.36+.09,-.5);
      const g=new T.BufferGeometry().setFromPoints([a,b,c,d]);
      g.setIndex([0,1,3,1,2,3]);g.computeVertexNormals();
      const blade=new T.Mesh(g,new T.MeshBasicMaterial({color:i%3===0?0x82cfff:0xab70ff,side:T.DoubleSide,blending:T.AdditiveBlending,transparent:true,opacity:.54-t*.23,depthWrite:false}));
      wing.add(blade);
    }
    root.add(wing);
  }
  root.position.y=1.36;root.visible=false;
  return root;
}
export function stormBolt(){
  const group=new T.Group();
  for(let k=0;k<4;k++){
    const curve=new T.CatmullRomCurve3(Array.from({length:13},(_,n)=>new T.Vector3(Math.sin(n*45+k)*.32,n*.9,Math.cos(n*7+k)*.26)));
    const bolt=new T.Mesh(new T.TubeGeometry(curve,22,k===0?.07:.026,4,false),new T.MeshBasicMaterial({color:k===0?0xffffff:0x99bfff}));
    bolt.position.set(k===0?0:Math.sin(k*2)*3,0,k===0?0:Math.cos(k*2)*3);group.add(bolt);
  }
  group.visible=false;return group;
}

