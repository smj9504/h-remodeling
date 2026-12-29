"""Path-trace a scene exported by tools/export.ts.   python tools/pathtrace.py scene.bin out.png --w 1600 --h 1200 --spp 96
Needs the `bpy` package (Blender as a Python module). Same film curve as the site, so stills and live 3D match."""
import argparse, json, math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out')
for k, d in dict(w=1600, h=1200, spp=96, threads=0, exposure=1.0, lo=0.42, hi=0.6).items(): ap.add_argument('--' + k, type=type(d), default=d)
ap.add_argument('--look', default=''); ap.add_argument('--assets', default='.assets'); ap.add_argument('--straight', action='store_true'); ap.add_argument('--shots', default='', help='JSON list of cameras for one frozen scene: raw light for each is saved as <out>/NNN.npy, to be developed by tools/film.py')
a = ap.parse_args()
# Photographic look: scanned materials and a photographed sky (tools/look.json). Without it, only the scene's own surfaces are used.
LOOK = json.load(open(a.look)) if a.look else {'materials': {}, 'skip': []}
raw = np.memmap(a.src, dtype=np.uint8, mode='r'); n = int(raw[:4].view('<u4')[0]); H = json.loads(bytes(raw[4:4 + n])); base = 4 + n
buf = lambda b, t: np.array(raw[base + b['off']:base + b['off'] + b['len']]).view(t)
zup = lambda v: Vector((v[0], -v[2], v[1]))

bpy.ops.wm.read_factory_settings()
import addon_utils; addon_utils.enable('cycles')
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; c = sc.cycles
c.device = 'CPU'; c.samples = a.spp; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
c.max_bounces = 10; c.diffuse_bounces = 6; c.glossy_bounces = 5; c.transparent_max_bounces = 24; c.sample_clamp_indirect = 6; c.sample_clamp_direct = 0; c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = 0.6
if a.threads: sc.render.threads_mode = 'FIXED'; sc.render.threads = a.threads
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = a.w, a.h, 100
sc.view_settings.view_transform = 'Raw'; sc.render.use_persistent_data = False

imgs = []
for i, t in enumerate(H['textures']):
    im = bpy.data.images.new(f't{i}', t['w'], t['h'], alpha=False); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set((buf(t, np.uint8).astype(np.float32) / 255)); im.update(); im.pack(); imgs.append(im)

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
    return buf(H['textures'][t], np.uint8).reshape(-1, 4)[::97, :3].astype(np.float64).mean(0) / 255

def material(m, i, tinted):
    mt = bpy.data.materials.new(f"{i}-{m['name']}"); mt.use_nodes = True; T = mt.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new
    out = N('ShaderNodeOutputMaterial'); geo = N('ShaderNodeNewGeometry'); lp = N('ShaderNodeLightPath'); clear = N('ShaderNodeBsdfTransparent')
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
    tm = None if A and 'col' in A and not S.get('keep') else tex('map')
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
    col = mul(col, m['color'])
    if tinted: va = N('ShaderNodeVertexColor'); va.layer_name = 'col'; col = mul(col, node=va.outputs[0])
    L(col, b.inputs['Base Color'])
    o = tex('orm'); b.inputs['Roughness'].default_value = m['rough']; b.inputs['Metallic'].default_value = m['metal']
    if o:
        s = N('ShaderNodeSeparateColor'); L(o.outputs[0], s.inputs[0])
        for ch, k, inp in ((1, 'rough', 'Roughness'), (2, 'metal', 'Metallic')): q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; q.inputs[1].default_value = m[k]; L(s.outputs[ch], q.inputs[0]); L(q.outputs[0], b.inputs[inp])
    if A and 'rough' in A:
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; q.inputs[1].default_value = S.get('rough', 1) * m['rough'] * (average(m['orm'])[1] if o else 1) / max(A['roughMean'][0], .02); L(photo('rough').outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs['Roughness'])
    nm = photo('nrm') if A and 'nrm' in A else tex('normalMap'); hard = a.look and not m['doubleSided'] and m['name'] not in LOOK.get('soft', []); last = None
    if a.look and m['name'] in LOOK.get('painted', ['plain']) and m['metal'] < .3:
        # Nothing painted or cast is perfectly even: faint roller texture and patches of handling
        co = N('ShaderNodeNewGeometry').outputs['Position']; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 420; t.inputs['Detail'].default_value = 3; L(co, t.inputs['Vector']); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .05; bp.inputs['Distance'].default_value = .0006; L(t.outputs[0], bp.inputs['Height']); last = bp.outputs[0]
        t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 5; t.inputs['Detail'].default_value = 6; L(co, t.inputs['Vector']); r = N('ShaderNodeMapRange'); r.inputs['To Min'].default_value = m['rough'] * .82; r.inputs['To Max'].default_value = min(1, m['rough'] * 1.22); L(t.outputs[0], r.inputs[0]); L(r.outputs[0], b.inputs['Roughness'])
    if nm and hard: x = N('ShaderNodeNormalMap'); x.inputs[0].default_value = S.get('normal', 1) if A else m['normal']; L(nm.outputs[0], x.inputs[1]); last = x.outputs[0]; nm = None
    if hard:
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
    if not m['doubleSided']:
        # Room shells are one-sided on purpose: the camera looks in through their backs
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; L(geo.outputs['Backfacing'], q.inputs[0]); L(lp.outputs['Is Camera Ray'], q.inputs[1]); mx = N('ShaderNodeMixShader'); L(q.outputs[0], mx.inputs[0]); L(res, mx.inputs[1]); L(clear.outputs[0], mx.inputs[2]); res = mx.outputs[0]
    L(res, out.inputs[0]); return mt

for gi, g in enumerate(H['groups']):
    if g['material'] >= 0 and H['materials'][g['material']]['name'] in LOOK.get('skip', []): continue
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

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; s = H['sky']; im = bpy.data.images.new('sky', s['w'], s['h'], float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.minimum(buf(s, '<f4'), 40)); im.update(); im.pack()
e = w.node_tree.nodes.new('ShaderNodeTexEnvironment'); e.image = im; w.node_tree.links.new(e.outputs[0], w.node_tree.nodes['Background'].inputs[0])
if LOOK.get('env'):
    # A photographed sky and yard. Its own sun is taken out (ours casts the shadows) and it is turned so both suns agree.
    im = bpy.data.images.load(os.path.abspath(os.path.join(a.assets, LOOK['env']['file']))); W_, H_ = im.size; px = np.empty(W_ * H_ * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H_, W_, 4); lum = px[..., :3] @ np.float32((.2126, .7152, .0722)); by, bx = np.unravel_index(np.argmax(lum), lum.shape); top = np.percentile(lum[H_ // 2:], 98.5) * 1.5; px[..., :3] *= np.minimum(1, top / np.maximum(lum, 1e-6))[..., None]
    th = (np.arange(H_) + .5) / H_ * math.pi - math.pi / 2; lum = np.minimum(lum, top); irr = float((lum.mean(1) * np.maximum(np.sin(th), 0) * np.cos(th)).sum() * (math.pi / H_) * 2 * math.pi); sun = max(H['sun']['color']) or LOOK['env'].get('sun', 13)
    n = bpy.data.images.new('env', W_, H_, float_buffer=True); n.colorspace_settings.name = 'Linear Rec.709'; n.pixels.foreach_set(px.ravel()); n.update(); n.pack(); e.image = n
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
if a.shots:
    # Only the camera moves, so the scene is prepared once
    import time; os.makedirs(a.out, exist_ok=True); sc.render.use_persistent_data = True; T = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for q in json.load(open(a.shots)):
        f = f"{a.out}/{q['i']:03d}"
        if os.path.exists(f + '.npy'): continue
        t = time.time(); co.matrix_world = T @ Matrix(np.array(q['view']).reshape(4, 4).T.tolist()).inverted(); cam.shift_y = 0; cam.angle_y = 2 * math.atan(1 / q['proj'][5]); cam.dof.use_dof = q.get('blur', 0) > .02
        if cam.dof.use_dof: cam.dof.focus_distance = q['focus']; cam.dof.aperture_fstop = (cam.lens / 1000) / (.022 * q['blur'])
        sc.cycles.seed = q['i']; np.save(f + '.npy', np.minimum(raw(f), 6e4).astype(np.float16)); print(f"frame {q['i']} {time.time() - t:.1f}s", flush=True)
    sys.exit()

s = sc.render.image_settings; s.file_format = 'OPEN_EXR'; s.color_depth = '32'; s.color_mode = 'RGB'; sc.render.filepath = a.out + '.exr'; bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(a.out + '.exr'); im.colorspace_settings.name = 'Non-Color'; px = np.empty(a.w * a.h * 4, np.float32); im.pixels.foreach_get(px); x = np.maximum(px.reshape(a.h, a.w, 4)[::-1, :, :3].astype(np.float64), 0)

# Lens bloom, vignette and the site's film curve (same numbers as engine/film.ts)
def blur(v, r):
    for ax in (0, 1):
        k = np.exp(-np.arange(-2 * r, 2 * r + 1) ** 2 / (2 * r * r)); k /= k.sum(); v = np.apply_along_axis(lambda q: np.convolve(np.pad(q, 2 * r, mode='edge'), k, 'valid'), ax, v)
    return v
def grade(x, ex):
    small = x[:a.h // 8 * 8, :a.w // 8 * 8].reshape(a.h // 8, 8, a.w // 8, 8, 3).mean((1, 3)); hot = np.clip(small - 1.6 / ex, 0, 12 / ex); glow = np.stack([blur(hot[..., i], 3) * .6 + blur(hot[..., i], 11) * .4 for i in range(3)], -1); yy = np.clip((np.arange(a.h) + .5) / 8 - .5, 0, glow.shape[0] - 1); xx = np.clip((np.arange(a.w) + .5) / 8 - .5, 0, glow.shape[1] - 1)
    y0 = np.floor(yy).astype(int); x0 = np.floor(xx).astype(int); y1 = np.minimum(y0 + 1, glow.shape[0] - 1); x1 = np.minimum(x0 + 1, glow.shape[1] - 1); fy = (yy - y0)[:, None, None]; fx = (xx - x0)[None, :, None]
    x += .16 * ((glow[y0][:, x0] * (1 - fx) + glow[y0][:, x1] * fx) * (1 - fy) + (glow[y1][:, x0] * (1 - fx) + glow[y1][:, x1] * fx) * fy)
    v, u = np.mgrid[0:a.h, 0:a.w]; q = np.hypot(((u + .5) / a.w - .5) * min(a.w / a.h, 1.8) / 1.6, (v + .5) / a.h - .5) * 1.25; t = np.clip((q - .25) / .7, 0, 1); x *= (1 - .2 * t * t * (3 - 2 * t))[..., None]
    R = np.array([[.6274, .3293, .0433], [.0691, .9195, .0113], [.0164, .0880, .8956]]); Ri = np.array([[1.6605, -.5876, -.0728], [-.1246, 1.1329, -.0083], [-.0182, -.1006, 1.1187]])
    AI = np.array([[.856627153315983, .0951212405381588, .0482516061458583], [.137318972929847, .761241990602591, .101439036467562], [.11189821299995, .0767994186031903, .811302368396859]]); AO = np.array([[1.1271005818144368, -.11060664309660323, -.016493938717834573], [-.1413297634984383, 1.157823702216272, -.016493938717834257], [-.14132976349843826, -.11060664309660294, 1.2519364065950405]])
    x = np.maximum((x * ex * LOOK.get('white', (.955, 1, 1.085))) @ R.T, 0) @ AI.T; x = np.clip((np.log2(np.maximum(x, 1e-10)) + 12.47393) / 16.5, 0, 1); x2 = x * x; x4 = x2 * x2; x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232
    x = np.maximum(x, 0) ** 1.16; l = (x @ (.2126, .7152, .0722))[..., None]; x = l + (x - l) * 1.1; x = np.clip(np.maximum(x @ AO.T, 0) ** 2.2 @ Ri.T, 0, 1); x = np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
    return x

# Real bounce light can come out brighter or darker than the live view: hold the picture's mean brightness in a photographer's range
ex = C['exposure'] * a.exposure; tiny = x[:a.h // 8 * 8, :a.w // 8 * 8].reshape(a.h // 8, 8, a.w // 8, 8, 3).mean((1, 3)); full = (a.w, a.h); a.h, a.w = tiny.shape[:2]
if a.h >= 24:
    mean = lambda e: float((grade(tiny.copy(), e) @ (.2126, .7152, .0722)).mean()); m0 = mean(ex); goal = min(max(m0, a.lo), a.hi)
    if goal != m0:
        lo, hi = ex / 12, ex * 12
        for _ in range(18): mid = math.sqrt(lo * hi); lo, hi = (mid, hi) if mean(mid) < goal else (lo, mid)
        print(f'exposure {ex:.2f} -> {mid:.2f} (mean {m0:.2f} -> {goal:.2f})', flush=True); ex = mid
a.w, a.h = full; x = grade(x, ex)
o = bpy.data.images.new('o', a.w, a.h, alpha=False); o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(np.dstack([x[::-1], np.ones((a.h, a.w))]).astype(np.float32).ravel()); o.filepath_raw = a.out; o.file_format = 'PNG'; o.save()
import os; os.remove(a.out + '.exr'); print('saved', a.out, flush=True)
