import bpy, bmesh, sys
args=sys.argv[sys.argv.index('--')+1:]
in_path, out_path = args[0], args[1]
amount = float(args[2]) if len(args)>2 else 0.02
bpy.ops.wm.open_mainfile(filepath=in_path)
g=bpy.data.objects['outfit_underwear_top']
me=g.data

def region(co):
    return 1.18 < co.z < 1.36 and 0.10 < abs(co.x) < 0.26

keys = me.shape_keys.key_blocks if me.shape_keys else None
basis = keys[0] if keys else None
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
    ax=abs(v.co.x)
    fx=1.0
    if ax<0.13: fx=(ax-0.10)/0.03
    if ax>0.23: fx=(0.26-ax)/0.03
    fz=1.0
    if v.co.z<1.21: fz=(v.co.z-1.18)/0.03
    if v.co.z>1.33: fz=(1.36-v.co.z)/0.03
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
print('MOVED', len(offsets))
bpy.ops.wm.save_as_mainfile(filepath=out_path)
