"""Original Ashen Oath helmet sculpt, generated entirely from authored curves.
Run: blender -b -t 2 --python tools/forge_helm.py -- public/assets/forged/oath-helm.glb
No purchased, traced or extracted model assets; metres, +Z front in exported glTF.
"""
import bpy, math, sys, os
from mathutils import Vector
from math import sin, cos, pi
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
# Author in game Y-up coordinates, convert to Blender Z-up.
def b(v):return (v[0],-v[2],v[1])
def material(name,rgba,metal,rough):
 m=bpy.data.materials.new(name);m.diffuse_color=(*rgba,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*rgba,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
steel=material('oath_plate_steel',(.34,.37,.42),.74,.43)
edge=material('oath_edge_steel',(.60,.62,.64),.78,.34)
brass=material('oath_antique_brass',(.46,.27,.09),.64,.47)
dark=material('oath_recess',(.027,.023,.025),.12,.84)
# Lathe profile with angular deformation forms the long nape, human skull
# dome, and sweeps gradually into the brow instead of a symmetric sphere.
def shell(name,profile,mat,segments=64,thick=.004):
 verts=[];faces=[]
 for rx,y,rz,offset in profile:
  for i in range(segments):
   a=i/segments*2*pi
   front=max(0,cos(a));rear=max(0,-cos(a))
   flute=1+.027*cos(4*a) + .018*cos(8*a)
   verts.append(b((rx*sin(a)*flute,y-.025*rear*(1-max(0,y)/.23),offset+rz*cos(a)*flute)))
 for j in range(len(profile)-1):
  for i in range(segments):
   t=j*segments+i;n=j*segments+(i+1)%segments
   faces.append((t,n,n+segments,t+segments))
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
 obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj);obj.data.materials.append(mat)
 for p in mesh.polygons:p.use_smooth=True
 uv=mesh.uv_layers.new(name='UVMap')
 for poly in mesh.polygons:
  # wrap each radial strip in continuous coordinates at the seam
  indices=[mesh.loops[i].vertex_index for i in poly.loop_indices]
  rings=[v%segments for v in indices]; seam=0 in rings and segments-1 in rings
  for i in poly.loop_indices:
   v=mesh.loops[i].vertex_index;c=v%segments
   uv.data[i].uv=(1.0 if seam and c==0 else c/segments, (v//segments)/(len(profile)-1))
 bpy.context.view_layer.objects.active=obj;obj.select_set(True)
 # Set outward normals and give the open lower rim physical thickness.
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
 if thick:
  solid=obj.modifiers.new('plate thickness','SOLIDIFY');solid.thickness=thick;solid.offset=-1
  bpy.ops.object.modifier_apply(modifier=solid.name)
 obj.select_set(False)
 return obj
shell('crown_shell',[(.116,-.12,.106,-.016),(.14,-.082,.151,-.018),(.151,-.015,.161,-.006),(.158,.041,.173,.004),(.15,.098,.162,-.004),(.126,.151,.136,-.008),(.086,.191,.089,-.006),(.036,.214,.037,-.006),(.001,.221,.001,-.006)],steel)
# Mask is shaped as a closed plate over the front of the helmet, with a broad
# dark eye slot between two independent shaped panels. Curved vertices, not boxes.
def plate(name,outline,mat,zbase=.178,bevel=.004):
 n=len(outline);pts=[]
 for x,y,z in outline:pts.append(b((x,y,zbase+z)))
 for x,y,z in outline:pts.append(b((x,y,zbase+z-.013)))
 faces=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]
 for i in range(n):faces.append((i,(i+1)%n,(i+1)%n+n,i+n))
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(pts,[],faces);mesh.update()
 obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj);obj.data.materials.append(mat)
 bpy.context.view_layer.objects.active=obj;obj.select_set(True)
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
 if bevel:
  be=obj.modifiers.new('forged edge bevel','BEVEL');be.width=bevel;be.segments=3
  bpy.ops.object.modifier_apply(modifier=be.name)
 normal=obj.modifiers.new('weighted normals','WEIGHTED_NORMAL');normal.keep_sharp=True
 bpy.ops.object.modifier_apply(modifier=normal.name)
 # UV unwrap with an orthogonal projection onto the face (game armour maps).
 uv=mesh.uv_layers.new(name='UVMap')
 for poly in mesh.polygons:
  for i in poly.loop_indices:
   v=mesh.vertices[mesh.loops[i].vertex_index].co
   uv.data[i].uv=((v.x+.17)/.34,(v.z+.15)/.37)
 obj.select_set(False);return obj
# Narrow slit and mask taper at jaw, nape armor covers beneath.
plate('visor_recess',[(-.13,.040,-.046),(-.084,.052,-.012),(0,.054,.005),(.084,.052,-.012),(.13,.040,-.046),(.115,.016,-.040),(0,.015,.005),(-.115,.016,-.040)],dark,.183,.002)
plate('forged_brow',[(-.133,.052,-.048),(-.105,.091,-.029),(0,.105,.01),(.105,.091,-.029),(.133,.052,-.048),(.070,.054,-.004),(0,.050,.009),(-.070,.054,-.004)],edge,.182)
plate('jaw_mask',[(-.128,.017,-.045),(-.076,.013,-.009),(0,.009,.013),(.076,.013,-.009),(.128,.017,-.045),(.12,-.050,-.055),(.079,-.104,-.042),(0,-.133,-.012),(-.079,-.104,-.042),(-.12,-.050,-.055)],steel,.188)
def tube(name,points,r,mat,res=3):
 c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.resolution_u=8;c.bevel_depth=r;c.bevel_resolution=res
 spl=c.splines.new('BEZIER');spl.bezier_points.add(len(points)-1)
 for p,v in zip(spl.bezier_points,points):
  p.co=b(v);p.handle_left_type='AUTO';p.handle_right_type='AUTO'
 ob=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(ob);ob.data.materials.append(mat)
 return ob
tube('crown_spine',[(0,.214,-.037),(0,.229,.006),(0,.209,.071),(0,.164,.139),(0,.109,.174)],.0055,edge)
for sign in [-1,1]:
 tube('cheek_engraving_'+str(sign),[(sign*.136,.038,.132),(sign*.115,-.018,.160),(sign*.092,-.067,.156),(sign*.065,-.097,.152)],.0032,brass,2)
 # Six recessed stamped breathing perforations represented by dark insets.
 for row in range(2):
  for col in range(3):
   x=sign*(.026+col*.022);y=-.031-row*.024
   z=.200-.35*abs(x)-row*.008
   plate('vent_%s_%d_%d'%(sign,row,col),[(x-.0045,y+.008,0),(x+.0045,y+.008,0),(x+.004,y-.008,0),(x-.004,y-.008,0)],dark,z,.001)
 for row in range(3):
  x=sign*(.127-row*.008);y=.004-row*.039
  bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=.007,location=b((x,y,.149-row*.008)))
  obj=bpy.context.object;obj.name='rivet_%s_%d'%(sign,row);obj.scale=(1,.72,1);obj.data.materials.append(brass);obj.select_set(False)
# Join by original material for four draw calls in browser; retain sculpted
# detail and UV seams. Conversion happens in Blender, not a licensed asset pack.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.convert(target='MESH')
for mat in [steel,edge,brass,dark]:
    objs=[o for o in bpy.context.collection.objects if o.type=='MESH' and mat.name in o.data.materials]
    if not objs: continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.ops.object.join()
    obj=bpy.context.object;obj.name=mat.name
    if not obj.data.uv_layers:
       uv=obj.data.uv_layers.new(name='UVMap')
       for poly in obj.data.polygons:
         for i in poly.loop_indices:
           v=obj.matrix_world@obj.data.vertices[obj.data.loops[i].vertex_index].co
           uv.data[i].uv=((v.x+.17)/.34,(v.z+.15)/.37)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.abspath(sys.argv[sys.argv.index('--')+1]),export_format='GLB',export_yup=True,export_apply=True)
print('Original ASHEN helm GLB exported')
