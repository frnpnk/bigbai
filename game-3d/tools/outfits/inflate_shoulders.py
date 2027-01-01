# Push Sora swimwear shoulder vertices outward where skin pokes through.
# usage: blender -b -P inflate_shoulders.py -- <in.blend> <out.blend> [amount]
import bpy, bmesh, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args=sys.argv[sys.argv.index('--')+1:]
in_path, out_path = args[0], args[1]
amount = float(args[2]) if len(args)>2 else 0.022
bpy.ops.wm.open_mainfile(filepath=in_path)
g=bpy.data.objects['outfit_swimwear']
me=g.data

def region(co):
    return 1.20 < co.z < 1.34 and 0.09 < abs(co.x) < 0.22

# move basis and every shape key by same offset so deltas stay
keys = me.shape_keys.key_blocks if me.shape_keys else None
basis = keys[0] if keys else None
n=0
# compute normals from basis
bm=bmesh.new(); bm.from_mesh(me)
if basis:
    for i,v in enumerate(bm.verts):
        v.co = basis.data[i].co
bm.normal_update()
offsets={}
for v in bm.verts:
    if not region(v.co):
        continue
    nrm=v.normal.copy()
    if nrm.length<1e-6:
        continue
    nrm.normalize()
    # fade near edges of region
    ax=abs(v.co.x)
    fx=1.0
    if ax<0.11: fx=(ax-0.09)/0.02
    if ax>0.20: fx=(0.22-ax)/0.02
    fz=1.0
    if v.co.z<1.23: fz=(v.co.z-1.20)/0.03
    if v.co.z>1.32: fz=(1.34-v.co.z)/0.02
    f=max(0.0, min(1.0, fx, fz))
    if f<=0: continue
    offsets[v.index]=nrm*(amount*f)
bm.free()
if keys:
    for kb in keys:
        for i,off in offsets.items():
            kb.data[i].co = kb.data[i].co + off
    for i,v in enumerate(me.vertices):
        v.co = keys[0].data[i].co
else:
    for i,off in offsets.items():
        me.vertices[i].co += off
me.update()
print('MOVED', len(offsets), 'amount', amount)
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print('SAVED', out_path)
