# Bake per-outfit coverage masks into the body and body_fill of exported GLBs.
# The game uses these masks to push skin underneath garments back in depth,
# so skin cannot show through at sleeves, shoulders and hems.
# usage: blender -b -P tools/bake_outfit_coverage.py -- <in_dir> <out_dir> [ids...]
import bpy, sys, os, json, struct, re
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
in_dir, out_dir = args[:2]
ids = args[2:] or ['marco', 'elena', 'devon', 'sora', 'camila', 'viktor']
os.makedirs(out_dir, exist_ok=True)

# Channels: underwear, swimwear, gym, pyjamas. Two slots: upper and lower.
SLOTS = [
    ['outfit_underwear_top', 'outfit_swimwear', 'outfit_gym_top', 'outfit_pyjamas_top'],
    ['outfit_underwear_bottom', None, 'outfit_gym_bottom', 'outfit_pyjamas_bottom'],
]
RANGE = 0.08
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def read_glb(path):
    b = open(path, 'rb').read()
    n = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20+n])
    off = 20+n
    bn = struct.unpack_from('<I', b, off)[0]
    return j, bytearray(b[off+8:off+8+bn])

def accessor(j, data, i):
    a = j['accessors'][i]
    if 'bufferView' not in a:
        return np.zeros((a['count'], NC[a['type']]), dtype=np.float32)
    v = j['bufferViews'][a['bufferView']]
    dt = np.dtype(CT[a['componentType']])
    nc = NC[a['type']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride', dt.itemsize * nc)
    return np.ndarray((a['count'], nc), dtype=dt, buffer=data, offset=start, strides=(stride, dt.itemsize)).copy()

def geometry(j, data, node):
    pos, nor, tris = [], [], []
    count = 0
    for pr in j['meshes'][node['mesh']]['primitives']:
        p = accessor(j, data, pr['attributes']['POSITION']).astype(np.float64)
        n = accessor(j, data, pr['attributes']['NORMAL']).astype(np.float64)
        idx = accessor(j, data, pr['indices']).reshape(-1, 3).astype(np.int64)
        pos.append(p); nor.append(n); tris.append(idx + count)
        count += len(p)
    return np.concatenate(pos), np.concatenate(nor), np.concatenate(tris)

def garment_info(j, data, node):
    p, n, tris = geometry(j, data, node)
    # Weld split vertices so texture/normal seams are not treated as openings.
    weld = {}
    wid = []
    wp = []
    for v in p:
        key = tuple(np.round(v / 0.0002).astype(np.int64))
        if key not in weld:
            weld[key] = len(wp); wp.append(v)
        wid.append(weld[key])
    edges = {}
    edge_adj = {}
    for ti, t in enumerate(tris):
        w = [wid[k] for k in t]
        for a, b in ((w[0], w[1]), (w[1], w[2]), (w[2], w[0])):
            if a == b: continue
            e = (min(a, b), max(a, b))
            edges.setdefault(e, []).append(ti)
    boundary = [e for e, fs in edges.items() if len(fs) == 1]
    adj = {}
    for a, b in boundary:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    seen = set()
    components = []
    for a in adj:
        if a in seen: continue
        stack = [a]; seen.add(a); comp = []
        while stack:
            x = stack.pop(); comp.append(x)
            for y in adj[x]:
                if y not in seen:
                    seen.add(y); stack.append(y)
        cs = set(comp)
        pts = np.array([wp[x] for x in comp])
        ext = float(np.linalg.norm(pts.max(axis=0) - pts.min(axis=0)))
        ce = [e for e in boundary if e[0] in cs]
        components.append((ce, ext, pts.mean(axis=0)))
    kept = []
    for ce, ext, center in components:
        # Small holes and cracks are unintended; mask the skin behind them too.
        small = ext < 0.065
        if not small:
            kept.extend(ce)
    bvh = BVHTree.FromPolygons([Vector(v) for v in p], [tuple(int(k) for k in t) for t in tris], all_triangles=True)
    A = np.array([wp[a] for a, b in kept], dtype=np.float64).reshape(-1, 3)
    B = np.array([wp[b] for a, b in kept], dtype=np.float64).reshape(-1, 3)
    face_n = []
    for t in tris:
        fn = np.cross(p[t[1]]-p[t[0]], p[t[2]]-p[t[0]])
        ln = np.linalg.norm(fn)
        face_n.append(fn/ln if ln > 1e-12 else np.zeros(3))
    return dict(bvh=bvh, A=A, B=B, fn=np.array(face_n), p=p, tris=tris, n=n)

def segment_distances(points, A, B):
    if len(A) == 0:
        return np.full(len(points), 1.0), np.zeros(len(points), dtype=np.int64)
    AB = B-A
    den = np.maximum((AB*AB).sum(axis=1), 1e-12)
    result = np.empty(len(points))
    which = np.empty(len(points), dtype=np.int64)
    for s in range(0, len(points), 256):
        P = points[s:s+256, None, :]
        t = np.clip(((P-A[None])*AB[None]).sum(axis=2)/den[None], 0, 1)
        Q = A[None] + t[:, :, None]*AB[None]
        d = ((P-Q)**2).sum(axis=2)
        k = d.argmin(axis=1)
        which[s:s+256] = k
        result[s:s+256] = np.sqrt(d[np.arange(len(P)), k])
    return result, which

def coverage(p, n, g):
    count = len(p)
    vals = np.full(count, -RANGE, dtype=np.float64)
    qs = np.zeros((count, 3))
    ds = np.full(count, 100.0)
    fns = np.zeros((count, 3))
    for i in range(count):
        loc, normal, idx, dist = g['bvh'].find_nearest(Vector(p[i]), 0.10)
        if loc is not None:
            qs[i] = loc
            ds[i] = dist
            fns[i] = g['fn'][idx]
    ok = ds < 0.10
    if not ok.any():
        return vals
    inds = np.where(ok)[0]
    q = qs[inds]
    dq, _ = segment_distances(q, g['A'], g['B'])
    dp, _ = segment_distances(p[inds], g['A'], g['B'])
    nn = n[inds]
    align = np.abs((nn*fns[inds]).sum(axis=1))
    delta = p[inds]-q
    # Inside: nearest point lies within the garment surface.
    inside = dq > 0.0008
    # A nearby point can also lie directly behind/in front of an interior point.
    tangential = np.linalg.norm(delta - fns[inds]*(delta*fns[inds]).sum(axis=1)[:, None], axis=1)
    signed = np.where(inside, dq, -dp)
    valid = (align > 0.05) & (ds[inds] < 0.095)
    # Avoid colouring a limb from a garment on the opposite side.
    px = p[inds, 0]; qx = q[:, 0]
    valid &= ~((px*qx < 0) & (np.abs(px) > 0.08) & (np.abs(qx) > 0.08))
    signed = np.where(valid, signed, -RANGE)
    # Outside values should remain negative and reflect distance to the opening.
    vals[inds] = np.clip(signed, -RANGE, RANGE)
    return vals

for cid in ids:
    path = os.path.join(in_dir, cid + '.glb')
    j, data = read_glb(path)
    nodes = {}
    for nd in j['nodes']:
        if 'mesh' in nd:
            nodes[nd.get('name')] = nd
    print('===== COVERAGE', path)
    garments = {}
    slots = [list(SLOTS[0]), list(SLOTS[1])]
    # Slots are shared with CharacterManager3D: swimwear always uses slot 0.
    for si in range(2):
        for ch, name in enumerate(slots[si]):
            if name and name in nodes:
                garments[(si, ch)] = garment_info(j, data, nodes[name])

    for bodyname in ('body', 'body_fill'):
        if bodyname not in nodes: continue
        mesh = j['meshes'][nodes[bodyname]['mesh']]
        for pr in mesh['primitives']:
            p = accessor(j, data, pr['attributes']['POSITION']).astype(np.float64)
            n = accessor(j, data, pr['attributes']['NORMAL']).astype(np.float64)
            joints = [j['nodes'][k].get('name', '') for k in j['skins'][nodes[bodyname]['skin']]['joints']]
            jj = accessor(j, data, pr['attributes']['JOINTS_0']).astype(int)
            ww = accessor(j, data, pr['attributes']['WEIGHTS_0']).astype(np.float64)
            wa = j['accessors'][pr['attributes']['WEIGHTS_0']]
            if wa.get('normalized'):
                ww /= np.iinfo(CT[wa['componentType']]).max
            def bone_weight(prefixes):
                lookup = np.array([any(name.startswith(x) for x in prefixes) for name in joints])
                return (lookup[jj] * ww).sum(axis=1)
            upper_excluded = bone_weight(('head', 'neck'))
            hands = bone_weight(('hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))
            feet = bone_weight(('foot', 'ball'))
            arms = bone_weight(('upperarm', 'lowerarm')) + hands

            for si, attr in enumerate(('_COVER_TOP', '_COVER_BOTTOM')):
                channels = np.full((len(p), 4), -RANGE, dtype=np.float64)
                for ch in range(4):
                    if (si, ch) in garments:
                        channels[:, ch] = coverage(p, n, garments[(si, ch)])
                        gname = slots[si][ch]
                        exclude = upper_excluded >= 0.25
                        if gname == 'outfit_pyjamas_top':
                            exclude |= hands >= 0.8
                        else:
                            exclude |= (hands >= 0.25)
                        exclude |= feet >= 0.35
                        if si == 1:
                            exclude |= arms >= 0.25
                        # Keep the neckline clean.
                        values = channels[:, ch]
                        blend = np.clip(upper_excluded / 0.25, 0, 1)
                        values[:] = np.where(values > 0, values * (1-blend) - RANGE*blend, values)
                        values[exclude] = -RANGE
                enc = np.clip(np.round((channels/RANGE*0.5 + 0.5)*255), 0, 255).astype(np.uint8)
                while len(data) % 4: data.append(0)
                j['bufferViews'].append({'buffer': 0, 'byteOffset': len(data), 'byteLength': enc.nbytes, 'target': 34962})
                data.extend(enc.tobytes())
                j['accessors'].append({'bufferView': len(j['bufferViews'])-1, 'componentType': 5121, 'normalized': True, 'count': len(p), 'type': 'VEC4'})
                pr['attributes'][attr] = len(j['accessors'])-1
                print('  MASK', bodyname, attr, [int((channels[:, c] > 0).sum()) for c in range(4)], 'of', len(p))

    # Repack reachable buffer data so rerunning the baker does not grow the file.
    def refs():
        for a in j.get('accessors', []):
            if 'bufferView' in a: yield a
            if 'sparse' in a:
                yield a['sparse']['indices']; yield a['sparse']['values']
        for im in j.get('images', []):
            if 'bufferView' in im: yield im
    new = bytearray()
    views = []
    mapping = {}
    for r in refs():
        old = r['bufferView']
        if old not in mapping:
            v = dict(j['bufferViews'][old])
            start = v.get('byteOffset', 0)
            while len(new) % 4: new.append(0)
            v['byteOffset'] = len(new)
            new.extend(data[start:start+v['byteLength']])
            mapping[old] = len(views); views.append(v)
        r['bufferView'] = mapping[old]
    while len(new) % 4: new.append(0)
    j['bufferViews'] = views
    j['buffers'][0]['byteLength'] = len(new)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    total = 12 + 8 + len(js) + 8 + len(new)
    out = struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(new), 0x004E4942) + new
    outpath = os.path.join(out_dir, cid+'.glb')
    open(outpath, 'wb').write(out)
    print('WROTE', outpath, len(out))
