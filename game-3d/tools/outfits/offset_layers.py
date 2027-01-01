import bpy, bmesh, sys, os
args=sys.argv[sys.argv.index('--')+1:]
in_path, out_path = args[0], args[1]
TOP=float(args[2]); BOT=float(args[3])
bpy.ops.wm.open_mainfile(filepath=in_path)
def offset(name, dist):
  o=bpy.data.objects.get(name)
  if not o: return
  me=o.data
  bm=bmesh.new(); bm.from_mesh(me); bm.normal_update()
  nrm=[v.normal.copy() for v in bm.verts]; bm.free()
  if me.shape_keys:
    for kb in me.shape_keys.key_blocks:
      for i in range(len(me.vertices)):
        kb.data[i].co = kb.data[i].co + nrm[i]*dist
    for i,v in enumerate(me.vertices):
      v.co = me.shape_keys.key_blocks[0].data[i].co
  else:
    for i,v in enumerate(me.vertices):
      v.co = v.co + nrm[i]*dist
  print('OFF', name, dist)
for n in ['outfit_gym_top','outfit_pyjamas_top','outfit_underwear_top']:
  offset(n, TOP)
for n in ['outfit_gym_bottom','outfit_pyjamas_bottom','outfit_underwear_bottom']:
  offset(n, -BOT)
os.makedirs(os.path.dirname(out_path), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=out_path)
