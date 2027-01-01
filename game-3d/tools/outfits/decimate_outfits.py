# Decimate body_fill and the added outfit meshes while keeping shape keys.
# Shape keys and skin weights are transferred from the original surface by
# barycentric interpolation, so morphs keep working after decimation.
# usage: blender -b -P decimate_outfits.py -- <style> <hm> <in_dir> <out_dir> <fill_tris> <garment_tris> [inflate]
import bpy, bmesh, sys, os
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
from mathutils import Vector

args = sys.argv[sys.argv.index('--')+1:]
style, hm, in_dir, out_dir = args[:4]
FILL_TRIS = int(args[4]); GARMENT_TRIS = int(args[5])
INFLATE = float(args[6]) if len(args) > 6 else 0.0
PROTECT = (len(args) > 7 and args[7] == 'protect')
os.makedirs(out_dir, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.join(in_dir, f'{hm}.blend'))

def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)

def decimate_obj(o, target):
    me = o.data
    cur = tri_count(me)
    if cur <= target:
        print('SLIM skip', o.name, cur)
        return
    keys = [k.name for k in me.shape_keys.key_blocks] if me.shape_keys else []
    src = {k: [me.shape_keys.key_blocks[k].data[i].co.copy() for i in range(len(me.vertices))] for k in keys}
    if not keys:
        src['Basis'] = [v.co.copy() for v in me.vertices]
    src_w = [{g.group: g.weight for g in v.groups} for v in me.vertices]
    # triangulated source for barycentric lookup
    bm = bmesh.new(); bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    for i, v in enumerate(bm.verts):
        v.co = src['Basis'][i]
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.faces.ensure_lookup_table()
    tris = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    bvh = BVHTree.FromPolygons(src['Basis'], tris, all_triangles=True)

    dup = o.copy(); dup.data = me.copy(); bpy.context.scene.collection.objects.link(dup)
    if dup.data.shape_keys:
        dup.shape_key_clear()
    # protect boundary (hem) vertices so hems keep their shape
    bm = bmesh.new(); bm.from_mesh(dup.data)
    bverts = [v.index for v in bm.verts if v.is_boundary]
    bm.free()
    vg = dup.vertex_groups.get('slim_boundary') or dup.vertex_groups.new(name='slim_boundary')
    if bverts:
        vg.add(bverts, 1.0, 'REPLACE')
    ratio = max(0.01, target / cur)
    mod = dup.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    if PROTECT and bverts:
        mod.vertex_group = 'slim_boundary'
        mod.invert_vertex_group = True
        mod.vertex_group_factor = 1000.0
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.modifier_apply(modifier=mod.name)
    dme = dup.data

    # map each new vertex to a source triangle
    mapped = []
    for v in dme.vertices:
        loc, n, idx, d = bvh.find_nearest(v.co)
        mapped.append((idx, loc if loc is not None else v.co.copy()))

    def interp(key, idx, loc):
        a, b, c = tris[idx]
        return barycentric_transform(loc, src['Basis'][a], src['Basis'][b], src['Basis'][c], src[key][a], src[key][b], src[key][c])

    # weights
    new_w = []
    for idx, loc in mapped:
        a, b, c = tris[idx]
        wa = barycentric_transform(loc, src['Basis'][a], src['Basis'][b], src['Basis'][c], Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        acc = {}
        for vi, w in zip((a, b, c), wa):
            for g, gw in src_w[vi].items():
                acc[g] = acc.get(g, 0.0) + gw * max(0.0, w)
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        s = sum(w for _, w in top) or 1.0
        new_w.append([(g, w / s) for g, w in top])

    # build shape keys on the decimated mesh
    basis_pos = [interp('Basis', idx, loc) for idx, loc in mapped]
    if keys:
        for k in keys:
            kb = dup.shape_key_add(name=k, from_mix=False)
            for i in range(len(dme.vertices)):
                kb.data[i].co = basis_pos[i] if k == 'Basis' else interp(k, mapped[i][0], mapped[i][1])
            kb.relative_key = dup.data.shape_keys.key_blocks['Basis']
        for i, v in enumerate(dme.vertices):
            v.co = basis_pos[i]
    else:
        for i, v in enumerate(dme.vertices):
            v.co = basis_pos[i]
    for v in dme.vertices:
        for g in list(v.groups):
            dup.vertex_groups[g.group].remove([v.index])
    for i, ws in enumerate(new_w):
        for g, w in ws:
            dup.vertex_groups[g].add([i], w, 'REPLACE')

    # optional outward inflate along new normals (garments only)
    if INFLATE and o.name.startswith('outfit_'):
        bm = bmesh.new(); bm.from_mesh(dme); bm.normal_update()
        nrm = [v.normal.copy() for v in bm.verts]; bm.free()
        if dme.shape_keys:
            for kb in dme.shape_keys.key_blocks:
                for i in range(len(dme.vertices)):
                    kb.data[i].co = kb.data[i].co + nrm[i] * INFLATE
            for i, v in enumerate(dme.vertices):
                v.co = dme.shape_keys.key_blocks[0].data[i].co
        else:
            for i, v in enumerate(dme.vertices):
                v.co = v.co + nrm[i] * INFLATE
    for p in dme.polygons:
        p.use_smooth = True

    # swap data into original object so names, parenting and modifiers stay
    for g in [g for g in dup.vertex_groups if g.name == 'slim_boundary']:
        dup.vertex_groups.remove(g)
    old = o.data
    name = old.name
    o.data = dme
    o.data.name = name
    bpy.data.objects.remove(dup, do_unlink=True)
    print('SLIM', hm, o.name, 'tris', cur, '->', tri_count(o.data), 'sk', [k.name for k in o.data.shape_keys.key_blocks] if o.data.shape_keys else None)

for o in list(bpy.data.objects):
    if o.type != 'MESH':
        continue
    if o.name == 'body_fill':
        decimate_obj(o, FILL_TRIS)
    elif o.name.startswith('outfit_') and o.name not in ('outfit_top', 'outfit_bottom'):
        decimate_obj(o, GARMENT_TRIS)

out = os.path.join(out_dir, f'{hm}.blend')
bpy.ops.wm.save_as_mainfile(filepath=out)
print('SLIM saved', out)
