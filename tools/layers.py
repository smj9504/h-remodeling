"""Cut the pictures of one room (tools/stills.mjs finishes) into one base picture and a see-through layer per material.
  python tools/layers.py plan.json <raw folder> <out folder> [--check folder]
plan.json: {parts: [{id, options: [id...]}, ...], widths: [1600, 960], checks: {name: {part: option}}}. The raw folder holds <part>-<option>.npz from tools/pathtrace.py --layers; `base` is the room with the first material of every part.
Parts higher in the list lie on top. A pixel on the edge of two parts belongs to both, so every layer holds the pure colour of its own part there, and
goes on for a little under the part above it: whatever is put on top, nothing of another material shines through.
With --photo the colours come from the pictures of tools/photo_layers.py and only the shares of each part from the raw folder. A photograph is not exact to the pixel, so
 - a layer goes on for a few pixels into whatever stands in front of the part, and fades out there: the edge itself is the one in the photograph, and leaves or lamp cords come along whole
 - where two parts meet, each takes its colour from a little further inside."""
import argparse, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from film import expose, grade

ap = argparse.ArgumentParser(); ap.add_argument('plan'); ap.add_argument('raw'); ap.add_argument('out'); ap.add_argument('--check', default=''); ap.add_argument('--look', default='tools/look.json'); ap.add_argument('--photo', default='', help='folder with the pictures redrawn as photographs'); ap.add_argument('--quality', type=int, default=90); ap.add_argument('--under', type=float, default=2.5, help='how many pixels a layer goes on under the one above it')
a = ap.parse_args(); P = json.load(open(a.plan)); white = json.load(open(a.look)).get('white', (.955, 1, 1.085)); ids = [p['id'] for p in P['parts']]
raw = lambda n: np.load(f'{a.raw}/{n}.npz')
B = raw('base'); light = B['light'].astype(np.float32)
# One exposure for the whole room, that of the base picture: left to themselves the dark materials would come out as bright as the light ones
ex = expose(light, float(B['exposure']), .42, .6, white); print('exposure', round(ex, 3), flush=True)
H, W = light.shape[:2]; SOFT = 1.5

def fit(x, w):
    """Smaller by averaging, so the shares of a pixel stay shares"""
    if w == x.shape[1]: return x
    h = round(x.shape[0] * w / x.shape[1]); q = x if x.ndim == 3 else x[..., None]; o = np.stack([np.asarray(Image.fromarray(q[..., i].astype(np.float32)).resize((w, h), Image.BOX)) for i in range(q.shape[2])], -1); return o if x.ndim == 3 else o[..., 0]
def nearest(img, c):
    """The colour a part has by itself: as it is where the part fills the pixel, taken from its nearest full pixels elsewhere"""
    full = c >= .97
    if a.photo: full = nd.distance_transform_edt(np.pad(c >= .97, 1, mode='edge'))[1:-1, 1:-1] > SOFT
    if not full.any(): return img, np.full(c.shape, 1e9)
    far, at = nd.distance_transform_edt(~full, return_indices=True); near = img[at[0], at[1]]
    if a.photo:
        # one pixel copied along a slanted edge makes steps: take the average of the full ones close by
        den = nd.gaussian_filter(full.astype(np.float32), 1.1); soft = np.stack([nd.gaussian_filter(img[..., i] * full, 1.1) for i in range(3)], -1) / np.maximum(den, 1e-6)[..., None]
        inside = np.where((den > .02)[..., None], soft, near)
        # right at the edge, but all of it this part: only wrong where the photograph is a little off and shows the neighbour
        keep = np.where(full, 1, (c >= .97) * np.clip(1.6 - np.abs(img - inside).max(-1) / .1, 0, 1))[..., None]
        return img * keep + inside * (1 - keep), far
    k = np.where(c > .3, c, 0) ** 4; den = nd.gaussian_filter(k, .8); soft = np.stack([nd.gaussian_filter(img[..., i] * k, .8) for i in range(3)], -1) / np.maximum(den, 1e-6)[..., None]
    # Slivers with no full pixel close by keep the best guess from their own pixels
    return np.where(full[..., None], img, np.where(((far > 3) & (den > .02))[..., None], soft, near)), far
to_light = lambda x: np.where(x <= .04045, x / 12.92, ((np.maximum(x, 0) + .055) / 1.055) ** 2.4); to_screen = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055); ramp = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def pure(img, c):
    """The same, but where the nearest full pixel cannot be what is in this one (a gap or a strip thinner than a pixel), work out what must be: the pixel less the share of what is around the part"""
    p, far = nearest(img, c)
    if a.photo: return p.astype(np.float32), far
    q, _ = nearest(img, 1 - c); L, Pl, Q = to_light(img), to_light(p), to_light(q); k = c[..., None]
    off = np.abs(Pl * k + Q * (1 - k) - L).max(-1); w = (ramp(off, .02, .08) * ramp(c, .2, .5) * (c < .97))[..., None]
    return np.where(w > 0, to_screen(np.clip((L - (1 - k) * Q) / np.maximum(k, .05), 0, 1) * w + Pl * (1 - w)), p).astype(np.float32), far
def save(x, path): Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=a.quality, method=6, exact=False)

def picture(n, q):
    return np.asarray(Image.open(f'{a.photo}/{n}.png').convert('RGB')).astype(np.float32) / 255 if a.photo else grade(q['light'].astype(np.float32), ex, white)
def grow(own):
    """Shares of the parts, each going on into what stands in front of it and fading out there"""
    far = W / 200; rest = np.clip(1 - sum(own.values()), 0, 1); d, at = nd.distance_transform_edt(np.max([own[k] for k in ids], 0) < .5, return_indices=True); which = np.argmax(np.stack([own[k] for k in ids]), 0)[at[0], at[1]]
    w = np.clip((far - d) / (far / 2), 0, 1); return {k: own[k] + rest * w * (which == i) for i, k in enumerate(ids)}
def level(img, base, rest):
    """What stands in front of the parts gets exactly the tone it has in the base picture, so that nothing shows where a layer fades out in it"""
    m = nd.binary_erosion(rest > .97, iterations=2).astype(np.float32); sg = W / 130; n = nd.gaussian_filter(m, sg)[..., None]; e = np.stack([nd.gaussian_filter((base[..., i] - img[..., i]) * m, sg) for i in range(3)], -1)
    return np.clip(img + e / np.maximum(n, 1e-3) * np.clip(n * 8, 0, 1) * rest[..., None], 0, 1)
pics = {'base': picture('base', B)}; share = {'base': {k: B[k].astype(np.float32) for k in ids}}
for p in P['parts']:
    for o in p['options'][1:]: q = raw(f"{p['id']}-{o}"); n = f"{p['id']}-{o}"; pics[n] = picture(n, q); share[n] = {p['id']: q[p['id']].astype(np.float32)}
if a.photo:
    # The parts are where they are whatever they are made of: one outline for all materials
    front = np.clip(1 - sum(share['base'].values()), 0, 1); share['base'] = grow(share['base'])
    for n in pics:
        if n != 'base': pics[n] = level(pics[n], pics['base'], front); share[n] = {k: share['base'][k] for k in share[n]}
os.makedirs(a.out, exist_ok=True); kept = {}
for w in P['widths']:
    base = fit(pics['base'], w).astype(np.float32); own = {k: fit(v, w) for k, v in share['base'].items()}; rest = np.clip(1 - sum(own.values()), 0, 1)
    # The base picture shows the first material of every part, for the moment before the layers arrive; only its edges give way to what is around the parts
    col, far = pure(base, rest); floor = base if a.photo else np.where(((rest < .97) & (far <= a.under))[..., None], col, base); save(floor, f'{a.out}/base-{w}.webp'); kept[w] = {'base': floor}
    over = np.zeros_like(rest)
    for p in P['parts']:
        seen = np.clip(1 - over, 0, 1)
        for o in p['options']:
            n = f"{p['id']}-{o}"; src = 'base' if o == p['options'][0] else n; c = np.clip(fit(share[src][p['id']], w), 0, 1); mine = c if not a.photo else np.clip(1 - sum(v for k, v in own.items() if k != p['id']), 0, 1); col, far = pure(fit(pics[src], w).astype(np.float32), mine)
            # What the parts above leave of a pixel is shared between this one and what is under it. Where they leave nothing, go on with the nearest value for a little.
            known = seen > .03; al = np.clip(c / np.maximum(seen, .03), 0, 1); d, at = nd.distance_transform_edt(~known, return_indices=True); al = np.where(known, al, np.where(d <= a.under, al[at[0], at[1]], 0)); al[al < .004] = 0; al[al > .996] = 1
            im = np.dstack([col, al]); save(im, f'{a.out}/{n}-{w}.webp'); kept[w][n] = im
        over = over + own[p['id']]
size = sum(os.path.getsize(f'{a.out}/{f}') for f in os.listdir(a.out)); print(f"{len(os.listdir(a.out))} files, {size // 1024} KB", flush=True)

if a.check:
    # Whole rooms rendered in one go, next to the same room put together from the saved files, and the difference four times as strong
    os.makedirs(a.check, exist_ok=True); w = P['widths'][0]; open_ = lambda n: np.asarray(Image.open(f'{a.out}/{n}-{w}.webp').convert('RGBA')).astype(np.float32) / 255
    for name, pick in {'base': {p['id']: p['options'][0] for p in P['parts']}, **P.get('checks', {})}.items():
        x = open_('base')[..., :3]
        for p in reversed(P['parts']): q = open_(f"{p['id']}-{pick[p['id']]}"); x = x * (1 - q[..., 3:]) + q[..., :3] * q[..., 3:]
        r = raw('base' if name == 'base' else 'check-' + name); y = fit(picture(name if name == 'base' else 'check-' + name, r), w); d = np.abs(x - y) * 255; lum = lambda v: float((v @ (.2126, .7152, .0722)).mean())
        by = {k: round(float((d.mean(-1) * (fit(r[k].astype(np.float32), w) > .97)).sum() / max(1, (fit(r[k].astype(np.float32), w) > .97).sum())), 1) for k in ids}
        print(f"{name}: mean difference {d.mean():.1f} of 255, brightness layers {lum(x):.3f} whole {lum(y):.3f}, per part {by}", flush=True)
        Image.fromarray((np.clip(np.hstack([x, np.ones((x.shape[0], 12, 3)), y, np.ones((x.shape[0], 12, 3)), np.clip(d * 4 / 255, 0, 1)]), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{a.check}/{name}.png')
