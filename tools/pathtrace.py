"""Path-trace a scene exported by tools/export.ts.   python tools/pathtrace.py scene.bin out.png --w 1600 --h 1200 --spp 96
Needs the `bpy` package (Blender as a Python module). Same film curve as the site, so stills and live 3D match."""
import argparse, json, math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from film import expose, grade

ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out')
for k, d in dict(w=1600, h=1200, spp=96, threads=0, exposure=1.0, lo=0.42, hi=0.6).items(): ap.add_argument('--' + k, type=type(d), default=d)
ap.add_argument('--look', default=''); ap.add_argument('--assets', default='.assets'); ap.add_argument('--straight', action='store_true'); ap.add_argument('--fast', action='store_true', help='for moving pictures: fewer bounces, no rounded edges'); ap.add_argument('--film', action='store_true', help='src and out are folders: render every moment of a strip as it arrives')
ap.add_argument('--layers', action='store_true', help='src and out are folders: render the same still with other materials as each file arrives, and measure where each part (slot) of the room shows. For tools/layers.py and tools/shapes.py')
ap.add_argument('--dim', default='', help='with --layers: names, separated by commas, that are rendered a second time without the LED strips')
a = ap.parse_args()
# Photographic look: scanned materials and a photographed sky (tools/look.json). Without it, only the scene's own surfaces are used.
LOOK = json.load(open(a.look)) if a.look else {'materials': {}, 'skip': []}
bpy.ops.wm.read_factory_settings()
import addon_utils; addon_utils.enable('cycles')
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; c = sc.cycles
c.device = 'CPU'; c.samples = a.spp; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
c.max_bounces = 10; c.diffuse_bounces = 6; c.glossy_bounces = 5; c.transparent_max_bounces = 24; c.sample_clamp_indirect = 6; c.sample_clamp_direct = 0; c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = 0.6
if a.fast: c.max_bounces = 6; c.diffuse_bounces = 3; c.glossy_bounces = 3; c.transparent_max_bounces = 24; c.adaptive_threshold = .06; c.adaptive_min_samples = 4
if a.threads: sc.render.threads_mode = 'FIXED'; sc.render.threads = a.threads
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = a.w, a.h, 100
sc.view_settings.view_transform = 'Raw'; sc.render.use_persistent_data = a.film  # parts that stay put are prepared once

H, buf, imgs, means, sky = None, None, {}, {}, {}
zup = lambda v: Vector((v[0], -v[2], v[1]))
def load(path):
    """Open one exported moment. Textures it shares with earlier files of the same run are already here."""
    global H, buf
    data = np.memmap(path, dtype=np.uint8, mode='r'); n = int(data[:4].view('<u4')[0]); H = json.loads(bytes(data[4:4 + n])); base = 4 + n
    buf = lambda b, t: np.array(data[base + b['off']:base + b['off'] + b['len']]).view(t)
    for t in H['textures']:
        i = t['id']
        if i in imgs or 'off' not in t: continue
        px = buf(t, np.uint8); see = bool((px[3::4] < 255).any()); im = bpy.data.images.new(f't{i}', t['w'], t['h'], alpha=see); im.colorspace_settings.name = 'Non-Color'
        if see: im.alpha_mode = 'CHANNEL_PACKED'
        im.pixels.foreach_set(px.astype(np.float32) / 255); im.update(); im.pack(); imgs[i] = im; means[i] = px.reshape(-1, 4)[::97, :3].astype(np.float64).mean(0) / 255

scans = {}
def scan(name):
    """One scanned surface: colour, roughness and normal pictures, plus the average colour and roughness for matching"""
    if name in scans: return scans[name]
    d = os.path.join(a.assets, name); r = {}
    for f in sorted(os.listdir(d)):
        for k, tag in (('col', ('_Color', '_diff')), ('rough', ('_Roughness', '_rough')), ('nrm', ('_NormalGL', '_nor_gl'))):
            if any(t in f for t in tag) and k not in r: r[k] = bpy.data.images.load(os.path.abspath(os.path.join(d, f))); r[k].colorspace_settings.name = 'sRGB' if k == 'col' else 'Non-Color'
    for k in ('col', 'rough'):
        if k in r: q = r[k].copy(); q.scale(64, 64); px = np.array(q.pixels[:]).reshape(-1, 4)[:, :3]; r[k + 'Mean'] = (np.where(px <= .04045, px / 12.92, ((px + .055) / 1.055) ** 2.4) if k == 'col' else px).mean(0); bpy.data.images.remove(q)
    scans[name] = r; return r
def average(t):
    """Average of an exported picture (raw bytes)"""
    return means[t]

def material(m, i, tinted):
    mt = bpy.data.materials.new(f"{i}-{m['name']}"); mt.use_nodes = True; T = mt.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new
    out = N('ShaderNodeOutputMaterial'); geo = N('ShaderNodeNewGeometry'); lp = N('ShaderNodeLightPath'); clear = N('ShaderNodeBsdfTransparent')
    if m['name'] == 'wash':
        # Light of a hidden strip on the surface behind it: added to what is there, seen by the camera only
        va = N('ShaderNodeVertexColor'); va.layer_name = 'col'; q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.clamp_result = False; q.inputs[0].default_value = 1; q.inputs[7].default_value = (*m['color'], 1); L(va.outputs[0], q.inputs[6])
        e = N('ShaderNodeEmission'); L(q.outputs[2], e.inputs[0]); L(lp.outputs['Is Camera Ray'], e.inputs[1]); ad = N('ShaderNodeAddShader'); L(e.outputs[0], ad.inputs[0]); L(clear.outputs[0], ad.inputs[1]); L(ad.outputs[0], out.inputs[0]); return mt
    if m['glass']:
        # Thin pane: tinted see-through plus a mirror film that strengthens at grazing angles
        k = 1 - m['opacity'] * 0.5; clear.inputs[0].default_value = (*[1 - (1 - v) * m['opacity'] * 1.5 for v in m['color']], 1); clear.inputs[0].default_value = tuple(v * (k if j < 3 else 1) for j, v in enumerate(clear.inputs[0].default_value))
        g = N('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = m['rough']; f = N('ShaderNodeFresnel'); f.inputs[0].default_value = 1.5; inv = N('ShaderNodeMath'); inv.operation = 'MULTIPLY'; isc = N('ShaderNodeMath'); isc.operation = 'SUBTRACT'; isc.inputs[0].default_value = 1; L(lp.outputs['Is Shadow Ray'], isc.inputs[1]); L(f.outputs[0], inv.inputs[0]); L(isc.outputs[0], inv.inputs[1])
        mx = N('ShaderNodeMixShader'); L(inv.outputs[0], mx.inputs[0]); L(clear.outputs[0], mx.inputs[1]); L(g.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0]); return mt
    b = N('ShaderNodeBsdfPrincipled'); uv = N('ShaderNodeUVMap')
    def tex(k):
        if m[k] < 0: return None
        x = N('ShaderNodeTexImage'); x.image = imgs[m[k]]; x.interpolation = 'Cubic'; L(uv.outputs[0], x.inputs[0]); return x
    S = LOOK['materials'].get(m['name']); A = scan(S['set']) if S and S.get('set') and m.get('tile') else None; col = None
    def photo(k):
        x = N('ShaderNodeTexImage'); x.image = A[k]; x.interpolation = 'Cubic'; mp = N('ShaderNodeMapping'); z = S['size']; mp.inputs['Scale'].default_value = (m['tile'][0] / z, m['tile'][1] / z, 1)
        if S.get('turn'): mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2)
        L(uv.outputs[0], mp.inputs[0]); L(mp.outputs[0], x.inputs[0]); return x
    # Satin metal: the brush marks are far finer than a pixel here and would turn into something like wood grain, so only their average is kept
    satin = a.look and m['name'] in LOOK.get('satin', []) and m['map'] >= 0 and m['orm'] >= 0
    tm = None if satin or A and 'col' in A and not S.get('keep') else tex('map')
    if A and not tm:
        # Real grain and pores, pulled toward the colour the design calls for
        want = average(m['map']) ** 2.2; k = (want / np.maximum(A['colMean'], 1e-3)) ** S.get('tint', 0.75); q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.inputs[0].default_value = 1; L(photo('col').outputs[0], q.inputs[6]); q.inputs[7].default_value = (*k, 1); q.clamp_result = False; col = q.outputs[2]
    if tm:
        # Texture bytes are sRGB; decode by hand so every image can stay raw
        x = N('ShaderNodeGamma'); x.inputs[1].default_value = 2.2; L(tm.outputs[0], x.inputs[0]); col = x.outputs[0]
        if S and 'contrast' in S: q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.inputs[0].default_value = S['contrast']; q.inputs[6].default_value = (*(average(m['map']) ** 2.2), 1); L(col, q.inputs[7]); col = q.outputs[2]
    def mul(A, rgb=None, node=None):
        q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.inputs[0].default_value = 1
        if A is not None: L(A, q.inputs[6])
        else: q.inputs[6].default_value = (1, 1, 1, 1)
        if node is not None: L(node, q.inputs[7])
        else: q.inputs[7].default_value = (*rgb, 1)
        return q.outputs[2]
    col = mul(col, m['color'] if not satin else [c * v for c, v in zip(m['color'], average(m['map'])[:3] ** 2.2)])
    if tinted: va = N('ShaderNodeVertexColor'); va.layer_name = 'col'; col = mul(col, node=va.outputs[0])
    L(col, b.inputs['Base Color'])
    o = None if satin else tex('orm'); b.inputs['Roughness'].default_value = m['rough']; b.inputs['Metallic'].default_value = m['metal']
    if satin:
        r = m['rough'] * average(m['orm'])[1]; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 6; t.inputs['Detail'].default_value = 5; L(N('ShaderNodeNewGeometry').outputs['Position'], t.inputs['Vector'])
        q = N('ShaderNodeMapRange'); q.inputs['To Min'].default_value = r * .88; q.inputs['To Max'].default_value = min(1, r * 1.14); L(t.outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs['Roughness'])
    if o:
        s = N('ShaderNodeSeparateColor'); L(o.outputs[0], s.inputs[0])
        for ch, k, inp in ((1, 'rough', 'Roughness'), (2, 'metal', 'Metallic')): q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; q.inputs[1].default_value = m[k]; L(s.outputs[ch], q.inputs[0]); L(q.outputs[0], b.inputs[inp])
    if A and 'rough' in A:
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; q.inputs[1].default_value = S.get('rough', 1) * m['rough'] * (average(m['orm'])[1] if o else 1) / max(A['roughMean'][0], .02); L(photo('rough').outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs['Roughness'])
    nm = None if satin else photo('nrm') if A and 'nrm' in A else tex('normalMap'); hard = a.look and not m['doubleSided'] and m['name'] not in LOOK.get('soft', []); last = None
    if a.look and m['name'] in LOOK.get('painted', ['plain']) and m['metal'] < .3:
        # Nothing painted or cast is perfectly even: faint roller texture and patches of handling
        co = N('ShaderNodeNewGeometry').outputs['Position']; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 420; t.inputs['Detail'].default_value = 3; L(co, t.inputs['Vector']); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .05; bp.inputs['Distance'].default_value = .0006; L(t.outputs[0], bp.inputs['Height']); last = bp.outputs[0]
        t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 5; t.inputs['Detail'].default_value = 6; L(co, t.inputs['Vector']); r = N('ShaderNodeMapRange'); r.inputs['To Min'].default_value = m['rough'] * .82; r.inputs['To Max'].default_value = min(1, m['rough'] * 1.22); L(t.outputs[0], r.inputs[0]); L(r.outputs[0], b.inputs['Roughness'])
    if nm and hard: x = N('ShaderNodeNormalMap'); x.inputs[0].default_value = S.get('normal', 1) if A else m['normal']; L(nm.outputs[0], x.inputs[1]); last = x.outputs[0]; nm = None
    if hard and not a.fast:
        # Every real edge is slightly rounded and catches a line of light
        bv = N('ShaderNodeBevel'); bv.samples = 3; bv.inputs['Radius'].default_value = .0012
        if last: L(last, bv.inputs['Normal'])
        L(bv.outputs[0], b.inputs['Normal'])
    elif last: L(last, b.inputs['Normal'])
    if nm: x = N('ShaderNodeNormalMap'); x.inputs[0].default_value = m['normal']; L(nm.outputs[0], x.inputs[1]); L(x.outputs[0], b.inputs['Normal'])
    b.inputs['Coat Weight'].default_value = m['coat']; b.inputs['Coat Roughness'].default_value = m['coatRough']
    if m['sheen']: b.inputs['Sheen Weight'].default_value = m['sheen']; b.inputs['Sheen Tint'].default_value = (*m['sheenColor'], 1)
    if max(m['emissive']) > 0: b.inputs['Emission Color'].default_value = (*[v / max(m['emissive']) for v in m['emissive']], 1); b.inputs['Emission Strength'].default_value = max(m['emissive'])
    b.inputs['Alpha'].default_value = m['opacity']; res = b.outputs[0]
    if m.get('cut'):
        # Leaves: shape cut out of a card, and light shining through
        t = N('ShaderNodeBsdfTranslucent'); L(col, t.inputs[0]); mx = N('ShaderNodeMixShader'); mx.inputs[0].default_value = .3; L(res, mx.inputs[1]); L(t.outputs[0], mx.inputs[2]); leaf = mx.outputs[0]
        q = N('ShaderNodeMath'); q.operation = 'GREATER_THAN'; q.inputs[1].default_value = m['cut']; L(tex('map').outputs[1], q.inputs[0]); mx = N('ShaderNodeMixShader'); L(q.outputs[0], mx.inputs[0]); L(N('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[1]); L(leaf, mx.inputs[2]); res = mx.outputs[0]
    if not m['doubleSided']:
        # Room shells are one-sided on purpose: the camera looks in through their backs
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; L(geo.outputs['Backfacing'], q.inputs[0]); L(lp.outputs['Is Camera Ray'], q.inputs[1]); mx = N('ShaderNodeMixShader'); L(q.outputs[0], mx.inputs[0]); L(res, mx.inputs[1]); L(clear.outputs[0], mx.inputs[2]); res = mx.outputs[0]
    if m.get('wipe'):
        # Paint, drywall or dirt that has spread only part of the way: the rest is not there yet (same front as the live shader)
        d = zup(m['wipe'][:3]); pos = N('ShaderNodeNewGeometry').outputs['Position']; dt = N('ShaderNodeVectorMath'); dt.operation = 'DOT_PRODUCT'; L(pos, dt.inputs[0]); dt.inputs[1].default_value = d
        nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = m['wipe'][4] * 1.6; nz.inputs['Detail'].default_value = 3; L(pos, nz.inputs['Vector']); e = N('ShaderNodeMath'); e.operation = 'MULTIPLY_ADD'; e.inputs[1].default_value = m['wipe'][5] * 3; e.inputs[2].default_value = -m['wipe'][5] * 1.5; L(nz.outputs[0], e.inputs[0])
        q = N('ShaderNodeMath'); q.operation = 'ADD'; L(dt.outputs['Value'], q.inputs[0]); L(e.outputs[0], q.inputs[1]); g = N('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = m['wipe'][3]; L(q.outputs[0], g.inputs[0])
        mx = N('ShaderNodeMixShader'); L(g.outputs[0], mx.inputs[0]); L(res, mx.inputs[1]); L(N('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[2]); res = mx.outputs[0]
    L(res, out.inputs[0]); return mt

def sprout(kind):
    """One tuft of grass or one sprig, modelled leaf by leaf inside a unit cell (y up): points, triangles, brightness"""
    R = np.random.default_rng(7); V, F, K = [], [], []; n0 = 0
    def put(v, f, k):
        nonlocal n0
        V.append(v.reshape(-1, 3)); F.append((f[None] + np.arange(len(v))[:, None, None] * v.shape[1] + n0).reshape(-1, 3)); K.append(np.repeat(k, v.shape[1])); n0 += v.shape[0] * v.shape[1]
    if kind == 'blade':
        n = 90; a = R.uniform(0, 6.283, n); d = np.c_[np.cos(a), np.zeros(n), np.sin(a)]; side = np.c_[-np.sin(a), np.zeros(n), np.cos(a)]; o = np.c_[R.uniform(-.75, .75, n), np.zeros(n), R.uniform(-.75, .75, n)]; h = R.uniform(.55, 1.15, n); lean = R.uniform(.05, .34, n); w = R.uniform(.009, .016, n)
        rows = [(0, 1), (.45, .95), (.8, .6)]; v = np.stack([o + d * (lean * t * t)[:, None] + side * (s * w * q)[:, None] + np.c_[np.zeros(n), h * t * (1 - .25 * t * lean), np.zeros(n)] for t, q in rows for s in (-1, 1)] + [o + d * lean[:, None] + np.c_[np.zeros(n), h * (1 - .25 * lean), np.zeros(n)]], 1)
        put(v, np.array([(0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4), (4, 5, 6)]), R.uniform(.7, 1.2, n))
    else:
        far = kind.endswith('-far'); n, size, up = (170, .1, .16) if kind == 'small' else (260, .11, .5) if far else (74, .205, .42); lobed = kind.startswith('lobed')
        if lobed: t = np.linspace(-math.pi, math.pi, 17)[:-1]; r = .34 + .66 * np.max([m * np.exp(-((t - q) / .32) ** 2) for q, m in ((0, 1), (.95, .84), (-.95, .84), (1.95, .5), (-1.95, .5))], 0); ring = np.c_[.4 + np.cos(t) * r * .6, np.sin(t) * r * .62]
        else: u = np.array([0, .2, .5, .8, 1]); wd = np.array([0, .25, .33, .2, 0]) * (1.1 if kind == 'small' else 1); ring = np.r_[np.c_[u, wd], np.c_[u[3:0:-1], -wd[3:0:-1]]]
        leaf = np.r_[[(.42, 0, 0)], np.c_[ring[:, 0], ring[:, 1], np.zeros(len(ring))]]; leaf[:, 2] = np.abs(leaf[:, 1]) * .35 - (leaf[:, 0] - .3) ** 2 * .3; m = len(ring); tri = np.array([(0, 1 + i, 1 + (i + 1) % m) for i in range(m)])
        # leaves spread flat to the light, tips a little down, outer ones turned outward
        c = np.c_[R.normal(0, .27, n), R.uniform(-.5, .5, n) * up, R.normal(0, .27, n)]; c[:, 1] -= (c[:, 0] ** 2 + c[:, 2] ** 2) * .5; a = np.arctan2(c[:, 2], c[:, 0]) + R.normal(0, .8, n)
        nn = np.c_[R.normal(0, .42, n) + c[:, 0] * .8, np.ones(n), R.normal(0, .42, n) + c[:, 2] * .8]; nn /= np.linalg.norm(nn, axis=1)[:, None]; x = np.c_[np.cos(a), R.normal(-.2, .25, n), np.sin(a)]; x -= nn * (x * nn).sum(1)[:, None]; x /= np.linalg.norm(x, axis=1)[:, None]; y = np.cross(nn, x); s = size * R.uniform(.7, 1.25, n)
        put(c[:, None] + s[:, None, None] * (leaf[None, :, :1] * x[:, None] + leaf[None, :, 1:2] * y[:, None] + leaf[None, :, 2:] * nn[:, None]), tri, R.uniform(.72, 1.2, n))
    return np.concatenate(V), np.concatenate(F), np.concatenate(K)
sprouts = {}
def plant():
    """Real leaves and blades, one small model repeated tens of thousands of times"""
    for g in H.get('plants', []):
        if g['id'] in kept: kept[g['id']][1].hide_render = False; continue
        kind = g['kind']; D = buf(g, '<f4').reshape(-1, 13)
        if kind.startswith('lobed'): D = D.copy(); D[:, :3] += np.random.default_rng(3).normal(0, .8, (len(D), 3)) * D[:, 7:8]  # loosens the crown
        if kind not in sprouts: sprouts[kind] = sprout(kind)
        V, F, K = sprouts[kind]; turn = lambda P: P[:, [0, 2, 1]] * (1, -1, 1)
        me = bpy.data.meshes.new('sprout'); me.from_pydata(turn(V).tolist(), [], F.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.attributes.new('k', 'FLOAT', 'POINT').data.foreach_set('value', K.astype(np.float32)); one = bpy.data.objects.new('sprout', me); sc.collection.objects.link(one); one.hide_render = True
        mt = bpy.data.materials.new('plant'); mt.use_nodes = True; T = mt.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new; at = N('ShaderNodeAttribute'); at.attribute_type = 'INSTANCER'; at.attribute_name = 'tint'; kk = N('ShaderNodeAttribute'); kk.attribute_name = 'k'
        # Same average colour as the painted cards of the live scene
        base = (.33, .41, .24) if kind == 'blade' else (.36, .44, .26); s = N('ShaderNodeVectorMath'); s.operation = 'SCALE'; L(at.outputs['Vector'], s.inputs[0]); L(kk.outputs['Fac'], s.inputs['Scale']); c = N('ShaderNodeVectorMath'); c.operation = 'MULTIPLY'; c.inputs[1].default_value = base; L(s.outputs[0], c.inputs[0]); th = N('ShaderNodeVectorMath'); th.operation = 'MULTIPLY'; th.inputs[1].default_value = (1.5, 1.45, .7); L(c.outputs[0], th.inputs[0])
        b = N('ShaderNodeBsdfPrincipled'); b.inputs['Roughness'].default_value = .5; b.inputs['Specular IOR Level'].default_value = .35; L(c.outputs[0], b.inputs['Base Color']); t = N('ShaderNodeBsdfTranslucent'); L(th.outputs[0], t.inputs[0]); mx = N('ShaderNodeMixShader'); mx.inputs[0].default_value = .35; L(b.outputs[0], mx.inputs[1]); L(t.outputs[0], mx.inputs[2]); L(mx.outputs[0], N('ShaderNodeOutputMaterial').inputs[0]); me.materials.append(mt)
        pt = bpy.data.meshes.new('spots'); n = len(D); pt.vertices.add(n); pt.vertices.foreach_set('co', turn(D[:, :3]).astype(np.float32).ravel())
        pt.attributes.new('turn', 'QUATERNION', 'POINT').data.foreach_set('value', (D[:, [3, 4, 6, 5]] * (1, 1, -1, 1)).astype(np.float32).ravel()); pt.attributes.new('size', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', D[:, [7, 9, 8]].astype(np.float32).ravel()); pt.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[D[:, 10:13], np.ones(n)].astype(np.float32).ravel())
        ob = bpy.data.objects.new('spots', pt); sc.collection.objects.link(ob); ng = bpy.data.node_groups.new('scatter', 'GeometryNodeTree'); ng.interface.new_socket('g', in_out='INPUT', socket_type='NodeSocketGeometry'); ng.interface.new_socket('g', in_out='OUTPUT', socket_type='NodeSocketGeometry'); N = ng.nodes.new; L = ng.links.new
        i = N('GeometryNodeInstanceOnPoints'); o = N('GeometryNodeObjectInfo'); o.inputs['Object'].default_value = one; o.inputs['As Instance'].default_value = True; L(N('NodeGroupInput').outputs[0], i.inputs['Points']); L(o.outputs['Geometry'], i.inputs['Instance']); L(i.outputs[0], N('NodeGroupOutput').inputs[0])
        for name, kind_, inp in (('turn', 'QUATERNION', 'Rotation'), ('size', 'FLOAT_VECTOR', 'Scale')): q = N('GeometryNodeInputNamedAttribute'); q.data_type = kind_; q.inputs['Name'].default_value = name; L(next(x for x in q.outputs if x.enabled and x.name == 'Attribute'), i.inputs[inp])
        ob.modifiers.new('scatter', 'NODES').node_group = ng; kept[g['id']] = [one, ob, me, pt, mt, ng]

kept = {}  # number -> what it became, for parts later moments use again
def build():
    """Set up everything the camera sees at this moment"""
    global co, cam, C
    for i in H.get('drop', []): kept.pop(i, None)
    stay = {x for q in kept.values() for x in q}
    for kind in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.worlds, bpy.data.node_groups):
        for x in list(kind):
            if x not in stay: kind.remove(x)
    for q in kept.values(): (q[1] if len(q) > 3 else q[0]).hide_render = True
    for x in list(bpy.data.images):
        if x.name.startswith('sky'): bpy.data.images.remove(x)
    for gi, g in enumerate(H['groups']):
        if g['material'] >= 0 and H['materials'][g['material']]['name'] in LOOK.get('skip', []): continue
        if g['id'] in kept: kept[g['id']][0].hide_render = False; continue
        P = buf(g['pos'], '<f4').reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1); Q = buf(g['nrm'], '<f4').reshape(-1, 3)[:, [0, 2, 1]] * (1, -1, 1); I = buf(g['idx'], '<u4').astype(np.int32)
        # The same face laid down twice is invisible live, but a path tracer shadows one with the other and paints it black
        T = I.reshape(-1, 3); keep = np.unique(np.round(P[T].reshape(-1, 9), 4), axis=0, return_index=True)[1]
        if len(keep) < len(T): print(f"{len(T) - len(keep)} doubled faces dropped in {H['materials'][g['material']]['name'] if g['material'] >= 0 else 'shadow'}", flush=True); I = T[np.sort(keep)].ravel()
        f = len(I) // 3
        me = bpy.data.meshes.new(f'g{gi}'); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.loops.add(f * 3); me.loops.foreach_set('vertex_index', I); me.polygons.add(f); me.polygons.foreach_set('loop_start', np.arange(0, f * 3, 3, dtype=np.int32))
        U = buf(g['uv'], '<f4').reshape(-1, 2); l = me.uv_layers.new(name='uv'); l.data.foreach_set('uv', U[I].ravel())
        if 'col' in g: k = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); k.data.foreach_set('color', np.c_[buf(g['col'], '<f4').reshape(-1, 3), np.ones(len(P), np.float32)].astype(np.float32).ravel())
        me.polygons.foreach_set('use_smooth', np.ones(f, bool)); me.update(calc_edges=True); me.normals_split_custom_set_from_vertices(Q.astype(np.float32))
        ob = bpy.data.objects.new(f'g{gi}', me); sc.collection.objects.link(ob)
        if g.get('shadowOnly'): ob.visible_camera = ob.visible_glossy = False
        else: me.materials.append(material(H['materials'][g['material']], gi, 'col' in g))
        if g.get('noShadow'): ob.visible_shadow = False
        kept[g['id']] = [ob, me, *me.materials]

    plant()
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; s = H['sky']; im = bpy.data.images.new('sky', s['w'], s['h'], float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.minimum(buf(s, '<f4'), 40)); im.update(); im.pack()
    e = w.node_tree.nodes.new('ShaderNodeTexEnvironment'); e.image = im; w.node_tree.links.new(e.outputs[0], w.node_tree.nodes['Background'].inputs[0])
    if LOOK.get('env'):
        # A photographed sky and yard. Its own sun is taken out (ours casts the shadows) and it is turned so both suns agree.
        if not sky:
            im = bpy.data.images.load(os.path.abspath(os.path.join(a.assets, LOOK['env']['file']))); W_, H_ = im.size; px = np.empty(W_ * H_ * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H_, W_, 4); lum = px[..., :3] @ np.float32((.2126, .7152, .0722)); by, bx = np.unravel_index(np.argmax(lum), lum.shape); top = np.percentile(lum[H_ // 2:], 98.5) * 1.5; px[..., :3] *= np.minimum(1, top / np.maximum(lum, 1e-6))[..., None]
            th = (np.arange(H_) + .5) / H_ * math.pi - math.pi / 2; lum = np.minimum(lum, top); irr = float((lum.mean(1) * np.maximum(np.sin(th), 0) * np.cos(th)).sum() * (math.pi / H_) * 2 * math.pi)
            n = bpy.data.images.new('env', W_, H_, float_buffer=True); n.colorspace_settings.name = 'Linear Rec.709'; n.pixels.foreach_set(px.ravel()); n.update(); n.pack(); bpy.data.images.remove(im); sky.update(im=n, bx=bx, W=W_, irr=irr)
        e.image, bx, W_, irr = sky['im'], sky['bx'], sky['W'], sky['irr']; sun = max(H['sun']['color']) or LOOK['env'].get('sun', 13)
        d = zup([-v for v in H['sun']['dir']]) if max(H['sun']['color']) > 0 else Vector((0, 1, 0)); d = -d; want = math.atan2(d.y, d.x); have = -((bx + .5) / W_ - .5) * 2 * math.pi
        mp = w.node_tree.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, have - want + math.radians(LOOK['env'].get('turn', 0))); tc = w.node_tree.nodes.new('ShaderNodeTexCoord'); w.node_tree.links.new(tc.outputs['Generated'], mp.inputs[0]); w.node_tree.links.new(mp.outputs[0], e.inputs[0]); w.node_tree.nodes['Background'].inputs[1].default_value = LOOK['env'].get('share', .2) * sun / max(irr, 1e-6)
    def light(kind, pos, d, rgb, k):
        l = bpy.data.lights.new(kind, kind); m = max(rgb) or 1; l.color = [v / m for v in rgb]; l.energy = m * k; o = bpy.data.objects.new(kind, l); o.location = zup(pos); o.rotation_euler = zup(d).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o); return l
    if max(H['sun']['color']) > 0: light('SUN', (0, 0, 0), [-v for v in H['sun']['dir']], H['sun']['color'], 1).angle = 0.012
    for q in H['lamps']: l = light('SPOT', q['pos'], [t - p for t, p in zip(q['target'], q['pos'])], q['color'], 4 * math.pi * LOOK.get('lamps', 1)); l.spot_size = min(math.pi, 2 * q['angle']); l.spot_blend = q['penumbra']; l.shadow_soft_size = 0.045

    for q in H.get('strips', []):
        A, B = zup(q['a']), zup(q['b']); L_ = (B - A).length; l = bpy.data.lights.new('led', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = L_, 0.008; m = max(q['color']) or 1; l.color = [v / m for v in q['color']]
        # The live shader adds irradiance color * (view factor of a line), i.e. radiant intensity `color` per metre
        f = zup(q['face']) if q.get('face') and any(q['face']) else None; l.energy = m * math.pi * L_ * (1 if f else 1.57)
        for d in ([f] if f else [Vector((0, 0, -1)), Vector((0, 0, 1))] if abs((B - A).normalized().z) < 0.9 else [Vector((1, 0, 0)), Vector((-1, 0, 0))]):
            o = bpy.data.objects.new('led', l); X = (B - A).normalized(); Z = -(d - X * d.dot(X)).normalized(); Y = Z.cross(X); o.matrix_world = Matrix.Translation((A + B) / 2) @ Matrix((X, Y, Z)).transposed().to_4x4(); o.visible_camera = False; sc.collection.objects.link(o)

    C = H['camera']; cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 24; cam.angle_y = math.radians(C['fov']); cam.clip_start = 0.03; cam.clip_end = 500
    co.location = zup(C['pos']); co.rotation_euler = (zup(C['look']) - zup(C['pos'])).to_track_quat('-Z', 'Y').to_euler()
    if a.straight:
        # Architectural photographs keep verticals vertical: level the camera and shift the lens instead of tilting it
        f = (zup(C['look']) - zup(C['pos'])).normalized(); flat = Vector((f.x, f.y, 0)); co.rotation_euler = flat.to_track_quat('-Z', 'Y').to_euler(); cam.shift_y = (f.z / flat.length) * cam.lens / cam.sensor_height
    if C['blur'] > 0.02: cam.dof.use_dof = True; cam.dof.focus_distance = C['focus']; cam.dof.aperture_fstop = (cam.lens / 1000) / (0.022 * C['blur'])


def raw(path):
    s = sc.render.image_settings; s.file_format = 'OPEN_EXR'; s.color_depth = '32'; s.color_mode = 'RGB'; sc.render.filepath = path + '.exr'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path + '.exr'); im.colorspace_settings.name = 'Non-Color'; px = np.empty(a.w * a.h * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); os.remove(path + '.exr'); return np.maximum(px.reshape(a.h, a.w, 4)[::-1, :, :3], 0)
def aim(view, proj, focus=0, blur=0):
    """Exactly the camera of a live frame"""
    co.matrix_world = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix(np.array(view).reshape(4, 4).T.tolist()).inverted(); cam.shift_y = 0; cam.angle_y = 2 * math.atan(1 / proj[5]); cam.dof.use_dof = blur > .02
    if blur > .02: cam.dof.focus_distance = focus; cam.dof.aperture_fstop = (cam.lens / 1000) / (.022 * blur)
def cover():
    """How much of each pixel every slot fills, 0..1: the same camera and pixel filter, with all surfaces painted flat. Glass is looked through."""
    slots = sorted({m['slot'] for m in H['materials'] if m.get('slot')} - {'leds'}); was = [(ob, i, s.material) for ob in sc.objects if ob.type == 'MESH' for i, s in enumerate(ob.material_slots)]; out = {}
    def flat(m, rgb):
        mt = bpy.data.materials.new('flat'); mt.use_nodes = True; T = mt.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new; e = N('ShaderNodeEmission'); e.inputs[0].default_value = (*rgb, 1); clear = N('ShaderNodeBsdfTransparent'); res = e.outputs[0]
        def hide(fac): mx = N('ShaderNodeMixShader'); L(fac, mx.inputs[0]); L(res, mx.inputs[1]); L(clear.outputs[0], mx.inputs[2]); return mx.outputs[0]
        if m and (m['glass'] or m['name'] == 'wash' or m['opacity'] < .5): res = clear.outputs[0]
        elif m:
            if m.get('cut'): x = N('ShaderNodeTexImage'); x.image = imgs[m['map']]; L(N('ShaderNodeUVMap').outputs[0], x.inputs[0]); q = N('ShaderNodeMath'); q.operation = 'LESS_THAN'; q.inputs[1].default_value = m['cut']; L(x.outputs[1], q.inputs[0]); res = hide(q.outputs[0])
            if not m['doubleSided']: res = hide(N('ShaderNodeNewGeometry').outputs['Backfacing'])
        L(res, N('ShaderNodeOutputMaterial').inputs[0]); return mt
    of = {ob.name: H['materials'][g['material']] for g in H['groups'] if g['id'] in kept and g['material'] >= 0 for ob in kept[g['id']][:1]}
    keep = c.samples, c.use_adaptive_sampling, c.use_denoising, c.max_bounces
    for ob in sc.objects: ob.hide_render = ob.hide_render or ob.type == 'LIGHT'  # built anew for the next file
    c.samples, c.use_adaptive_sampling, c.use_denoising, c.max_bounces = 128 if a.spp >= 32 else 48, False, False, 0; back = sc.world.node_tree.nodes['Background'].inputs[1]
    for k in list(back.links): sc.world.node_tree.links.remove(k)
    back.default_value = 0
    for l in list(sc.world.node_tree.nodes['Background'].inputs[0].links): sc.world.node_tree.links.remove(l)
    for k in range(0, len(slots), 3):
        three = slots[k:k + 3]; made = {}
        for ob, i, _ in was:
            m = of.get(ob.name); key = json.dumps(m)
            if key not in made: made[key] = flat(m, [float(bool(m) and m.get('slot') == q) for q in three] + [0.] * (3 - len(three)))
            ob.material_slots[i].material = made[key]
        x = raw(a.out + '/cover'); out.update({q: np.minimum(x[..., j], 1).astype(np.float16) for j, q in enumerate(three)})
        for ob, i, m in was: ob.material_slots[i].material = m
        for m in made.values(): bpy.data.materials.remove(m)
    c.samples, c.use_adaptive_sampling, c.use_denoising, c.max_bounces = keep; return out
def strips_off():
    """No light from LED strips, and what stands for them (slot `leds`) no longer glows"""
    of = {ob.name: H['materials'][g['material']] for g in H['groups'] if g['id'] in kept and g['material'] >= 0 for ob in kept[g['id']][:1]}
    for ob in sc.objects:
        if ob.type == 'LIGHT' and ob.name.startswith('led'): ob.hide_render = True
        if ob.type == 'MESH' and (of.get(ob.name) or {}).get('slot') == 'leds':
            for s in ob.material_slots:
                for n in s.material.node_tree.nodes:
                    if n.type == 'BSDF_PRINCIPLED': n.inputs['Emission Strength'].default_value = 0
if a.layers:
    # tools/stills.mjs writes <src>/<name>.bin; light as it falls and the share of every slot go to <out>/<name>.npz. All pictures use the same noise, so they differ only where the materials do.
    import time; os.makedirs(a.out, exist_ok=True); wait = time.time()
    while True:
        F = sorted((f for f in os.listdir(a.src) if f.endswith('.bin')), key=lambda f: os.path.getmtime(f'{a.src}/{f}'))
        if not F:
            if os.path.exists(a.src + '/end') or time.time() - wait > 900: break
            time.sleep(.3); continue
        f = f'{a.src}/{F[0]}'; t = time.time(); load(f); os.remove(f); build(); q = f'{a.out}/{F[0][:-4]}'; t1 = time.time(); x = np.minimum(raw(q), 6e4).astype(np.float16); more = {}
        if F[0][:-4] in a.dim.split(','): strips_off(); more['dim'] = np.minimum(raw(q), 6e4).astype(np.float16)
        t2 = time.time(); np.savez(q + '.part.npz', light=x, **more, exposure=C['exposure'] * a.exposure, **cover()); os.replace(q + '.part.npz', q + '.npz'); wait = time.time(); print(f'layer {F[0][:-4]} {t1 - t:.1f}s + {t2 - t1:.1f}s + {wait - t2:.1f}s', flush=True)
    sys.exit()
if a.film:
    # A strip arrives moment by moment (tools/film.mjs writes <src>/NNN.bin); raw light goes to <out>/NNN.npy, to be developed by tools/film.py
    import time; os.makedirs(a.out, exist_ok=True); wait = time.time()
    while True:
        F = sorted(f for f in os.listdir(a.src) if f.endswith('.bin'))
        if not F:
            if os.path.exists(a.src + '/end') or time.time() - wait > 900: break
            time.sleep(.3); continue
        f = f'{a.src}/{F[0]}'; t = time.time(); load(f); os.remove(f); build(); aim(H['view'], H['proj'], C['focus'], C['blur']); sc.cycles.seed = int(F[0][:3]); t1 = time.time(); q = f'{a.out}/{F[0][:-4]}'
        np.save(q + '.part.npy', np.minimum(raw(q), 6e4).astype(np.float16)); os.replace(q + '.part.npy', q + '.npy'); wait = time.time(); print(f'frame {F[0][:3]} {t1 - t:.1f}s + {wait - t1:.1f}s', flush=True)
    sys.exit()

load(a.src); build()
x = raw(a.out)

ex = expose(x, C['exposure'] * a.exposure, a.lo, a.hi, white := LOOK.get('white', (.955, 1, 1.085))); x = grade(x, ex, white)
o = bpy.data.images.new('o', a.w, a.h, alpha=False); o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(np.dstack([x[::-1], np.ones((a.h, a.w))]).astype(np.float32).ravel()); o.filepath_raw = a.out; o.file_format = 'PNG'; o.save()
print('saved', a.out, flush=True)
