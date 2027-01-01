
import bpy, bmesh, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
args=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
out=args[1]
MARGIN=0.006

def bvh_of(obj):
    bm=bmesh.new(); bm.from_mesh(obj.data)
    t=BVHTree.FromBMesh(bm); bm.free()
    return t

bodies=[bpy.data.objects[n] for n in ('body','body_fill') if n in bpy.data.objects]
bvhs=[bvh_of(b) for b in bodies]

def flatten(o):
    keys=list(o.data.shape_keys.key_blocks) if o.data.shape_keys else [None]
    bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    region={v.index for v in bm.verts if 1.12 < v.co.z < 1.27 and 0.045 < abs(v.co.x) < 0.15 and v.co.y < -0.04}
    for _ in range(2):
        add=set()
        for i in region:
            for e in bm.verts[i].link_edges:
                add.add(e.other_vert(bm.verts[i]).index)
        region |= add
    region -= {v.index for v in bm.verts if v.is_boundary}
    bm.free()
    if not region:
        return
    for kb in keys:
        bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
        if kb is not None:
            for i,v in enumerate(bm.verts):
                v.co = kb.data[i].co
        for _ in range(60):
            new={}
            for i in region:
                v=bm.verts[i]
                nb=[e.other_vert(v).co for e in v.link_edges]
                if nb:
                    new[i]=v.co.lerp(sum(nb, Vector())/len(nb), 0.6)
            for i,p in new.items():
                bm.verts[i].co=p
        if kb is not None:
            for i in region:
                kb.data[i].co = bm.verts[i].co
        else:
            for i in region:
                o.data.vertices[i].co = bm.verts[i].co
        bm.free()
    if o.data.shape_keys:
        for i,v in enumerate(o.data.vertices):
            v.co = o.data.shape_keys.key_blocks[0].data[i].co
    o.data.update()

def push_out(o):
    me=o.data
    keys=list(me.shape_keys.key_blocks) if me.shape_keys else None
    n=len(me.vertices)
    # normals from basis
    bm=bmesh.new(); bm.from_mesh(me); bm.normal_update()
    normals=[v.normal.copy() for v in bm.verts]
    bm.free()
    moved=0
    layers = keys if keys else [None]
    for kb in layers:
        coords=[(kb.data[i].co.copy() if kb is not None else me.vertices[i].co.copy()) for i in range(n)]
        for i in range(n):
            p=coords[i]
            need=0.0
            for bvh in bvhs:
                loc, nor, idx, d = bvh.find_nearest(p)
                if loc is None:
                    continue
                signed=(p-loc).dot(nor)
                if signed < MARGIN and d < 0.08:
                    need=max(need, MARGIN-signed)
            if need>0:
                # push along vertex normal, but if normal points inward relative to body, flip
                direction=normals[i].copy()
                loc, nor, idx, d = bvhs[0].find_nearest(p)
                if nor is not None and direction.dot(nor) < 0:
                    direction = -direction
                coords[i]=p + direction*need
                moved+=1
        if kb is not None:
            for i in range(n):
                kb.data[i].co = coords[i]
        else:
            for i in range(n):
                me.vertices[i].co = coords[i]
    if keys:
        for i,v in enumerate(me.vertices):
            v.co = keys[0].data[i].co
    me.update()
    return moved

for o in bpy.data.objects:
    if o.type!='MESH':
        continue
    if o.name=='body_fill' or (o.name.startswith('outfit_') and o.name not in ('outfit_top','outfit_bottom')):
        flatten(o)
    if o.name.startswith('outfit_') and o.name not in ('outfit_top','outfit_bottom'):
        print('PUSH', o.name, push_out(o))
bpy.ops.wm.save_as_mainfile(filepath=out)
print('SAVED', out)
