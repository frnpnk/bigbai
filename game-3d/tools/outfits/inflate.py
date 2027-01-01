
import bpy, bmesh, sys
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
extra=float(args[1]); out=args[2]
for o in bpy.data.objects:
    if o.type!='MESH':
        continue
    if o.name=='body_fill' or (o.name.startswith('outfit_') and o.name not in ('outfit_top','outfit_bottom')):
        # flatten chest detail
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
    if o.name.startswith('outfit_') and o.name not in ('outfit_top','outfit_bottom') and extra:
        me=o.data
        bm=bmesh.new(); bm.from_mesh(me); bm.normal_update()
        normals=[v.normal.copy() for v in bm.verts]
        bm.free()
        if me.shape_keys:
            for kb in me.shape_keys.key_blocks:
                for i in range(len(me.vertices)):
                    kb.data[i].co = kb.data[i].co + normals[i]*extra
            for i,v in enumerate(me.vertices):
                v.co = me.shape_keys.key_blocks[0].data[i].co
        else:
            for i,v in enumerate(me.vertices):
                v.co = v.co + normals[i]*extra
        me.update()
bpy.ops.wm.save_as_mainfile(filepath=out)
print('SAVED', out)
