
import bpy, bmesh, sys, os, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--')+1:]
style, hm = args[0], args[1]
FEMALE = hm in ('elena', 'sora', 'camila')
SRC = f'/workspace/pixel-sprites/characters_{style}/{hm}.blend'
OUT_DIR = f'/workspace/outfits/blends_{style}'
os.makedirs(OUT_DIR, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=SRC)
rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
body = bpy.data.objects['body']

with bpy.data.libraries.load(f'/workspace/outfits/regen/{hm}.blend') as (src, dst):
    dst.objects = ['body_full']
fb = dst.objects[0]
bpy.context.scene.collection.objects.link(fb)
fb.parent = rig
for m in list(fb.modifiers):
    if m.type == 'ARMATURE':
        m.object = rig

# Drop clothing delete masks; delete helper geometry (verts outside the body group) keeping shape keys
for m in list(fb.modifiers):
    if m.type == 'MASK':
        fb.modifiers.remove(m)
_vg = fb.vertex_groups.get('body')
if _vg is not None:
    _helper = {g.index for g in fb.vertex_groups if g.name in ('HelperGeometry', 'JointCubes')}
    _keep = {v.index for v in fb.data.vertices if any(g.group == _vg.index and g.weight > 0.5 for g in v.groups) and not any(g.group in _helper and g.weight > 0.5 for g in v.groups)}
    bm = bmesh.new(); bm.from_mesh(fb.data)
    bm.verts.ensure_lookup_table()
    nb = [v for v in bm.verts if v.index not in _keep]
    if _keep and nb:
        bmesh.ops.delete(bm, geom=nb, context='VERTS')
    bm.to_mesh(fb.data)
    bm.free()
    fb.data.update()
print('OUTFIT full body verts', len(fb.data.vertices))

bones = rig.data.bones
def bz(name, end='head'):
    b = bones[name]
    return (b.head_local if end == 'head' else b.tail_local).z

Z_NECK = bz('neck_01')
Z_SHOULDER = bz('clavicle_l', 'tail')
Z_WAIST = bz('spine_01')
Z_CROTCH = bz('thigh_l') - 0.06
Z_KNEE = bz('calf_l')
Z_ANKLE = bz('foot_l') + 0.03
ARM_X = abs(bones['upperarm_l'].head_local.x)
print('OUTFIT landmarks', dict(neck=Z_NECK, shoulder=Z_SHOULDER, waist=Z_WAIST, crotch=Z_CROTCH, knee=Z_KNEE, ankle=Z_ANKLE, armx=ARM_X))

# ---------- smooth anatomical detail (featureless chest and pelvis) ----------
def smooth_region(obj, pred, rings, iterations, strength=0.65):
    bm = bmesh.new(); bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    region = {v.index for v in bm.verts if pred(v.co)}
    for _ in range(rings):
        add = set()
        for i in region:
            for e in bm.verts[i].link_edges:
                add.add(e.other_vert(bm.verts[i]).index)
        region |= add
    bm.free()
    if not region:
        return 0
    keys = list(obj.data.shape_keys.key_blocks) if obj.data.shape_keys else None
    targets = keys if keys else [None]
    for kb in targets:
        bm = bmesh.new(); bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        if kb is not None:
            for i, v in enumerate(bm.verts):
                v.co = kb.data[i].co
        for _ in range(iterations):
            newpos = {}
            for i in region:
                v = bm.verts[i]
                nb = [e.other_vert(v).co for e in v.link_edges]
                if nb:
                    avg = sum(nb, Vector()) / len(nb)
                    newpos[i] = v.co.lerp(avg, strength)
            for i, pp in newpos.items():
                bm.verts[i].co = pp
        if kb is not None:
            for i in region:
                kb.data[i].co = bm.verts[i].co
        else:
            for i in region:
                obj.data.vertices[i].co = bm.verts[i].co
        bm.free()
    if keys:
        for i, v in enumerate(obj.data.vertices):
            v.co = keys[0].data[i].co
    obj.data.update()
    return len(region)

chest_z = Z_SHOULDER - 0.06
n_chest = smooth_region(fb, lambda c: (chest_z - 0.13) < c.z < (chest_z + 0.09) and 0.025 < abs(c.x) < 0.17 and c.y < 0.02, 2, 45)
n_pelvis = smooth_region(fb, lambda c: (Z_CROTCH - 0.05) < c.z < (Z_CROTCH + 0.13) and abs(c.x) < 0.075 and c.y < 0.0, 2, 35)
print('OUTFIT smoothed chest', n_chest, 'pelvis', n_pelvis)

# ---------- helpers ----------
def skin_material():
    if style == 'realistic':
        m = bpy.data.materials.get(f'{hm}_skin')
        if m: return m
    return body.data.materials[0]

def hex_mat(name, hexcol):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    h = hexcol.lstrip('#')
    srgb = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    col = tuple(lin(c) for c in srgb) + (1.0,)
    bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf:
        bsdf.inputs['Base Color'].default_value = col
        bsdf.inputs['Roughness'].default_value = 0.85
    m.diffuse_color = col
    return m

PALETTE = {
    'marco':  {'uw': '#3b4a6b', 'swim': '#1d4ed8', 'gym_top': '#2563eb', 'gym_bot': '#1f2937', 'pj_top': '#64748b', 'pj_bot': '#4b5a80'},
    'devon':  {'uw': '#4b5563', 'swim': '#0f766e', 'gym_top': '#16a34a', 'gym_bot': '#374151', 'pj_top': '#6b7280', 'pj_bot': '#3f4654'},
    'viktor': {'uw': '#374151', 'swim': '#14532d', 'gym_top': '#2563eb', 'gym_bot': '#111827', 'pj_top': '#4d7c6f', 'pj_bot': '#34574d'},
    'elena':  {'uw': '#d8c3c8', 'uw_top': '#c9b6d6', 'swim': '#be185d', 'gym_top': '#f9a8d4', 'gym_bot': '#374151', 'pj_top': '#fbcfe8', 'pj_bot': '#f9a8d4'},
    'sora':   {'uw': '#cbd5e1', 'uw_top': '#94a3b8', 'swim': '#0369a1', 'gym_top': '#a5f3fc', 'gym_bot': '#1e293b', 'pj_top': '#bae6fd', 'pj_bot': '#7dd3fc'},
    'camila': {'uw': '#5b8def', 'uw_top': '#3b6fd8', 'swim': '#0e7490', 'gym_top': '#facc15', 'gym_bot': '#292524', 'pj_top': '#7c3aed', 'pj_bot': '#6d28d9'},
}
PAL = PALETTE[hm]

arm_groups = [g.index for g in fb.vertex_groups if g.name.split('_')[0] in ('upperarm', 'lowerarm', 'hand') or g.name.split('_')[0] in ('index', 'middle', 'pinky', 'ring', 'thumb')]
def arm_weight(v):
    return sum(g.weight for g in v.groups if g.group in arm_groups)

def face_center(mesh, poly):
    return poly.center

CUTS = {}

def make_piece(name, keep_fn, offset, mat, thickness=0.004):
    obj = fb.copy()
    obj.data = fb.data.copy()
    obj.name = name
    bpy.context.scene.collection.objects.link(obj)
    me = obj.data
    # straight horizontal hems: cut the surface at each hem height (shape keys are interpolated)
    for zc in CUTS.get(name, []):
        bm = bmesh.new(); bm.from_mesh(me)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=(0, 0, zc), plane_no=(0, 0, 1))
        bm.to_mesh(me)
        bm.free()
        me.update()
    # decide kept faces on basis coordinates
    bm = bmesh.new(); bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    dele = []
    for f in bm.faces:
        c = f.calc_center_median()
        aw = sum(arm_weight(me.vertices[v.index]) for v in f.verts) / len(f.verts)
        if not keep_fn(c, aw, f):
            dele.append(f)
    bmesh.ops.delete(bm, geom=dele, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    me.update()
    # offset along normals for basis and shape keys
    bm = bmesh.new(); bm.from_mesh(me)
    bm.normal_update()
    normals = [v.normal.copy() for v in bm.verts]
    bm.free()
    if me.shape_keys:
        for kb in me.shape_keys.key_blocks:
            for i in range(len(me.vertices)):
                kb.data[i].co = kb.data[i].co + normals[i] * offset
        for i, v in enumerate(me.vertices):
            v.co = me.shape_keys.key_blocks['Basis'].data[i].co
    else:
        for i, v in enumerate(me.vertices):
            v.co = v.co + normals[i] * offset
    me.update()
    # solidify for opaque thickness (after shape keys; solidify duplicates verts -> apply before keys? )
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
        p.use_smooth = True
    obj.parent = rig
    for m in obj.modifiers:
        if m.type == 'ARMATURE':
            m.object = rig
    return obj

def solidify(obj, thickness):
    # Solidify must keep shape keys; Blender solidify supports shape keys.
    mod = obj.modifiers.new('Solidify', 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = -1.0  # inward from outer surface
    mod.use_rim = True
    bpy.context.view_layer.objects.active = obj
    # move solidify before armature
    try:
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    except Exception:
        pass
    bpy.ops.object.modifier_apply(modifier=mod.name)

# region predicates
ARM_CUTOFF = {'none': 9.0, 'short': 0.0, 'long': 0.0}
SLEEVE = {'mode': 'none'}

def is_arm(aw, c=None):
    """True when a face belongs to the bare arm for the current sleeve mode."""
    if c is None:
        return aw > 0.45
    mode = SLEEVE['mode']
    if mode == 'long':
        return False
    if abs(c.x) <= ARM_X + 0.075:
        return False
    if mode == 'short':
        # short sleeves cover the upper arm down to about mid-bicep
        elbow_z = bones['lowerarm_l'].head_local.z
        shoulder_z = Z_SHOULDER
        mid = shoulder_z - 0.11
        return c.z < mid and abs(c.x) > ARM_X + 0.075
    return True

def torso_front_ok(c):
    return True

pieces = []
SLEEVE['mode'] = 'none'

# ---- body fill: full body faces not already present on the visible body ----
bm_body = bmesh.new(); bm_body.from_mesh(body.data)
bvh_body = BVHTree.FromBMesh(bm_body)
bm_body.free()
shoes = bpy.data.objects.get('shoes')
bvh_shoes = None
if shoes:
    bms = bmesh.new(); bms.from_mesh(shoes.data)
    bvh_shoes = BVHTree.FromBMesh(bms)
    bms.free()

fill_missing = set()
me_fb = fb.data
for p in me_fb.polygons:
    c = p.center
    loc, n, idx, d = bvh_body.find_nearest(c)
    if d is None or d > 0.006:
        # skip faces hidden inside shoes
        if bvh_shoes is not None:
            loc2, n2, idx2, d2 = bvh_shoes.find_nearest(c)
            if d2 is not None and d2 < 0.03 and (c - loc2).dot(n2) < 0.0:
                continue
        fill_missing.add(p.index)

def keep_fill(c, aw, f):
    return f.index in fill_missing

fill = make_piece('body_fill', keep_fill, 0.0015, skin_material())
pieces.append(fill)

CUTS.update({
    'outfit_underwear_top': [Z_NECK - 0.035, Z_SHOULDER - 0.20],
    'outfit_underwear_bottom': [Z_WAIST + 0.02, Z_CROTCH - (0.10 if FEMALE else 0.12)],
    'outfit_swimwear': ([Z_NECK - 0.035, Z_CROTCH - 0.07] if FEMALE else [Z_WAIST + 0.02, Z_KNEE + 0.07]),
    'outfit_gym_top': [Z_NECK - (0.02 if FEMALE else 0.03), Z_WAIST - (0.10 if FEMALE else 0.08)],
    'outfit_gym_bottom': [Z_WAIST + 0.01, Z_ANKLE if FEMALE else Z_KNEE + 0.05],
    'outfit_pyjamas_top': [Z_NECK - 0.015, Z_WAIST - 0.10],
    'outfit_pyjamas_bottom': [Z_WAIST + 0.01, Z_ANKLE],
})

# ---- outfits ----
def briefs(c, aw):
    # waist to upper thigh, full coverage
    return (not is_arm(aw, c)) and (Z_CROTCH - 0.10) <= c.z <= (Z_WAIST + 0.02) and abs(c.x) < ARM_X + 0.08

if FEMALE:
    def bra(c, aw):
        top = Z_NECK - 0.035
        bottom = Z_SHOULDER - 0.20
        if is_arm(aw, c):
            return False
        if c.z > top or c.z < bottom:
            return False
        # straps: above shoulder line only near strap x positions
        return True
    SLEEVE['mode'] = 'short'
    pieces.append(make_piece('outfit_underwear_top', lambda c, aw, f: bra(c, aw), 0.010, hex_mat(f'{hm}_uw_top', PAL['uw_top'])))
    pieces.append(make_piece('outfit_underwear_bottom', lambda c, aw, f: briefs(c, aw), 0.010, hex_mat(f'{hm}_uw', PAL['uw'])))

    def onepiece(c, aw):
        if is_arm(aw, c):
            return False
        top = Z_NECK - 0.035
        bottom = Z_CROTCH - 0.07
        if c.z > top or c.z < bottom:
            return False
        return True
    SLEEVE['mode'] = 'short'
    pieces.append(make_piece('outfit_swimwear', lambda c, aw, f: onepiece(c, aw), 0.012, hex_mat(f'{hm}_swim', PAL['swim'])))

    def tee(c, aw):
        bottom = Z_WAIST - 0.10
        if c.z < bottom or c.z > Z_NECK - 0.02:
            return False
        return not is_arm(aw, c)
    def leggings(c, aw):
        return (not is_arm(aw, c)) and Z_ANKLE <= c.z <= Z_WAIST + 0.01 and abs(c.x) < ARM_X + 0.1
    SLEEVE['mode'] = 'short'
    SLEEVE['mode'] = 'short'
    pieces.append(make_piece('outfit_gym_top', lambda c, aw, f: tee(c, aw), 0.016, hex_mat(f'{hm}_gym_top', PAL['gym_top'])))
    pieces.append(make_piece('outfit_gym_bottom', lambda c, aw, f: leggings(c, aw), 0.012, hex_mat(f'{hm}_gym_bot', PAL['gym_bot'])))
else:
    def boxers(c, aw):
        return (not is_arm(aw, c)) and (Z_CROTCH - 0.12) <= c.z <= (Z_WAIST + 0.02) and abs(c.x) < ARM_X + 0.08
    pieces.append(make_piece('outfit_underwear_bottom', lambda c, aw, f: boxers(c, aw), 0.011, hex_mat(f'{hm}_uw', PAL['uw'])))
    def swimshorts(c, aw):
        return (not is_arm(aw, c)) and (Z_KNEE + 0.07) <= c.z <= (Z_WAIST + 0.02) and abs(c.x) < ARM_X + 0.1
    pieces.append(make_piece('outfit_swimwear', lambda c, aw, f: swimshorts(c, aw), 0.014, hex_mat(f'{hm}_swim', PAL['swim'])))
    def tank(c, aw):
        if is_arm(aw, c):
            return False
        if c.z < Z_WAIST - 0.08:
            return False
        if c.z > Z_NECK - 0.03:
            return False
        return True
    def gymshorts(c, aw):
        return (not is_arm(aw, c)) and (Z_KNEE + 0.05) <= c.z <= (Z_WAIST + 0.01) and abs(c.x) < ARM_X + 0.1
    SLEEVE['mode'] = 'short'
    pieces.append(make_piece('outfit_gym_top', lambda c, aw, f: tank(c, aw), 0.014, hex_mat(f'{hm}_gym_top', PAL['gym_top'])))
    pieces.append(make_piece('outfit_gym_bottom', lambda c, aw, f: gymshorts(c, aw), 0.013, hex_mat(f'{hm}_gym_bot', PAL['gym_bot'])))

def pj_top(c, aw):
    if c.z < Z_WAIST - 0.10 or c.z > Z_NECK - 0.015:
        return False
    if is_arm(aw, c):
        return False
    if abs(c.x) > abs(bones['hand_l'].head_local.x) - 0.01:
        return False
    return True
def pj_bottom(c, aw):
    return (not is_arm(aw, c)) and Z_ANKLE <= c.z <= Z_WAIST + 0.01 and abs(c.x) < ARM_X + 0.1
SLEEVE['mode'] = 'long'
pieces.append(make_piece('outfit_pyjamas_top', lambda c, aw, f: pj_top(c, aw), 0.020, hex_mat(f'{hm}_pj_top', PAL['pj_top'])))
pieces.append(make_piece('outfit_pyjamas_bottom', lambda c, aw, f: pj_bottom(c, aw), 0.016, hex_mat(f'{hm}_pj_bot', PAL['pj_bot'])))

for p in pieces:
    tris = sum(len(f.vertices) - 2 for f in p.data.polygons)
    print('OUTFIT piece', p.name, 'verts', len(p.data.vertices), 'tris', tris, 'sk', [k.name for k in p.data.shape_keys.key_blocks] if p.data.shape_keys else None)

# PS1: map body_fill UVs to skin atlas region
if style == 'ps1':
    me = fill.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active
    zs = [v.co.z for v in fb.data.vertices]
    z0, z1 = min(zs), max(zs)
    for poly in me.polygons:
        for li in poly.loop_indices:
            wp = me.vertices[me.loops[li].vertex_index].co
            u = 0.52 + max(0.0, min(1.0, (wp.x + 0.35) / 0.70)) * 0.21
            v = 0.52 + max(0.0, min(1.0, (wp.z - z0) / max(0.1, z1 - z0))) * 0.45
            uv.data[li].uv = (u, v)

# remove body_full source
bpy.data.objects.remove(fb, do_unlink=True)

# limit weights
for obj in pieces:
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.mode_set(mode='OBJECT')

out = os.path.join(OUT_DIR, f'{hm}.blend')
bpy.ops.wm.save_as_mainfile(filepath=out)
print('OUTFIT saved', out)
