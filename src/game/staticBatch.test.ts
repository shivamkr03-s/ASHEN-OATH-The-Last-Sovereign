import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {batchStaticArchitecture} from './staticBatch';
test('batching original static masonry preserves bounds, material and triangle count',()=>{
 const group=new T.Group();const m=new T.MeshStandardMaterial({color:0x776655});
 for(let i=0;i<9;i++){
  const mesh=new T.Mesh(new T.BoxGeometry(1,2,1),m);mesh.position.set(i*.8,i*.13,-i*.23);
  mesh.rotation.y=i*.21;mesh.castShadow=true;group.add(mesh);
 }
 const animated=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial());group.add(animated);
 const before=new T.Box3().setFromObject(group),triangles=9*12;
 batchStaticArchitecture(group);
 const after=new T.Box3().setFromObject(group),merged=group.children.find(o=>o.name==='original_static_architecture_batch') as T.Mesh;
 assert.ok(merged);assert.equal(merged.material,m);assert.equal(merged.geometry.attributes.position.count/3,triangles);
 assert.ok(group.children.includes(animated));assert.equal(group.children.length,2);
 assert.ok(before.min.distanceTo(after.min)<.1&&before.max.distanceTo(after.max)<.1);
});
