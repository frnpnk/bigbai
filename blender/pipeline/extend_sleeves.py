# Extend short sleeve openings outward along the arm to cover jagged sleeve/underarm gaps.
# usage: blender -b -P extend_sleeves.py -- <in.blend> <out.blend> <garment> [dist]
import bpy, bmesh, sys
from mathutils import Vector
from collections import defaultdict

args=sys.argv[sys.argv.index('--')+1:]
in_path, out_path, gname = args[0], args[1], args[2]
dist=float(args[3]) if len(args)>3 else 0.045
bpy.ops.wm.open_mainfile(filepath=in_path)
g=bpy.data.objects[gname]
me=g.data
keys=[]
if me.shape_keys:
    for kb in me.shape_keys.key_blocks:
        keys.append((kb.name, [d.co.copy() for d in kb.data]))

bm=bmesh.new(); bm.from_mesh(me)
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table(); bm.verts.index_update()
adj=defaultdict(list)
for e in bm.edges:
    if e.is_boundary:
        a,b=e.verts
        adj[a.index].append(b.index); adj[b.index].append(a.index)
seen=set(); loops=[]
for v in list(adj):
    if v in seen: continue
    stack=[v]; comp=[]; seen.add(v)
    while stack:
        i=stack.pop(); comp.append(i)
        for j in adj[i]:
            if j not in seen:
                seen.add(j); stack.append(j)
    loops.append(comp)

sleeves=[]
for c in loops:
    xs=[bm.verts[i].co.x for i in c]
    zs=[bm.verts[i].co.z for i in c]
    if min(abs(x) for x in xs) > 0.18 and 1.05 < min(zs) and max(zs) < 1.32:
        sleeves.append(c)
print('SLEEVES', gname, [len(c) for c in sleeves])
n_old=len(me.vertices)
new_src=[]
for c in sleeves:
    cset=set(c)
    edges=[e for e in bm.edges if e.is_boundary and e.verts[0].index in cset and e.verts[1].index in cset]
    center=sum((bm.verts[i].co for i in c), Vector())/len(c)
    # arm direction: away from torso, mostly along x, slightly down
    direction=Vector((1 if center.x>0 else -1, 0, -0.35)).normalized()
    ret=bmesh.ops.extrude_edge_only(bm, edges=edges)
    new_verts=[gg for gg in ret['geom'] if isinstance(gg, bmesh.types.BMVert)]
    for v in new_verts:
        # nearest original sleeve vert
        bm.verts.ensure_lookup_table()
        src=min(c, key=lambda i:(bm.verts[i].co-v.co).length)
        v.co = bm.verts[src].co + direction*dist
        # slight outward from sleeve center in plane? keep
    bm.verts.index_update()
print('added', len(bm.verts)-n_old)
bm.to_mesh(me); bm.free(); me.update()

if keys:
    g.shape_key_clear()
    basis=keys[0][1]
    # map new verts to nearest old
    for name, coords in keys:
        kb=g.shape_key_add(name=name, from_mix=False)
        for i,co in enumerate(coords):
            kb.data[i].co=co
        for i in range(n_old, len(me.vertices)):
            co=me.vertices[i].co
            best=min(range(n_old), key=lambda k:(me.vertices[k].co-co).length)
            kb.data[i].co = co + (coords[best]-basis[best])
    for i,v in enumerate(me.vertices):
        v.co=me.shape_keys.key_blocks[0].data[i].co

# weights from nearest body
body=bpy.data.objects['body']
from mathutils.kdtree import KDTree
kd=KDTree(len(body.data.vertices))
for i,v in enumerate(body.data.vertices):
    kd.insert(v.co, i)
kd.balance()
for grp in body.vertex_groups:
    if g.vertex_groups.get(grp.name) is None:
        g.vertex_groups.new(name=grp.name)
for i in range(n_old, len(me.vertices)):
    _, src_i, _=kd.find(me.vertices[i].co)
    for gg in body.data.vertices[src_i].groups:
        g.vertex_groups[body.vertex_groups[gg.group].name].add([i], gg.weight, 'REPLACE')
for p in me.polygons:
    p.use_smooth=True
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print('SAVED', out_path)
