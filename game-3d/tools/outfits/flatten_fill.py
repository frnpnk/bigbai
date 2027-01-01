# Smooth chest relief out of body_fill so it carries no anatomical detail.
# usage: blender -b -P flatten_fill.py -- <in.blend> <out.blend>
import bpy, bmesh, sys
from mathutils import Vector
in_path, out_path = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=in_path)
o = bpy.data.objects.get('body_fill')
me = o.data
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
zs = [v.co.z for v in bm.verts]
zmin, zmax = min(zs), max(zs)
h = zmax - zmin
# chest band relative to body height
lo, hi = 1.12, 1.36
region = {v.index for v in bm.verts if lo < v.co.z < hi and v.co.y < -0.01 and 0.02 < abs(v.co.x) < 0.17}
for _ in range(3):
    add=set()
    for i in region:
        for e in bm.verts[i].link_edges:
            add.add(e.other_vert(bm.verts[i]).index)
    region |= add
region = {i for i in region if lo-0.02 < bm.verts[i].co.z < hi+0.02 and bm.verts[i].co.y < 0.04 and abs(bm.verts[i].co.x) < 0.18}
region -= {v.index for v in bm.verts if v.is_boundary}
bm.free()
print('FLAT region', len(region), 'z', round(lo,3), round(hi,3))
keys = list(me.shape_keys.key_blocks) if me.shape_keys else [None]
for kb in keys:
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    if kb is not None:
        for i,v in enumerate(bm.verts):
            v.co = kb.data[i].co
    for _ in range(80):
        new={}
        for i in region:
            v=bm.verts[i]
            nb=[e.other_vert(v).co for e in v.link_edges]
            if nb:
                new[i]=v.co.lerp(sum(nb, Vector())/len(nb), 0.55)
        for i,p in new.items():
            bm.verts[i].co=p
    if kb is not None:
        for i in region:
            kb.data[i].co = bm.verts[i].co
    else:
        for i in region:
            me.vertices[i].co = bm.verts[i].co
    bm.free()
if me.shape_keys:
    for i,v in enumerate(me.vertices):
        v.co = me.shape_keys.key_blocks[0].data[i].co
me.update()
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print('SAVED', out_path)
