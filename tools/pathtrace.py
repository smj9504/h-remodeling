"""Path-trace a scene exported by tools/export.ts.   python tools/pathtrace.py scene.bin out.png --w 1600 --h 1200 --spp 96
Needs the `bpy` package (Blender as a Python module). Same film curve as the site, so stills and live 3D match."""
import argparse, json, math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from film import crisp, expose, grade, settings

ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out')
for k, d in dict(w=1600, h=1200, spp=96, threads=0, exposure=1.0).items(): ap.add_argument('--' + k, type=type(d), default=d)
ap.add_argument('--look', default=''); ap.add_argument('--bal', default=''); ap.add_argument('--assets', default='.assets'); ap.add_argument('--straight', action='store_true'); ap.add_argument('--fast', action='store_true', help='for moving pictures: fewer bounces, no rounded edges'); ap.add_argument('--layers', action='store_true', help='light and surfaces separately, see layers()'); ap.add_argument('--remix', action='store_true'); ap.add_argument('--save', action='store_true'); ap.add_argument('--film', action='store_true', help='src and out are folders: render every moment of a strip as it arrives')
ap.add_argument('--picks', action='store_true', help='src and out are folders: render the same still with other materials as each file arrives, and measure where each part (slot) of the room shows. For tools/layers.py and tools/shapes.py')
ap.add_argument('--pieces', action='store_true', help='with --picks, for a room whose things keep their shape: <part>-<option> is rendered only around where that part shows in `base`, the rest is taken from there')
ap.add_argument('--turn', default='', help='left,right in degrees: a picture to look around in. It shows everything between so far left and right of where the camera looks, wrapped around it like a cylinder')
ap.add_argument('--cam', default='', help='x,y,z,x,y,z,fov: another camera, for a try-out: position, look-at, field of view from top to bottom')
ap.add_argument('--dim', default='', help='with --picks: names, separated by commas, that are rendered a second time without the LED strips')
a = ap.parse_args()
# Photographic look: scanned materials and a photographed sky (tools/look.json). Without it, only the scene's own surfaces are used.
LOOK = json.load(open(a.look)) if a.look else {'materials': {}, 'skip': []}
# Balance of light: how strong lamps, hidden strips, glowing things, sky and sun are next to each other in each place, the way a photographer
# turns the ceiling lights down and lets the windows do the work (tools/look.json, "rooms"). --bal overrides it for a try-out.
FORCE = {k: float(v) for k, v in (q.split(':') for q in a.bal.split(',') if q)}; BAL = {}
bpy.ops.wm.read_factory_settings()
import addon_utils; addon_utils.enable('cycles')
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; c = sc.cycles
c.device = 'CPU'; c.filter_width = 1.7; c.samples = a.spp; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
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
    d = os.path.join(a.assets, name); r = {}; d = d if os.path.isdir(d) else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'stone', name)  # slabs drawn for this site
    for f in sorted(os.listdir(d)):
        for k, tag in (('col', ('_Color', '_diff')), ('rough', ('_Roughness', '_rough')), ('nrm', ('_NormalGL', '_nor_gl'))):
            if any(t in f for t in tag) and k not in r: r[k] = bpy.data.images.load(os.path.abspath(os.path.join(d, f))); r[k].colorspace_settings.name = 'sRGB' if k == 'col' else 'Non-Color'
    for k in ('col', 'rough'):
        if k in r: q = r[k].copy(); q.scale(64, 64); px = np.array(q.pixels[:]).reshape(-1, 4)[:, :3]; r[k + 'Mean'] = (np.where(px <= .04045, px / 12.92, ((px + .055) / 1.055) ** 2.4) if k == 'col' else px).mean(0); bpy.data.images.remove(q)
    scans[name] = r; return r
def balance():
    p = settings(LOOK, H.get('places')); BAL.clear(); BAL.update(p | {'dust': H.get('dusty') or 0} | FORCE)
def per(room, k):
    """A lamp keeps the setting of its own room, also when seen from another"""
    return FORCE.get(k, settings(LOOK, ([q for q in H.get('places') or [] if q[0].split('/')[0] == room] or [[room, 1]]) + [q for q in H.get('places') or [] if q[0] == 'site'])[k] if room else BAL[k])
def average(t):
    """Average of an exported picture (raw bytes)"""
    return means[t]

def dusted(mt, res, m):
    """Gypsum and mortar dust of a building site: a film on everything that faces up, thick and thin in patches, with grit in it; a little clings to upright faces. How much there is comes with each moment."""
    T = mt.node_tree; N = T.nodes.new; L = T.links.new
    def math_(op, x, y=None, z=None, clamp=False):
        q = N('ShaderNodeMath'); q.operation = op; q.use_clamp = clamp
        for i, v in enumerate((x, y, z)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: L(v, q.inputs[i])
        return q.outputs[0]
    def ramp(x, lo, hi, o0=0, o1=1):
        q = N('ShaderNodeMapRange'); q.interpolation_type = 'SMOOTHSTEP'; q.inputs['From Min'].default_value = lo; q.inputs['From Max'].default_value = hi; q.inputs['To Min'].default_value = o0; q.inputs['To Max'].default_value = o1; L(x, q.inputs[0]); return q.outputs[0]
    def noise(scale, detail, rough=.6, stretch=None):
        q = N('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; q.inputs['Roughness'].default_value = rough; q.inputs['Distortion'].default_value = .6; co = geo.outputs['Position']
        if stretch: mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L(co, mp.inputs[0]); co = mp.outputs[0]
        L(co, q.inputs['Vector']); return q.outputs[0]
    geo = N('ShaderNodeNewGeometry'); xyz = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], xyz.inputs[0]); up = ramp(xyz.outputs[2], .3, .95)
    amount = N('ShaderNodeValue'); amount.name = 'dusty'; amount.outputs[0].default_value = BAL['dust']; mt['dusty'] = 1
    big, fine, grit = noise(1.1, 9, .68), noise(26, 5), noise(210, 2, .5)
    film = math_('ADD', ramp(big, .36, .66, .28, .92), ramp(fine, .4, .75, -.12, .2)); film = math_('ADD', film, ramp(grit, .55, .72, 0, .16)); side = math_('MULTIPLY', ramp(noise(3.2, 7, .7, (1, 1, .45)), .42, .75), .12 if max(m['color']) <= .02 else .5 if m['name'] == 'plain' else .15 if m['name'] == 'drywall' else .2)
    f = N('ShaderNodeMix'); f.data_type = 'FLOAT'; L(up, f.inputs[0]); L(side, f.inputs[2]); L(film, f.inputs[3]); f = math_('MULTIPLY', f.outputs[0], amount.outputs[0], clamp=True)
    if m['name'] == 'plain' and max(m['color']) > .02:
        # Tools and cans that have been on a hundred sites: scratches along and across, splashes of mud and paint
        scuff = math_('MAXIMUM', ramp(noise(9, 6, .75, (1, 1, 7)), .6, .72, 0, .55), math_('MAXIMUM', ramp(noise(9, 6, .75, (6, 6, 1)), .63, .75, 0, .5), ramp(noise(34, 2, .4), .7, .73, 0, .85))); f = math_('MAXIMUM', f, math_('MULTIPLY', scuff, math_('MINIMUM', amount.outputs[0], .8)))
    # Only the room itself: not the garden seen through its windows
    cam = N('ShaderNodeCameraData'); f = math_('MULTIPLY', f, ramp(cam.outputs['View Distance'], 6.5, 8, 1, 0))
    c = N('ShaderNodeMix'); c.data_type = 'RGBA'; c.inputs[6].default_value = (.255, .232, .2, 1); c.inputs[7].default_value = (.5, .475, .43, 1); sand = noise(620, 2, .55); L(math_('ADD', math_('ADD', ramp(big, .3, .62, .25, .8), ramp(grit, .35, .75, -.22, .24)), ramp(sand, .3, .7, -.3, .3), clamp=True), c.inputs[0])
    # What clings to a wall is darker: hands, old glue, the outline of what hung there
    v = N('ShaderNodeMix'); v.data_type = 'RGBA'; v.inputs[6].default_value = (.23, .2, .165, 1) if m['name'] == 'drywall' else (.36, .33, .285, 1); L(up, v.inputs[0]); L(c.outputs[2], v.inputs[7]); c = v
    d = N('ShaderNodeBsdfDiffuse'); d.inputs['Roughness'].default_value = 1; L(c.outputs[2], d.inputs[0]); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .8; bp.inputs['Distance'].default_value = .0014; L(math_('ADD', math_('ADD', grit, math_('MULTIPLY', fine, 2)), math_('MULTIPLY', sand, .5)), bp.inputs['Height']); L(bp.outputs[0], d.inputs['Normal'])
    mx = N('ShaderNodeMixShader'); L(f, mx.inputs[0]); L(res, mx.inputs[1]); L(d.outputs[0], mx.inputs[2]); return mx.outputs[0]
def material(m, i, tinted):
    mt = bpy.data.materials.new(f"{i}-{m['name']}"); mt.use_nodes = True; T = mt.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new
    out = N('ShaderNodeOutputMaterial'); geo = N('ShaderNodeNewGeometry'); lp = N('ShaderNodeLightPath'); clear = N('ShaderNodeBsdfTransparent')
    if m['name'] == 'wash':
        # Light of a hidden strip on the surface behind it: added to what is there, seen by the camera only
        va = N('ShaderNodeVertexColor'); va.layer_name = 'col'; q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.clamp_result = False; q.inputs[0].default_value = 1; q.inputs[7].default_value = (*m['color'], 1); L(va.outputs[0], q.inputs[6])
        e = N('ShaderNodeEmission'); L(q.outputs[2], e.inputs[0]); L(lp.outputs['Is Camera Ray'], e.inputs[1]); ad = N('ShaderNodeAddShader'); L(e.outputs[0], ad.inputs[0]); L(clear.outputs[0], ad.inputs[1]); L(ad.outputs[0], out.inputs[0]); return mt
    if m['name'] == 'flame':
        # A sheet of fire adds its light to what is behind it. Mirrors nearby show it too, a little weaker; what it throws on the room comes from a lamp in the same place
        va = N('ShaderNodeVertexColor'); va.layer_name = 'col'; q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.clamp_result = False; q.inputs[0].default_value = 1; q.inputs[7].default_value = (*m['color'], 1); L(va.outputs[0], q.inputs[6])
        see = N('ShaderNodeMath'); see.operation = 'MULTIPLY_ADD'; see.inputs[1].default_value = .7; L(lp.outputs['Is Glossy Ray'], see.inputs[0]); L(lp.outputs['Is Camera Ray'], see.inputs[2])
        e = N('ShaderNodeEmission'); L(q.outputs[2], e.inputs[0]); L(see.outputs[0], e.inputs[1]); ad = N('ShaderNodeAddShader'); L(e.outputs[0], ad.inputs[0]); L(clear.outputs[0], ad.inputs[1]); L(ad.outputs[0], out.inputs[0]); return mt
    if m['glass']:
        # Thin clear wall, seen the same from both sides: nearly the colour of what is behind it, a mirror film that strengthens at grazing angles, and a darker line where one looks along it
        def mt_(op, x, y=None, z=None, clamp=False):
            q = N('ShaderNodeMath'); q.operation = op; q.use_clamp = clamp
            for i, v in enumerate((x, y, z)):
                if v is None: continue
                if isinstance(v, (int, float)): q.inputs[i].default_value = v
                else: L(v, q.inputs[i])
            return q.outputs[0]
        g = N('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = m['rough']; isc = mt_('SUBTRACT', 1, lp.outputs['Is Shadow Ray'])
        if m['name'] == 'paneGlass' and a.look:
            clear.inputs[0].default_value = (.72, .77, .75, 1)  # live it only adds a mirror picture; here one looks through it at the curtains
            f = N('ShaderNodeFresnel'); f.inputs[0].default_value = 1.5; f = mt_('MULTIPLY_ADD', f.outputs[0], 1.7, .06, True)
            t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 1.6; t.inputs['Detail'].default_value = 1; L(N('ShaderNodeNewGeometry').outputs['Position'], t.inputs['Vector']); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .25; bp.inputs['Distance'].default_value = .012; L(t.outputs[0], bp.inputs['Height']); L(bp.outputs[0], g.inputs['Normal'])
        else:
            d = N('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; L(geo.outputs['Normal'], d.inputs[0]); L(geo.outputs['Incoming'], d.inputs[1]); side = mt_('SUBTRACT', 1, mt_('ABSOLUTE', d.outputs['Value']), clamp=True)
            f = mt_('MINIMUM', mt_('MULTIPLY_ADD', mt_('POWER', side, 5), 1.5, .07), .82)
            k = 1 - m['opacity'] * .12; body = [(1 - (1 - v) * min(1, m['opacity'] * 1.5)) * k for v in m['color']]; q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.inputs[6].default_value = (*body, 1); q.inputs[7].default_value = (*[v * .3 for v in body], 1); L(mt_('MULTIPLY', mt_('POWER', side, 4), isc), q.inputs[0]); L(q.outputs[2], clear.inputs[0])
        mx = N('ShaderNodeMixShader'); L(mt_('MULTIPLY', f, isc), mx.inputs[0]); L(clear.outputs[0], mx.inputs[1]); L(g.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0]); q = N('ShaderNodeOutputAOV'); q.aov_name = 'pane'; q.inputs['Value'].default_value = 1; return mt
    b = N('ShaderNodeBsdfPrincipled'); uv = N('ShaderNodeUVMap')
    def tex(k):
        if m[k] < 0: return None
        x = N('ShaderNodeTexImage'); x.image = imgs[m[k]]; x.interpolation = 'Cubic'; L(uv.outputs[0], x.inputs[0]); return x
    S = LOOK['materials'].get(m['name']); A = scan(S['set']) if S and S.get('set') and m.get('tile') else None; col = None
    def photo(k):
        x = N('ShaderNodeTexImage'); x.image = A[k]; x.interpolation = 'Cubic'; x.extension = 'MIRROR' if S.get('mirror') else 'REPEAT'; mp = N('ShaderNodeMapping'); z = S['size']; zu, zv = z if isinstance(z, list) else (z, z); mp.inputs['Scale'].default_value = (m['tile'][0] / zu, m['tile'][1] / zv, 1)
        if S.get('turn'): mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2)
        L(uv.outputs[0], mp.inputs[0]); L(mp.outputs[0], x.inputs[0]); return x
    # Satin metal: the brush marks are far finer than a pixel here and would turn into something like wood grain, so only their average is kept
    satin = a.look and m['name'] in LOOK.get('satin', []) and m['map'] >= 0 and m['orm'] >= 0
    tm = None if satin or A and 'col' in A and not S.get('keep') else tex('map')
    if A and not tm:
        # Real grain and pores, pulled toward the colour the design calls for
        want = average(m['map']) ** 2.2; k = (want / np.maximum(A['colMean'], 1e-3)) ** S.get('tint', 0.75); q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.inputs[0].default_value = 1; L(photo('col').outputs[0], q.inputs[6]); q.inputs[7].default_value = (*k, 1); q.clamp_result = False; col = q.outputs[2]
        if 'contrast' in S: q = N('ShaderNodeMix'); q.data_type = 'RGBA'; q.inputs[0].default_value = S['contrast']; q.inputs[6].default_value = (*(A['colMean'] * k), 1); L(col, q.inputs[7]); col = q.outputs[2]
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
    worn = LOOK.get('worn', {}).get(m['name']) if a.look else None
    if worn:
        # Weather and use: broad patches, and streaks that run down walls. worn = [how much, streaks 0..1]
        co = N('ShaderNodeNewGeometry').outputs['Position']; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = .9; t.inputs['Detail'].default_value = 7; t.inputs['Roughness'].default_value = .62; L(co, t.inputs['Vector'])
        mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (7, 7, .35); L(co, mp.inputs[0]); u = N('ShaderNodeTexNoise'); u.inputs['Scale'].default_value = 1; u.inputs['Detail'].default_value = 5; L(mp.outputs[0], u.inputs['Vector'])
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY_ADD'; q.inputs[1].default_value = worn[1]; L(u.outputs[0], q.inputs[0]); L(t.outputs[0], q.inputs[2]); r = N('ShaderNodeMapRange'); mid = .5 + .5 * worn[1]; r.inputs['From Min'].default_value = mid - .2; r.inputs['From Max'].default_value = mid + .2; r.inputs['To Min'].default_value = 1 - worn[0]; r.inputs['To Max'].default_value = 1; L(q.outputs[0], r.inputs[0])
        cc = N('ShaderNodeCombineColor'); g_ = N('ShaderNodeMath'); g_.operation = 'POWER'; g_.inputs[1].default_value = 1.15; L(r.outputs[0], g_.inputs[0]); h_ = N('ShaderNodeMath'); h_.operation = 'POWER'; h_.inputs[1].default_value = 1.6; L(r.outputs[0], h_.inputs[0]); L(r.outputs[0], cc.inputs[0]); L(g_.outputs[0], cc.inputs[1]); L(h_.outputs[0], cc.inputs[2]); col = mul(col, node=cc.outputs[0])
    L(col, b.inputs['Base Color'])
    o = None if satin else tex('orm'); b.inputs['Roughness'].default_value = m['rough']; b.inputs['Metallic'].default_value = m['metal']
    if satin:
        r = m['rough'] * average(m['orm'])[1]; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 6; t.inputs['Detail'].default_value = 5; L(N('ShaderNodeNewGeometry').outputs['Position'], t.inputs['Vector'])
        q = N('ShaderNodeMapRange'); q.inputs['To Min'].default_value = r * .88; q.inputs['To Max'].default_value = min(1, r * 1.14); L(t.outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs['Roughness'])
        if m['name'] == 'steel':
            # Fine level grain draws every reflection out up and down. Part of the light is scattered by the grain itself: without it so few samples end in blotches
            up = N('ShaderNodeCombineXYZ'); up.inputs[0].default_value = .03; up.inputs[1].default_value = .05; up.inputs[2].default_value = 1; b.inputs['Anisotropic'].default_value = .6; L(up.outputs[0], b.inputs['Tangent']); T.links.remove(b.inputs['Roughness'].links[0]); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m['metal'] * .7
    if o:
        s = N('ShaderNodeSeparateColor'); L(o.outputs[0], s.inputs[0])
        for ch, k, inp in ((1, 'rough', 'Roughness'), (2, 'metal', 'Metallic')): q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; q.inputs[1].default_value = m[k]; L(s.outputs[ch], q.inputs[0]); L(q.outputs[0], b.inputs[inp])
    if A and 'rough' in A:
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.use_clamp = True; q.inputs[1].default_value = S.get('rough', 1) * m['rough'] * (average(m['orm'])[1] if o else 1) / max(A['roughMean'][0], .02); L(photo('rough').outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs['Roughness'])
        if 'finish' in S:
            # Varnished floor: how matt it is on average, and where feet have dulled it
            q.inputs[1].default_value = S['finish'] / max(A['roughMean'][0], .02); t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 1.3; t.inputs['Detail'].default_value = 6; L(N('ShaderNodeNewGeometry').outputs['Position'], t.inputs['Vector']); w = N('ShaderNodeMapRange'); w.inputs['From Min'].default_value = .3; w.inputs['From Max'].default_value = .7; w.inputs['To Min'].default_value = .84; w.inputs['To Max'].default_value = 1.22; L(t.outputs[0], w.inputs[0]); z = N('ShaderNodeMath'); z.operation = 'MULTIPLY'; L(q.outputs[0], z.inputs[0]); L(w.outputs[0], z.inputs[1]); q = N('ShaderNodeMath'); q.operation = 'MULTIPLY_ADD'; q.inputs[1].default_value = .55; q.inputs[2].default_value = .45 * S['finish']; L(z.outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs['Roughness'])
    nm = None if satin else photo('nrm') if A and 'nrm' in A else tex('normalMap'); hard = a.look and not m['doubleSided'] and m['name'] not in LOOK.get('soft', []); last = None
    if a.look and m['name'] in LOOK.get('painted', ['plain']) and m['metal'] < .3:
        # Nothing painted or cast is perfectly even: faint roller texture and patches of handling
        co = N('ShaderNodeNewGeometry').outputs['Position']; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 420; t.inputs['Detail'].default_value = 3; L(co, t.inputs['Vector']); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .05; bp.inputs['Distance'].default_value = .0006; L(t.outputs[0], bp.inputs['Height']); last = bp.outputs[0]
        t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 5; t.inputs['Detail'].default_value = 6; L(co, t.inputs['Vector']); r = N('ShaderNodeMapRange'); r.inputs['To Min'].default_value = m['rough'] * .82; r.inputs['To Max'].default_value = min(1, m['rough'] * 1.22); L(t.outputs[0], r.inputs[0]); L(r.outputs[0], b.inputs['Roughness'])
    fold = LOOK.get('folds', {}).get(m['name']) if a.look else None
    if fold:
        # Cloth and hide never lie perfectly smooth: soft creases, [how many per metre, how deep in metres]
        co = N('ShaderNodeNewGeometry').outputs['Position']; t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = fold[0]; t.inputs['Detail'].default_value = 3; t.inputs['Roughness'].default_value = .45; t.inputs['Distortion'].default_value = 1.4; L(co, t.inputs['Vector']); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = 1; bp.inputs['Distance'].default_value = fold[1]; L(t.outputs[0], bp.inputs['Height'])
        if nm: x = N('ShaderNodeNormalMap'); x.inputs[0].default_value = S.get('normal', 1) if A else m['normal']; L(nm.outputs[0], x.inputs[1]); L(x.outputs[0], bp.inputs['Normal']); nm = None
        last = bp.outputs[0]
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
    if max(m['emissive']) > 0: b.inputs['Emission Color'].default_value = (*[v / max(m['emissive']) for v in m['emissive']], 1); b.inputs['Emission Strength'].default_value = max(m['emissive']) * BAL['glow']; b.name = 'glows'; mt['glow'] = max(m['emissive'])
    if max(m['emissive']) > 0 and a.look:
        # A lamp itself is far beyond white in the picture. Seen directly it is held a little above white, or its outline would come out in steps
        mt['held'] = LOOK.get('cap', {}).get(m['name'], 0); cap = N('ShaderNodeMath'); cap.operation = 'MINIMUM'; cap.name = 'seen'; cap.inputs[1].default_value = LOOK.get('cap', {}).get(m['name'], BAL['cap']); q = N('ShaderNodeMix'); q.data_type = 'FLOAT'; full = N('ShaderNodeValue'); full.name = 'full'; full.outputs[0].default_value = max(m['emissive']) * BAL['glow']; L(full.outputs[0], cap.inputs[0]); L(lp.outputs['Is Camera Ray'], q.inputs[0]); L(full.outputs[0], q.inputs[2]); L(cap.outputs[0], q.inputs[3]); L(q.outputs[0], b.inputs['Emission Strength'])
        if m['name'] == 'opal':
            # Milk glass around a bulb: brightest in the middle, thinner toward the rim. Seen by the camera only, the light it gives stays as it is
            fa = N('ShaderNodeLayerWeight'); fa.inputs[0].default_value = .5; b.inputs['Base Color'].default_value = (*[v * .4 for v in m['color']], 1); T.links.remove(b.inputs['Base Color'].links[0]); r = N('ShaderNodeMapRange'); r.inputs['From Min'].default_value = 0; r.inputs['From Max'].default_value = .85; r.inputs['To Min'].default_value = 1.9; r.inputs['To Max'].default_value = .3; L(fa.outputs['Facing'], r.inputs[0])
            h_ = N('ShaderNodeMath'); h_.operation = 'MULTIPLY'; L(cap.outputs[0], h_.inputs[0]); L(r.outputs[0], h_.inputs[1]); L(h_.outputs[0], q.inputs[3])
    b.inputs['Alpha'].default_value = m['opacity']; res = b.outputs[0]
    if a.look and H.get('dusty') is not None and m['opacity'] == 1 and max(m['emissive']) == 0 and not m.get('cut') and m['name'] not in LOOK.get('clean', []): res = dusted(mt, res, m)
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
        if kind in ('blade', 'small', 'broad') and a.look:
            # Dry patches in the lawn, and hedges that have grown since they were clipped
            D = D.copy(); R = np.random.default_rng(11); q = D[:, [0, 2]]; f = sum(np.sin(q @ R.normal(0, w, 2) + R.uniform(0, 6)) for w in (.5, .9, 1.7, 3.1, 5)) / 5; dry = np.clip(f * 1.3 + R.normal(0, .22, len(D)), -1, 1)[:, None]; D[:, 10:13] *= 1 + dry * ((.3, .1, .05) if kind == 'blade' else (.16, .08, .04))
            if kind != 'blade': D[:, :3] += R.normal(0, .16, (len(D), 3)) * D[:, 7:8]; D[:, 7:10] *= R.uniform(.8, 1.25, (len(D), 1))
        if kind.startswith('lobed'): D = D.copy(); D[:, :3] += np.random.default_rng(3).normal(0, .8, (len(D), 3)) * D[:, 7:8]  # loosens the crown
        if kind not in sprouts: sprouts[kind] = sprout(kind)
        V, F, K = sprouts[kind]; turn = lambda P: P[:, [0, 2, 1]] * (1, -1, 1)
        me = bpy.data.meshes.new('sprout'); me.from_pydata(turn(V).tolist(), [], F.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.attributes.new('k', 'FLOAT', 'POINT').data.foreach_set('value', K.astype(np.float32)); one = bpy.data.objects.new('sprout', me); sc.collection.objects.link(one); one.hide_render = True
        mt = bpy.data.materials.new('plant'); mt.use_nodes = True; T = mt.node_tree; T.nodes.clear(); N = T.nodes.new; L = T.links.new; at = N('ShaderNodeAttribute'); at.attribute_type = 'INSTANCER'; at.attribute_name = 'tint'; kk = N('ShaderNodeAttribute'); kk.attribute_name = 'k'
        # A little drier and less even than the painted cards of the live scene: lawns and crowns are olive, not emerald
        base = (.37, .385, .19) if kind == 'blade' else (.375, .405, .22); s = N('ShaderNodeVectorMath'); s.operation = 'SCALE'; L(at.outputs['Vector'], s.inputs[0]); L(kk.outputs['Fac'], s.inputs['Scale']); c = N('ShaderNodeVectorMath'); c.operation = 'MULTIPLY'; c.inputs[1].default_value = base; L(s.outputs[0], c.inputs[0]); th = N('ShaderNodeVectorMath'); th.operation = 'MULTIPLY'; th.inputs[1].default_value = (1.5, 1.45, .7); L(c.outputs[0], th.inputs[0])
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
    global co, cam, C; balance()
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
        # Faces without any area (tips of fibres, corners folded flat) crash the normals below
        T = I.reshape(-1, 3); flat = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) < 1e-13
        if flat.any(): I = T[~flat].ravel()
        if not len(I): continue
        Q[np.abs(Q).sum(1) < 1e-6] = (0, 0, 1)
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

    # Parts that stay from earlier moments still have to follow the balance of light
    for mt in bpy.data.materials:
        if 'glow' in mt: e = mt.node_tree.nodes['full'].outputs[0] if 'full' in mt.node_tree.nodes else mt.node_tree.nodes['glows'].inputs['Emission Strength']; v = mt['glow'] * BAL['glow']; e.default_value = v if abs(e.default_value - v) > 1e-4 * v else e.default_value
        if 'glow' in mt and 'seen' in mt.node_tree.nodes: e = mt.node_tree.nodes['seen'].inputs[1]; v = mt.get('held') or BAL['cap']; e.default_value = v if abs(e.default_value - v) > .01 * v else e.default_value
        if 'dusty' in mt: e = mt.node_tree.nodes['dusty'].outputs[0]; e.default_value = BAL['dust'] if abs(e.default_value - BAL['dust']) > .004 else e.default_value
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
        mp = w.node_tree.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, have - want + math.radians(LOOK['env'].get('turn', 0))); tc = w.node_tree.nodes.new('ShaderNodeTexCoord'); w.node_tree.links.new(tc.outputs['Generated'], mp.inputs[0]); w.node_tree.links.new(mp.outputs[0], e.inputs[0]); w.node_tree.nodes['Background'].inputs[1].default_value = LOOK['env'].get('share', .2) * sun / max(irr, 1e-6) * BAL['env']
    def light(kind, pos, d, rgb, k):
        l = bpy.data.lights.new(kind, kind); m = max(rgb) or 1; l.color = [v / m for v in rgb]; l.energy = m * k; o = bpy.data.objects.new(kind, l); o.location = zup(pos); o.rotation_euler = zup(d).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o); return l
    if max(H['sun']['color']) > 0: light('SUN', (0, 0, 0), [-v for v in H['sun']['dir']], H['sun']['color'], BAL['sun']).angle = 0.012
    # Recessed lights: every one is a bright disc of its own that shines wide, none exactly as strong as the next, so walls get their scallops and floors their pools
    own = {q['room'] for q in H.get('cans', [])}
    for i, q in enumerate(H.get('cans', [])):
        p = q['pos']; k = 1 + .09 * math.sin(i * 12.9898 + 4.1); l = light('AREA', [p[0], p[1] - .007, p[2]], (0, -1, 0), q['color'], math.pi * k * per(q['room'], 'cans')); l.shape = 'DISK'; l.size = .13; l.spread = 2 * q['angle']; l.name = 'can'
        for o in sc.objects:
            if o.data == l: o.visible_camera = False
    for q in H['lamps']:
        if q.get('stand') and q.get('room') in own: continue
        l = light('SPOT', q['pos'], [t - p for t, p in zip(q['target'], q['pos'])], q['color'], 4 * math.pi * LOOK.get('lamps', 1) * per(q.get('room'), 'lamps')); l.spot_size = min(math.pi, 2 * q['angle']); l.spot_blend = q['penumbra']; l.shadow_soft_size = 0.045

    for q in H.get('strips', []):
        A, B = zup(q['a']), zup(q['b']); L_ = (B - A).length; l = bpy.data.lights.new('led', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = L_, 0.008; m = max(q['color']) or 1; l.color = [v / m for v in q['color']]
        # The live shader adds irradiance color * (view factor of a line), i.e. radiant intensity `color` per metre
        f = zup(q['face']) if q.get('face') and any(q['face']) else None; l.energy = m * math.pi * L_ * (1 if f else 1.57) * per(q.get('room'), 'strips')
        for d in ([f] if f else [Vector((0, 0, -1)), Vector((0, 0, 1))] if abs((B - A).normalized().z) < 0.9 else [Vector((1, 0, 0)), Vector((-1, 0, 0))]):
            o = bpy.data.objects.new('led', l); X = (B - A).normalized(); Z = -(d - X * d.dot(X)).normalized(); Y = Z.cross(X); o.matrix_world = Matrix.Translation((A + B) / 2) @ Matrix((X, Y, Z)).transposed().to_4x4(); o.visible_camera = False; sc.collection.objects.link(o)

    C = H['camera']
    if a.cam: q = [float(v) for v in a.cam.split(',')]; C |= dict(pos=q[:3], look=q[3:6], fov=q[6], blur=0)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 24; cam.angle_y = math.radians(C['fov']); cam.clip_start = 0.03; cam.clip_end = 500
    co.location = zup(C['pos']); co.rotation_euler = (zup(C['look']) - zup(C['pos'])).to_track_quat('-Z', 'Y').to_euler()
    if a.straight:
        # Architectural photographs keep verticals vertical: level the camera and shift the lens instead of tilting it
        f = (zup(C['look']) - zup(C['pos'])).normalized(); flat = Vector((f.x, f.y, 0)); co.rotation_euler = flat.to_track_quat('-Z', 'Y').to_euler(); cam.shift_y = (f.z / flat.length) * cam.lens / cam.sensor_height
    if a.turn:
        # What a level camera with a shifted lens sees from top to bottom, carried on around it: verticals stay upright and straight, and the page can lay it out flat again
        l, r = (math.radians(float(v)) for v in a.turn.split(',')); f = (zup(C['look']) - zup(C['pos'])).normalized(); flat = Vector((f.x, f.y, 0)); up = f.z / flat.length; t = math.tan(math.radians(C['fov']) / 2)
        flat.rotate(Matrix.Rotation((l - r) / 2, 3, 'Z')); co.rotation_euler = flat.to_track_quat('-Z', 'Y').to_euler(); cam.type = 'PANO'; cam.panorama_type = 'CENTRAL_CYLINDRICAL'; cam.central_cylindrical_radius = 1; C['blur'] = 0
        cam.central_cylindrical_range_u_min, cam.central_cylindrical_range_u_max, cam.central_cylindrical_range_v_min, cam.central_cylindrical_range_v_max = -(l + r) / 2, (l + r) / 2, up - t, up + t
    if C['blur'] > 0.02: cam.dof.use_dof = True; cam.dof.focus_distance = C['focus']; cam.dof.aperture_fstop = (cam.lens / 1000) / (0.022 * C['blur'])


def kind_of_file(k):
    """Blender 5 asks first whether a file holds one picture or many"""
    s = sc.render.image_settings
    if hasattr(s, 'media_type'): s.media_type = k
    return s
def raw(path):
    s = kind_of_file('IMAGE'); s.file_format = 'OPEN_EXR'; s.color_depth = '32'; s.color_mode = 'RGB'; sc.render.filepath = path + '.exr'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path + '.exr'); im.colorspace_settings.name = 'Non-Color'; px = np.empty(a.w * a.h * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); os.remove(path + '.exr'); return np.maximum(px.reshape(a.h, a.w, 4)[::-1, :, :3], 0)
PASSES = ['diffuse_direct', 'diffuse_indirect', 'diffuse_color', 'glossy_direct', 'glossy_indirect', 'glossy_color', 'transmission_direct', 'transmission_indirect', 'transmission_color', 'emit', 'environment', 'normal']
def passes(path):
    """All pictures in one file by their short names. Blender 5 keeps every pass in a part of its own and writes the names out"""
    import OpenEXR; f = OpenEXR.File(path + '.exr', separate_channels=True); ch = {k: v for part in f.parts for k, v in part.channels.items()}; os.remove(path + '.exr'); names = {}
    for k in ch:
        n = k.split('.', 1)[1]
        for long, short in (('Diffuse ', 'Diff'), ('Glossy ', 'Gloss'), ('Transmission ', 'Trans'), ('Color.', 'Col.'), ('Indirect.', 'Ind.'), ('Direct.', 'Dir.'), ('Emission.', 'Emit.'), ('Environment.', 'Env.')): n = n.replace(long, short)
        names[n] = k
    return ch, names
def layers(path):
    """Light and surfaces separately: only the light is cleaned of noise, so grain, weave and veins stay as sharp as they were seen"""
    from clean import clean, aux
    v = sc.view_layers[0]; c.use_denoising = False
    for k in PASSES: setattr(v, 'use_pass_' + k, True)
    v.cycles.denoising_store_passes = True
    if 'pane' not in v.aovs: q = v.aovs.add(); q.name = 'pane'; q.type = 'VALUE'
    s = kind_of_file('MULTI_LAYER_IMAGE'); s.file_format = 'OPEN_EXR_MULTILAYER'; s.color_depth = '32'; s.exr_codec = 'NONE'; sc.render.filepath = path + '.exr'; bpy.ops.render.render(write_still=True)
    ch, names = passes(path)
    def get(n):
        t = 'RGB' if n + '.R' in names else 'XYZ'; return np.stack([ch[names[f'{n}.{q}']].pixels for q in t], -1).astype(np.float32)
    P = {n: get(n) for n in [f'{a_}{b_}' for a_ in ('Diff', 'Gloss', 'Trans') for b_ in ('Col', 'Dir', 'Ind')] + ['Emit', 'Env', 'Denoising Normal']}; P['pane'] = next(ch[k].pixels for n, k in names.items() if n.split('.')[0] == 'pane').astype(np.float32)[..., None]
    if a.save: np.savez(path + '-passes.npz', **{n: x.astype(np.float16) for n, x in P.items()})
    return develop(P)
def develop(P):
    from clean import clean, aux
    # Seen through glass, a surface is mixed with what the glass mirrors, and that mix is a matter of chance: there the surfaces are cleaned too
    pane = np.clip(P['pane'] * 20, 0, 1); names = ('Diff', 'Gloss', 'Trans'); C_ = {n: aux(P[n + 'Col']) for n in names}; al, no = aux(np.clip(sum(P[n + 'Col'] for n in names), 0, 1)), aux(P['Denoising Normal'], b'normal'); one = np.ones_like(al)
    # So it is along every outline: with a handful of samples a pixel there is by chance more of one thing or of the other, and the outline comes out dotted
    def step(x): return np.max([np.abs(np.roll(x, -1, ax) - np.roll(x, 1, ax)).max(2) for ax in (0, 1)], 0)
    rim = np.maximum(np.clip((step(al) - .1) / .14, 0, 1), np.clip((step(no) - .22) / .3, 0, 1)); rim = np.max([np.roll(rim, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)], 0)[..., None]; w = np.maximum(np.maximum(rim, pane), .35)
    # Everywhere else the real weave and grain stay, short of single stray specks
    col = {n: np.clip(P[n + 'Col'], C_[n] * .7 - .03, C_[n] * 1.35 + .03) * (1 - w) + C_[n] * w for n in names}
    # Single dots of sky are light seen through a hairline joint between two parts, not a window
    lit = P['Env'].max(2) > .02; near = sum(np.roll(lit, (i, j), (0, 1)).astype(np.int8) for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j); env = np.minimum(P['Env'] * (near > 1)[..., None], 200); q = np.maximum(rim, pane); soft = lambda x: x * (1 - q) + clean(x) * q if x.max() > 0 and q.max() > 0 else x
    tot = soft(np.minimum(P['Emit'], 200)) + soft(env)
    for n in names:
        lit = P[n + 'Dir'] + P[n + 'Ind']
        if lit.max() > 0: tot = tot + col[n] * np.maximum(clean(np.minimum(lit, 200), al if n != 'Diff' else one, no, exact=True), 0)
    return np.maximum(tot, 0)
def remix(path):
    """One picture per kind of light (sun, sky, lamps, strips, glowing things), to find the right balance without rendering again"""
    from clean import clean, aux
    v = sc.view_layers[0]; c.use_denoising = False; v.cycles.denoising_store_passes = True
    for n in ('sun', 'env', 'lamps', 'strips', 'glow', 'cans'): v.lightgroups.add(name=n)
    sc.world.lightgroup = 'env'
    for o in sc.objects:
        if o.type == 'LIGHT': o.lightgroup = 'cans' if o.data.name.startswith('can') else {'SUN': 'sun', 'SPOT': 'lamps', 'AREA': 'strips'}[o.data.type]
        elif o.type == 'MESH': o.lightgroup = 'glow'
    s = kind_of_file('MULTI_LAYER_IMAGE'); s.file_format = 'OPEN_EXR_MULTILAYER'; s.color_depth = '32'; s.exr_codec = 'NONE'; sc.render.filepath = path + '.exr'; bpy.ops.render.render(write_still=True)
    ch, names = passes(path); print(sorted({k.rsplit('.', 1)[0] for k in names}))
    get = lambda n: np.stack([ch[names[f'{n}.{q}']].pixels for q in ('RGB' if n + '.R' in names else 'XYZ')], -1).astype(np.float32)
    al, no = aux(get('Denoising Albedo')), aux(get('Denoising Normal'), b'normal')
    np.savez(path + '-remix.npz', **{n: np.minimum(clean(get('Combined_' + n), al, no, exact=True), 6e4).astype(np.float16) for n in ('sun', 'env', 'lamps', 'strips', 'glow', 'cans')})
def aim(view, proj, focus=0, blur=0):
    """Exactly the camera of a live frame"""
    co.matrix_world = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix(np.array(view).reshape(4, 4).T.tolist()).inverted(); cam.shift_y = proj[9] / 2; cam.angle_y = 2 * math.atan(1 / proj[5]); cam.dof.use_dof = blur > .02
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
                    if n.name == 'full': n.outputs[0].default_value = 0
def piece(name):
    """Render only the box around the part this picture is about, with some room for the noise filter. Returns what puts the result into the first picture"""
    r = sc.render; r.use_border = False; f = a.out + '/base.npz'; k = name.split('-')[0]; whole = lambda x, n: x
    if not a.pieces or name == 'base' or not os.path.exists(f): return whole
    B = np.load(f); on = B[k] > 0 if k in B.files and k != 'light' else None
    if on is None or not on.any(): return whole
    m = max(16, a.h // 20); y, x = np.flatnonzero(on.any(1)), np.flatnonzero(on.any(0)); y0, y1, x0, x1 = max(0, y[0] - m), min(a.h, y[-1] + 1 + m), max(0, x[0] - m), min(a.w, x[-1] + 1 + m)
    r.use_border, r.use_crop_to_border, r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = True, False, x0 / a.w, x1 / a.w, 1 - y1 / a.h, 1 - y0 / a.h; print(f'{name}: {(y1 - y0) * (x1 - x0) / a.w / a.h:.0%} of the picture', flush=True)
    def fill(x, n): o = B[n].copy(); o[y0 + 2:y1 - 2, x0 + 2:x1 - 2] = x[y0 + 2:y1 - 2, x0 + 2:x1 - 2]; return o
    return fill
if a.picks:
    # tools/stills.mjs writes <src>/<name>.bin; light as it falls and the share of every slot go to <out>/<name>.npz. All pictures use the same noise, so they differ only where the materials do.
    import time; os.makedirs(a.out, exist_ok=True); wait = time.time()
    while True:
        F = sorted((f for f in os.listdir(a.src) if f.endswith('.bin')), key=lambda f: os.path.getmtime(f'{a.src}/{f}'))
        if not F:
            if os.path.exists(a.src + '/end') or time.time() - wait > 900: break
            time.sleep(.3); continue
        f = f'{a.src}/{F[0]}'; t = time.time(); load(f); os.remove(f); build(); q = f'{a.out}/{F[0][:-4]}'; t1 = time.time(); fill = piece(F[0][:-4]); light_ = layers if a.layers else raw; x = fill(np.minimum(light_(q), 6e4).astype(np.float16), 'light'); more = {}
        if F[0][:-4] in a.dim.split(','): strips_off(); more['dim'] = np.minimum(light_(q), 6e4).astype(np.float16)
        t2 = time.time(); np.savez(q + '.part.npz', light=x, **more, exposure=C['exposure'] * a.exposure, **{k: fill(v, k) for k, v in cover().items()}); os.replace(q + '.part.npz', q + '.npz'); wait = time.time(); print(f'layer {F[0][:-4]} {t1 - t:.1f}s + {t2 - t1:.1f}s + {wait - t2:.1f}s', flush=True)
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
        np.save(q + '.part.npy', np.minimum((layers if a.layers else raw)(q), 6e4).astype(np.float16)); os.replace(q + '.part.npy', q + '.npy'); wait = time.time(); print(f'frame {F[0][:3]} {t1 - t:.1f}s + {wait - t1:.1f}s', flush=True)
    sys.exit()

load(a.src); build()
if not a.straight and 'view' in H: aim(H['view'], H['proj'], C['focus'], C['blur'])
if a.remix: remix(a.out); sys.exit()
x = (layers if a.layers else raw)(a.out)

if a.save: np.save(a.out + '.npy', x.astype(np.float16))
ex = expose(x, C['exposure'], BAL['mean'] * a.exposure, BAL['mean'] * a.exposure, BAL); x = crisp(grade(x, ex, BAL), BAL)
o = bpy.data.images.new('o', a.w, a.h, alpha=False); o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(np.dstack([x[::-1], np.ones((a.h, a.w))]).astype(np.float32).ravel()); o.filepath_raw = a.out; o.file_format = 'PNG'; o.save()
print('saved', a.out, flush=True)
