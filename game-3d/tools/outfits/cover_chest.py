# Add a slightly offset copy of the body's front chest faces to body_fill,
# then smooth that patch so the visible torso has no anatomical detail.
# usage: blender -b -P cover_chest.py -- <in.blend> <out.blend>
import bpy, bmesh, sys
from mathutils import Vector
in_path, out_path = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=in_path)
body = bpy.data.objects['body']
fill = bpy.data.objects['body_fill']

def chest_faces(obj):
    idx=[]
    for p in obj.data.polygons:
        c=p.center
        if 1.14 < c.z < 1.36 and c.y < -0.01 and abs(c.x) < 0.16:
            idx.append(p.index)
    return idx

# Build patch from body basis
bm = bmesh.new(); bm.from_mesh(body.data)
bm.faces.ensure_lookup_table()
keep=set(chest_faces(body))
dele=[f for f in bm.faces if f.index not in keep]
bmesh.ops.delete(bm, geom=dele, context='FACES')
loose=[v for v in bm.verts if not v.link_faces]
if loose:
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
patch = bpy.data.meshes.new('chest_patch')
bm.to_mesh(patch); bm.free()
print('PATCH faces', len(patch.polygons), 'verts', len(patch.vertices))

# offset outward along normals
bm=bmesh.new(); bm.from_mesh(patch); bm.normal_update()
for v in bm.verts:
    n=v.normal.copy()
    if n.y > 0:
        n=-n
    v.co = v.co + n*0.004
bm.to_mesh(patch); bm.free()

# smooth chest relief on patch
bm=bmesh.new(); bm.from_mesh(patch); bm.verts.ensure_lookup_table()
region={v.index for v in bm.verts if not v.is_boundary}
for _ in range(40):
    new={}
    for i in region:
        v=bm.verts[i]
        nb=[e.other_vert(v).co for e in v.link_edges]
        if nb:
            new[i]=v.co.lerp(sum(nb, Vector())/len(nb), 0.5)
    for i,p in new.items():
        bm.verts[i].co=p
bm.to_mesh(patch); bm.free()

# join patch into body_fill, preserving fill shape keys by adding matching keys if needed
# Use bmesh join
bm_fill=bmesh.new(); bm_fill.from_mesh(fill.data)
# shape keys on fill: record
fill_keys=[]
if fill.data.shape_keys:
    for kb in fill.data.shape_keys.key_blocks:
        fill_keys.append((kb.name, [d.co.copy() for d in kb.data]))
bm_patch=bmesh.new(); bm_patch.from_mesh(patch)
# map patch verts
vert_map={}
for v in bm_patch.verts:
    nv=bm_fill.verts.new(v.co.copy())
    vert_map[v.index]=nv
bm_fill.verts.ensure_lookup_table()
for f in bm_patch.faces:
    try:
        bm_fill.faces.new([vert_map[v.index] for v in f.verts])
    except ValueError:
        pass
bm_patch.free()
bm_fill.to_mesh(fill.data)
bm_fill.free()
fill.data.update()

# rebuild shape keys: old verts keep old coords, new verts use basis (no morph difference)
if fill_keys:
    # remove existing keys then recreate
    fill.shape_key_clear()
    n_old=len(fill_keys[0][1])
    for name, coords in fill_keys:
        kb=fill.shape_key_add(name=name, from_mix=False)
        for i,co in enumerate(coords):
            kb.data[i].co=co
        for i in range(n_old, len(fill.data.vertices)):
            kb.data[i].co=fill.data.vertices[i].co
    for i,v in enumerate(fill.data.vertices):
        v.co=fill.data.shape_keys.key_blocks[0].data[i].co

# copy weights from nearest body vertex for new verts
from mathutils.kdtree import KDTree
kd=KDTree(len(body.data.vertices))
for i,v in enumerate(body.data.vertices):
    kd.insert(v.co, i)
kd.balance()
# ensure groups
for g in body.vertex_groups:
    if fill.vertex_groups.get(g.name) is None:
        fill.vertex_groups.new(name=g.name)
n_old=len(fill_keys[0][1]) if fill_keys else 0
for i in range(n_old, len(fill.data.vertices)):
    co=fill.data.vertices[i].co
    _, src_i, _=kd.find(co)
    for g in body.data.vertices[src_i].groups:
        name=body.vertex_groups[g.group].name
        fill.vertex_groups[name].add([i], g.weight, 'REPLACE')

for p in fill.data.polygons:
    p.use_smooth=True
    p.material_index=0
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print('SAVED', out_path, 'fill verts', len(fill.data.vertices))
