# Offset overlapping tops outward and bottoms slightly inward so decimated
# layers stop poking through each other, and recolour underwear/swimwear to
# saturated colours that contrast with skin.
# usage: blender -b -P finish_outfits.py -- <hm> <in.blend> <out.blend> [top_out] [bot_in]
import bpy, bmesh, sys, os

args = sys.argv[sys.argv.index('--')+1:]
hm, in_path, out_path = args[:3]
TOP = float(args[3]) if len(args) > 3 else 0.012
BOT = float(args[4]) if len(args) > 4 else 0.004

# linear-ish sRGB hex converted below
COLOURS = {
    'marco':  {'uw': '#1e3a8a', 'swim': '#b91c1c'},
    'devon':  {'uw': '#2563eb', 'swim': '#f59e0b'},
    'viktor': {'uw': '#b91c1c', 'swim': '#1d4ed8'},
    'elena':  {'uw': '#1e3a8a', 'uw_top': '#0f766e', 'swim': '#be185d'},
    'sora':   {'uw': '#111827', 'uw_top': '#7f1d1d', 'swim': '#1e3a8a'},
    'camila': {'uw': '#111111', 'uw_top': '#6d28d9', 'swim': '#b91c1c'},
}

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_rgba(h):
    h = h.lstrip('#')
    rgb = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    # Blender stores Base Color in linear space; diffuse_color is linear too.
    lin = [srgb_to_linear(c) for c in rgb]
    return (*lin, 1.0)

def paint(mat, hexcol):
    col = hex_rgba(hexcol)
    mat.diffuse_color = col
    if mat.use_nodes:
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            bsdf.inputs['Base Color'].default_value = col
            if 'Alpha' in bsdf.inputs:
                bsdf.inputs['Alpha'].default_value = 1.0
    mat.blend_method = 'OPAQUE' if hasattr(mat, 'blend_method') else mat.blend_method

def offset(name, dist):
    o = bpy.data.objects.get(name)
    if not o or o.type != 'MESH' or not dist:
        return
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
    nrm = [v.normal.copy() for v in bm.verts]
    bm.free()
    if me.shape_keys:
        for kb in me.shape_keys.key_blocks:
            for i in range(len(me.vertices)):
                kb.data[i].co = kb.data[i].co + nrm[i] * dist
        for i, v in enumerate(me.vertices):
            v.co = me.shape_keys.key_blocks[0].data[i].co
    else:
        for i, v in enumerate(me.vertices):
            v.co = v.co + nrm[i] * dist
    print('OFF', hm, name, dist)

bpy.ops.wm.open_mainfile(filepath=in_path)
for n in ['outfit_gym_top', 'outfit_pyjamas_top', 'outfit_underwear_top']:
    offset(n, TOP)
for n in ['outfit_gym_bottom', 'outfit_pyjamas_bottom', 'outfit_underwear_bottom']:
    offset(n, -BOT)

pal = COLOURS[hm]
assign = {
    'outfit_underwear_bottom': pal['uw'],
    'outfit_swimwear': pal['swim'],
}
if 'uw_top' in pal:
    assign['outfit_underwear_top'] = pal['uw_top']
for obj_name, hexcol in assign.items():
    o = bpy.data.objects.get(obj_name)
    if not o:
        continue
    for m in o.data.materials:
        if m:
            paint(m, hexcol)
            print('COL', hm, obj_name, m.name, hexcol)

os.makedirs(os.path.dirname(out_path), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print('SAVED', out_path)
