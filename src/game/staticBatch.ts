import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Called only on original, explicitly static architecture groups. The
// world keeps separate collision data; animated actors, shrines, lamps,
// sprites, shader fog and all library scenery meshes are excluded.
export function batchStaticArchitecture(root:T.Group):T.Group{
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert();
  const byMaterial=new Map<T.Material,Map<string,T.Mesh[]>>();
  root.traverse(node=>{
    if(!(node instanceof T.Mesh)||node instanceof T.InstancedMesh||node instanceof T.SkinnedMesh||Array.isArray(node.material)||node.material.transparent||node.material instanceof T.ShaderMaterial||node.userData.libraryGeometry)return;
    const groups=byMaterial.get(node.material)??new Map<string,T.Mesh[]>();
    const key=[node.castShadow,node.receiveShadow,Object.keys(node.geometry.attributes).sort().join(',')].join('|');
    const list=groups.get(key)??[];list.push(node);groups.set(key,list);byMaterial.set(node.material,groups);
  });
  for(const [material,groups] of byMaterial){
    for(const list of groups.values()){
      if(list.length<2)continue;
      const elements=list.map(node=>{
        const geo=node.geometry.index?node.geometry.toNonIndexed():node.geometry.clone();
        geo.applyMatrix4(inverse.clone().multiply(node.matrixWorld));
        geo.clearGroups();return geo;
      });
      const merged=mergeGeometries(elements);elements.forEach(g=>g.dispose());
      if(!merged)continue;
      merged.computeBoundingBox();merged.computeBoundingSphere();
      const out=new T.Mesh(merged,material);
      out.castShadow=list[0].castShadow;out.receiveShadow=list[0].receiveShadow;
      out.name='original_static_architecture_batch';root.add(out);
      for(const node of list){node.removeFromParent();node.geometry.dispose();}
    }
  }
  return root;
}
