# Extend the hem of Sora underwear top down over the chest.
# on Sora underwear/swimwear by copying nearby body faces.
# usage: blender -b -P fix_sora_coverage.py -- <in.blend> <out.blend>
import bpy, bmesh, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from collections import defaultdict

in_path, out_path = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=in_path)
body = bpy.data.objects['body']
fill = bpy.data.objects.get('body_fill')

def record_keys(obj):
    keys=[]
    if obj.data.shape_keys:
        for kb in obj.data.shape_keys.key_blocks:
            keys.append((kb.name, [d.co.copy() for d in kb.data]))
    return keys

def restore_keys(obj, keys, n_old, src_of_new):
    # src_of_new: list mapping new vertex index -> source vertex index whose key delta is reused
    if not keys:
        return
    obj.shape_key_clear()
    basis = keys[0][1]
    for name, coords in keys:
        kb = obj.shape_key_add(name=name, from_mix=False)
        for i, co in enumerate(coords):
            kb.data[i].co = co
        for j, src in enumerate(src_of_new):
            delta = obj.data.vertices[n_old + j].co - obj.data.vertices[src].co
            # use basis delta of source relative? new vertex basis is current mesh
            src_delta = coords[src] - basis[src]
            kb.data[n_old + j].co = obj.data.vertices[n_old + j].co + src_delta
    for i, v in enumerate(obj.data.vertices):
        v.co = obj.data.shape_keys.key_blocks[0].data[i].co

def copy_weights(obj, indices):
    kd = KDTree(len(body.data.vertices))
    for i, v in enumerate(body.data.vertices):
        kd.insert(v.co, i)
    kd.balance()
    for g in body.vertex_groups:
        if obj.vertex_groups.get(g.name) is None:
            obj.vertex_groups.new(name=g.name)
    for i in indices:
        _, src_i, _ = kd.find(obj.data.vertices[i].co)
        for g in body.data.vertices[src_i].groups:
            obj.vertex_groups[body.vertex_groups[g.group].name].add([i], g.weight, 'REPLACE')

def boundary_loops(bm):
    bm.verts.ensure_lookup_table()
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
    return loops

def extend_hem(garment, target_z=1.035):
    keys = record_keys(garment)
    bm = bmesh.new(); bm.from_mesh(garment.data)
    bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
    loops = boundary_loops(bm)
    hem=None
    for c in loops:
        zs=[bm.verts[i].co.z for i in c]
        xs=[bm.verts[i].co.x for i in c]
        if 1.10 < min(zs) and max(zs) < 1.20 and min(xs) < -0.1 and max(xs) > 0.1:
            hem=c
    if hem is None:
        print('NO HEM', garment.name); bm.free(); return
    hem_set=set(hem)
    edges=[e for e in bm.edges if e.is_boundary and e.verts[0].index in hem_set and e.verts[1].index in hem_set]
    print('HEM', garment.name, 'verts', len(hem), 'edges', len(edges))
    n_old = len(garment.data.vertices)
    # two extrusion steps
    src_of_new=[]
    geom_edges=edges
    steps=2
    created_rings=[]
    for step in range(steps):
        ret = bmesh.ops.extrude_edge_only(bm, edges=geom_edges)
        new_verts=[g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]
        new_edges=[g for g in ret['geom'] if isinstance(g, bmesh.types.BMEdge) and g.is_boundary]
        created_rings.append(new_verts)
        geom_edges=new_edges
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    # map new verts to nearest original hem vert for shape key deltas
    hem_coords=[(i, bm.verts[i].co.copy()) for i in hem]
    # original indices are stable below n_old if extrude appends
    new_indices=[v.index for ring in created_rings for v in ring]
    print(' new verts', len(new_indices), 'index range', min(new_indices), max(new_indices), 'n_old', n_old)
    # move rings down
    for si, ring in enumerate(created_rings):
        t=(si+1)/steps
        for v in ring:
            # find source hem vertex: the one connected? use nearest hem
            src_i, src_co = min(hem_coords, key=lambda p: (p[1]-v.co).length if si==0 else (Vector((p[1].x, p[1].y, 0))-Vector((v.co.x, v.co.y, 0))).length)
            z = src_co.z + (target_z - src_co.z)*t
            # keep x,y of source, slight outward
            outward = Vector((src_co.x, src_co.y, 0))
            if outward.length > 1e-5:
                outward.normalize()
            v.co = Vector((src_co.x, src_co.y, z)) + outward*0.006*t
    bm.normal_update()
    bm.to_mesh(garment.data)
    bm.free()
    garment.data.update()
    # source mapping
    src_of_new=[]
    for i in range(n_old, len(garment.data.vertices)):
        co=garment.data.vertices[i].co
        src=min(hem, key=lambda h: (Vector((garment.data.vertices[h].co.x, garment.data.vertices[h].co.y, 0))-Vector((co.x, co.y, 0))).length)
        src_of_new.append(src)
    restore_keys(garment, keys, n_old, src_of_new)
    copy_weights(garment, range(n_old, len(garment.data.vertices)))
    for p in garment.data.polygons:
        p.use_smooth=True
    zs=[v.co.z for v in garment.data.vertices]
    print(' after z', round(min(zs),3), round(max(zs),3), 'faces', len(garment.data.polygons))

def bvh_of(obj):
    bm=bmesh.new(); bm.from_mesh(obj.data)
    t=BVHTree.FromBMesh(bm); bm.free(); return t

def patch_shoulders(garment):
    gt=bvh_of(garment)
    faces=[]
    for src in [body] + ([fill] if fill else []):
        for p in src.data.polygons:
            c=p.center
            if not (1.30 < c.z < 1.43):
                continue
            if abs(c.x) < 0.06 or abs(c.x) > 0.20:
                continue
            loc,n,idx,d=gt.find_nearest(c)
            if loc is None:
                continue
            if d > 0.006:
                faces.append((src, p.index))
    print('SHOULDER', garment.name, len(faces))
    if not faces:
        return
    keys=record_keys(garment)
    n_old=len(garment.data.vertices)
    bm_g=bmesh.new(); bm_g.from_mesh(garment.data)
    for src, fi in faces:
        p=src.data.polygons[fi]
        verts=[]
        for vi in p.vertices:
            co=src.data.vertices[vi].co.copy()
            n=src.data.vertices[vi].normal.copy()
            co = co + n*0.010
            verts.append(bm_g.verts.new(co))
        try:
            bm_g.faces.new(verts)
        except ValueError:
            pass
    bm_g.to_mesh(garment.data); bm_g.free(); garment.data.update()
    src_of_new=[]
    # delta from nearest old garment vertex
    for i in range(n_old, len(garment.data.vertices)):
        co=garment.data.vertices[i].co
        best=min(range(n_old), key=lambda k: (garment.data.vertices[k].co-co).length)
        src_of_new.append(best)
    restore_keys(garment, keys, n_old, src_of_new)
    copy_weights(garment, range(n_old, len(garment.data.vertices)))
    for p in garment.data.polygons:
        p.use_smooth=True

extend_hem(bpy.data.objects['outfit_underwear_top'])
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print('SAVED', out_path)
