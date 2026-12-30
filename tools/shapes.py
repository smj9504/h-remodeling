"""Cut the pictures of a room in which things change their shape (STACKS in src/content/finishes.ts) into layers.
  python tools/shapes.py plan.json <raw folder> <out folder> [--detail folder] [--check folder]
The raw folder holds, from tools/pathtrace.py --picks, `room` (no tub, vanity, glass or slats) and the same room with one thing more or one surface changed.
 - a surface (walls, floor) covers all of its pixels
 - a thing covers its own pixels. Around it the layer holds only what the thing changes there: its shadow, its reflection in floor and mirror, the tint of
   glass. That is worked out as the least cover that turns the bare room into the picture, so it looks right on another floor too.
 - the wall that closes the shower niche is a thing too, one for every wall tile: it lies on the wall of its own colour (`under` in the plan). The layers above it
   hold nothing of the niche, so they fit both
 - metal is rendered as chrome only; gold and black are the same light on another metal
 - white things (WHITE) take the colour of the floor and walls next to them. They are rendered once, in the bare room, so most of its colour is taken out of
   them again: a white tub must not look beige on a white floor. What has a colour of its own (bottles, plants) keeps it
 - with --dim in the tracer there is a second light for every picture, without the LED strips. Another colour of the same thing takes the change from the first colour."""
import argparse, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from concurrent.futures import ThreadPoolExecutor
from detail import Detail
from film import crisp, expose, grade, settings

ap = argparse.ArgumentParser(); ap.add_argument('plan'); ap.add_argument('raw'); ap.add_argument('out'); ap.add_argument('--check', default=''); ap.add_argument('--detail', default='', help='folder written by tools/detail.py'); ap.add_argument('--look', default='tools/look.json'); ap.add_argument('--quality', type=int, default=88)
a = ap.parse_args(); P = json.load(open(a.plan)); LIGHT = settings(json.load(open(a.look)), [[P['room'], 1]]) | {'grain': 0}; options = {p['id']: p['options'] for p in P['parts']}; bare = {p['id']: p['bare'] for p in P['parts']}
METAL = {'chrome': '#c9cbcc', 'gold': '#cbb079', 'black': '#26241f'}; tone = lambda h: np.array([((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], np.float32); ratio = {k: np.maximum(tone(v) / tone(METAL['chrome']), .035) for k, v in METAL.items()}
WHITE = ('tub-slipper', 'tub-oval', 'tub-builtin', 'vanity-standing-white', 'vanity-floating-white'); KEEP = .3  # how much of the colour of the room stays in them
def plain(x, n):
    if n not in WHITE: return x
    y = (x @ np.array([.2126, .7152, .0722], np.float32))[..., None]; sat = 1 - x.min(-1) / np.maximum(x.max(-1), 1e-3); k = (cov(n, P['slots'][n]) * (1 - KEEP) * (1 - ramp(sat, .28, .42)))[..., None]; return x + (y - x) * k
files = {}
def raw(n):
    if n not in files: files[n] = {k: v.astype(np.float32) for k, v in np.load(f'{a.raw}/{n}.npz').items()}
    return files[n]
R = raw('room'); H, W = R['light'].shape[:2]; zero = np.zeros((H, W), np.float32); cov = lambda n, s: raw(n).get(s, zero)
ex = expose(R['light'], float(R['exposure']), LIGHT['mean'], LIGHT['mean'], LIGHT); print('exposure', round(ex, 3), flush=True)
def light(n, dim):
    q = raw(n)
    if not dim: return q['light']
    if 'dim' in q: return q['dim']
    # the same shapes in the same light, only another colour: what the strips add is the same share of it
    r = raw(P['like'][n]); return q['light'] * np.clip(r['dim'] / np.maximum(r['light'], 1e-4), 0, 1.02)
more = Detail(a.detail, 'room'); seen = {}
def worn(n):
    """Whose detail is where in a picture. Metal gets none: it is recoloured, and mirrors other things"""
    if n in P['picks']: p, s = P['picks'][n], P['slots'].get(n); return [(f'{k}-{p[k]}', cov(n, k)) for k in ('walls', 'floor')] + ([(n, cov(n, s))] if s else [])
    return [(P['layers'][k]['raw'], cov(n, P['layers'][k]['id'])) for k in P['checks'][n[6:]]['stack'] if k in P['layers'] and P['layers'][k]['id'] != 'trim']
def picture(n, metal, dim):
    k = (n, metal, dim)
    if k not in seen: c = cov(n, 'trim')[..., None]; seen[k] = more.on(crisp(grade(light(n, dim) * (1 - c + c * ratio[metal]), ex, LIGHT), LIGHT), worn(n), c[..., 0]).astype(np.float32); seen[k] = plain(seen[k], n)
    return seen[k]
ramp = lambda x, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((x - lo) / (hi - lo), 0, 1))
def fill(img, full):
    """Every pixel takes the colour of the full ones close by"""
    if not full.any(): return img
    at = nd.distance_transform_edt(~full, return_distances=False, return_indices=True); near = img[at[0], at[1]]; den = nd.gaussian_filter(full.astype(np.float32), .9)
    soft = np.stack([nd.gaussian_filter(img[..., i] * full, .9) for i in range(3)], -1) / np.maximum(den, 1e-6)[..., None]; return np.where(full[..., None], img, np.where((den > .02)[..., None], soft, near))
def change(T, B):
    """Colour and least cover that turn B into T. What is only noise is left out."""
    d = T - B; al = np.max(np.where(d < 0, -d / np.maximum(B, 1e-3), d / np.maximum(1 - B, 1e-3)), -1); al = np.clip(al, 0, 1); C = np.clip(B + d / np.maximum(al, 1e-3)[..., None], 0, 1)
    al *= ramp(nd.gaussian_filter(np.abs(d).max(-1), .8), 3 / 255, 9 / 255)
    # Faint changes are broad ones: smooth, they hold no grain of their own (and the files stay small)
    sg = W / 500; n = nd.gaussian_filter(al, sg); soft = np.stack([nd.gaussian_filter(C[..., i] * al, sg) for i in range(3)], -1) / np.maximum(n, 1e-4)[..., None]; k = ramp(al, .12, .35); return soft * (1 - k[..., None]) + C * k[..., None], n * (1 - k) + al * k
def surface(n, slot, other, dim):
    T, B = picture(n, 'chrome', dim), picture('room', 'chrome', dim); c, o, t = cov(n, slot), cov(n, other), cov(n, 'trim'); C, al = change(T, B)
    if slot == 'walls': c, t = np.clip(c + t, 0, 1), 0  # chrome on the wall mirrors the tile next to it; other metal comes on top
    on = c > .03; al = np.where(on, np.where(o > .03, c / np.maximum(c + o, 1e-3), 1), al * (1 - np.clip(o + t, 0, 1))); return np.where((on & (o > .03))[..., None], fill(T, c >= .97), np.where(on[..., None], T, C)), al
def fixtures(metal, dim):
    T = picture('room', metal, dim); c = cov('room', 'trim'); full = c >= .9; near = nd.distance_transform_edt(~full) < 3 if full.any() else full; return np.where((near & (c < .9))[..., None], fill(T, full), T), np.where(c > .04, c, 0)
def across(C, al, own):
    """Glass, shadows and light must fit the wall with and without a niche: over the niche they go on from above to below it, so nothing of the niche stays in them"""
    n = next((j['raw'] for j in P['layers'].values() if j['id'] == 'niche'), None)
    if not n: return C, al
    hide = nd.binary_dilation(cov(n, 'niche') > 0, iterations=max(2, W // 400)); good = ~(hide | nd.binary_dilation((own >= .03) | (cov('room', 'trim') >= .04), iterations=max(4, W // 200))); q = np.dstack([C * al[..., None], al]); q = np.stack([nd.uniform_filter1d(q[..., i] * good, W // 100, axis=0) / np.maximum(nd.uniform_filter1d(good.astype(np.float32), W // 100, axis=0), 1e-3) for i in range(4)], -1); rows = np.arange(H); C, al = C.copy(), al.copy()
    cols = np.flatnonzero(hide.any(0)); y0, y1 = np.flatnonzero(hide.any(1))[[0, -1]]; y = np.arange(y0, y1 + 1); near = lambda x: good[:, x] & (rows > y0 - H // 12) & (rows < y1 + H // 12)
    # Columns with metal above or below the niche tell nothing: they follow the next column that does
    sure = [x for x in cols if near(x)[:y0].sum() > 4 and near(x)[y1 + 1:].sum() > 4]
    if not sure: return C, al
    line = {x: np.stack([np.interp(y, rows[near(x)], q[near(x), x, i]) for i in range(4)], -1) for x in sure}
    for x in cols: v = line[min(sure, key=lambda k: abs(k - x))]; h = hide[y, x]; al[y[h], x] = v[h, 3]; C[y[h], x] = np.clip(v[h, :3] / np.maximum(v[h, 3:], 1e-4), 0, 1)
    return C, al
def thing(n, slot, metal, dim, under):
    T, B = picture(n, metal, dim), picture(under, metal, dim); t0, t1 = cov(under, 'trim'), cov(n, 'trim'); more = t1 - t0; own = np.clip(cov(n, slot) + np.where(more > .06, more, 0), 0, 1); own = np.where(own < .03, 0, np.where(own > .97, 1, own))
    if slot == 'screen': own = np.where((T.min(-1) > .7) & ((T - B).max(-1) > .15) & (nd.distance_transform_edt(own < .5) <= W / 200), 1, own)  # the strips along it, thinner than a pixel in places
    if slot == 'shower': own = np.where(t1 > .5, nd.grey_closing(own, size=(W // 80, 1)), own)  # bars that cross the frame of the niche go on in front of it
    # Its own colour where it fills only a part of a pixel: the pixel less the share of what is seen behind it, and never far from the full pixels next to it
    k = own[..., None]; full = own >= .97; behind = fill(T, own < .03); mine = np.clip((T - (1 - k) * behind) / np.maximum(k, .35), 0, 1); mine = np.where(k > .35, mine, fill(np.where(k > .35, mine, T), own > .35))
    if full.any(): near = (nd.distance_transform_edt(~full) < 3)[..., None]; pure = fill(T, full); mine = np.where(near, np.clip(mine, pure - .08, pure + .08), mine)
    mine = np.where(full[..., None], T, mine)
    # Metal of the bare room stays as it is, except right next to the thing, where it stands in its light
    beside = nd.distance_transform_edt(own < .5) <= W / 200 if slot == 'screen' else False
    C, al = change(T, B); al *= 1 - np.where(beside, 0, np.clip(np.minimum(t0, t1) * 1.5, 0, 1))
    if slot != 'niche': C, al = across(C, al, own)
    C, al = fill(np.where((own < .03)[..., None], C, 0), own < .03), np.where(own < .03, al, 0); rim = (own >= .03) & (nd.distance_transform_edt(own >= .03) < 2.5)
    if rim.any(): at = nd.distance_transform_edt(own >= .03, return_distances=False, return_indices=True); al = np.where(rim, al[at[0], at[1]], al)
    out = own + (1 - own) * al; X = np.where((out > 0)[..., None], (mine * k + C * (al * (1 - own))[..., None]) / np.maximum(out, 1e-4)[..., None], 0)
    if slot == 'niche':
        # The wall that closes the niche goes on as the same wall: it has no edge, so it fades into the one around it. Metal in front of it stays out
        f = np.where(nd.binary_dilation(t1 >= .04), 0, np.clip(1 - nd.distance_transform_edt(own == 0) / (W / 80), 0, 1)); f = np.where(own > 0, np.where(t1 < .04, 1, 0), f); o2 = f + (1 - f) * out; X = (f[..., None] * T + ((1 - f) * out)[..., None] * X) / np.maximum(o2, 1e-4)[..., None]; out = o2
    return X, out

def fit(x, w):
    if w == W: return x
    h = round(H * w / W); al = x[..., 3:]; p = np.dstack([x[..., :3] * al, al]); q = np.stack([np.asarray(Image.fromarray(p[..., i].astype(np.float32)).resize((w, h), Image.BOX)) for i in range(4)], -1); return np.dstack([q[..., :3] / np.maximum(q[..., 3:], 1e-4), q[..., 3]])
def save(n, x):
    for w in P['widths']: Image.fromarray((np.clip(fit(x, w), 0, 1) * 255 + .5).astype(np.uint8)).convert('RGBA' if x[..., 3].min() < 1 else 'RGB').save(f'{a.out}/{n}-{w}.webp', quality=a.quality, alpha_quality=80, method=4, exact=False)
over = lambda x, q: x * (1 - q[..., 3:]) + q[..., :3] * q[..., 3:]
os.makedirs(a.out, exist_ok=True); made = {}
for dim in (False, True):
    end = '-dim' if dim else ''; made['room' + end] = np.dstack([picture('room', 'chrome', dim), np.ones((H, W))])
    for n, j in P['layers'].items(): made[n + end] = np.dstack(surface(j['raw'], j['id'], 'floor' if j['id'] == 'walls' else 'walls', dim) if j['id'] in ('walls', 'floor') else fixtures(j['metal'], dim) if j['id'] == 'trim' else thing(j['raw'], j['id'], j.get('metal', 'chrome'), dim, j.get('under', 'room')))
    seen.clear()
def whole(names):
    x = made[names[0]][..., :3]
    for n in names[1:]: x = over(x, made[n])
    return x
made['base'] = np.dstack([whole(P['start']), np.ones((H, W))])
with ThreadPoolExecutor(os.cpu_count()) as pool: list(pool.map(lambda n: save(n, made[n]), made))
size = sum(os.path.getsize(f'{a.out}/{f}') for f in os.listdir(a.out)); print(f"{len(os.listdir(a.out))} files, {size // 1024} KB", flush=True)
if a.check:
    os.makedirs(a.check, exist_ok=True)
    for name, q in P['checks'].items():
        x, y = whole(q['stack']), picture('check-' + name, q['metal'], q['dim']); d = np.abs(x - y); lum = lambda v: float((v @ (.2126, .7152, .0722)).mean()); print(f"{name}: mean difference {d.mean() * 255:.1f} of 255, brightness layers {lum(x):.3f} whole {lum(y):.3f}", flush=True)
        gap = np.ones((H, 12, 3)); Image.fromarray((np.clip(np.hstack([x, gap, y, gap, np.clip(d * 4, 0, 1)]), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{a.check}/{name}.png')
