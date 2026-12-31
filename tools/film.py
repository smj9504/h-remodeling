"""The film curve of the site (same numbers as src/three/engine/film.ts), for pictures made by tools/pathtrace.py.
  python tools/film.py <folder of raw NNN.npy frames> <out folder> [--look tools/look.json] [--exposure 1.88]
Frames of one move share one slowly changing exposure, so the picture never pumps."""
import argparse, glob, json, math, os
import numpy as np

# Lens bloom, vignette and the site's film curve (same numbers as engine/film.ts)
def blur(v, r):
    for ax in (0, 1):
        k = np.exp(-np.arange(-2 * r, 2 * r + 1) ** 2 / (2 * r * r)); k /= k.sum(); v = np.apply_along_axis(lambda q: np.convolve(np.pad(q, 2 * r, mode='edge'), k, 'valid'), ax, v)
    return v
BASE = dict(sun=1, env=1, lamps=1, strips=1, glow=1, white=(.955, 1, 1.085), contrast=1.16, colour=1.1, mean=.6, low=.37, crisp=.3, grain=.004, cap=2.2, cans=1)
def settings(look, places=None):
    """Photographic settings of the places a picture shows (look.json, "rooms"), blended by how much of each is in it: [[name, share], ...]"""
    R = look.get('rooms', {}); site = dict(places or []).get('site', 0); places = [q for q in places or [] if q[0] != 'site']; one = BASE | ({'white': look['white']} if 'white' in look else {}); 
    # `work`: how a room is photographed until it is finished; a finished one is lit and exposed like a picture for a listing
    def of(n): r = dict(R.get(n.split('/')[0], {})); w = r.pop('work', {}); return one | r | (w if n.endswith('/work') else {})
    Q = [(of(n), k) for n, k in places or [('', 1)]]; t = sum(k for _, k in Q) or 1; o = {}
    for key in one: v = sum(np.log(np.maximum(np.asarray(q[key], float), 1e-4)) * k for q, k in Q) / t; o[key] = np.exp(v).tolist()
    # a room being torn apart is photographed with a phone: brighter, neutral, windows burnt out
    for key, v in (R.get('site', {}) if site else {}).items(): o[key] = np.exp(np.log(np.asarray(o[key], float)) * (1 - site) + np.log(np.asarray(v, float)) * site).tolist()
    return o
def grade(x, ex, P):
    white, contrast, colour = P['white'], P['contrast'], P['colour']
    x = x.astype(np.float32); H, W = x.shape[:2]
    small = x[:H // 8 * 8, :W // 8 * 8].reshape(H // 8, 8, W // 8, 8, 3).mean((1, 3)); hot = np.clip(small - 1.6 / ex, 0, 12 / ex); glow = np.stack([blur(hot[..., i], 1) * .45 + blur(hot[..., i], 3) * .3 + blur(hot[..., i], 11) * .25 for i in range(3)], -1); yy = np.clip((np.arange(H) + .5) / 8 - .5, 0, glow.shape[0] - 1); xx = np.clip((np.arange(W) + .5) / 8 - .5, 0, glow.shape[1] - 1)
    y0 = np.floor(yy).astype(int); x0 = np.floor(xx).astype(int); y1 = np.minimum(y0 + 1, glow.shape[0] - 1); x1 = np.minimum(x0 + 1, glow.shape[1] - 1); fy = (yy - y0)[:, None, None]; fx = (xx - x0)[None, :, None]
    # A lamp or a window glows; a whole sky must not, or everything dark in front of it turns blue
    open_sky = float(((small[..., 2] > 1.6 / ex) & (small[..., 2] > 2 * small[..., 0])).mean()); u = min(1, max(0, (open_sky - .01) / .06)); k = .2 * (1 - .9 * u * u * (3 - 2 * u))
    x = x + k * ((glow[y0][:, x0] * (1 - fx) + glow[y0][:, x1] * fx) * (1 - fy) + (glow[y1][:, x0] * (1 - fx) + glow[y1][:, x1] * fx) * fy)
    v, u = np.mgrid[0:H, 0:W]; q = np.hypot(((u + .5) / W - .5) * min(W / H, 1.8) / 1.6, (v + .5) / H - .5) * 1.25; t = np.clip((q - .25) / .7, 0, 1); x *= (1 - .2 * P.get('vignette', 1) * t * t * (3 - 2 * t))[..., None]
    R = np.array([[.6274, .3293, .0433], [.0691, .9195, .0113], [.0164, .0880, .8956]]); Ri = np.array([[1.6605, -.5876, -.0728], [-.1246, 1.1329, -.0083], [-.0182, -.1006, 1.1187]])
    AI = np.array([[.856627153315983, .0951212405381588, .0482516061458583], [.137318972929847, .761241990602591, .101439036467562], [.11189821299995, .0767994186031903, .811302368396859]]); AO = np.array([[1.1271005818144368, -.11060664309660323, -.016493938717834573], [-.1413297634984383, 1.157823702216272, -.016493938717834257], [-.14132976349843826, -.11060664309660294, 1.2519364065950405]])
    x = np.maximum((x * ex * np.array(white)) @ R.T, 0) @ AI.T; x = np.clip((np.log2(np.maximum(x, 1e-10)) + 12.47393) / 16.5, 0, 1); x2 = x * x; x4 = x2 * x2; x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232
    x = np.maximum(x, 0) ** contrast; l = (x @ (.2126, .7152, .0722))[..., None]; x = l + (x - l) * colour; x = np.clip(np.maximum(x @ AO.T, 0) ** 2.2 @ Ri.T, 0, 1); x = np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
    return x


def opening(x, around):
    """The part of a picture to look around in that is seen first: it sets the exposure, as it does for a flat picture. `around`: {left, right, fov} in degrees"""
    if not around: return x
    W = x.shape[1]; half = math.degrees(math.atan(math.tan(math.radians(around['fov']) / 2) * 4 / 3)); at = lambda d: round((around['left'] + d) / (around['left'] + around['right']) * W); return x[:, max(0, at(-half)):at(half)]

def crisp(x, P, seed=0):
    """What a phone does last: a little sharpening, and the fine grain of its sensor, stronger in the shade"""
    k = np.array([.24, .52, .24]); b = x
    for ax in (0, 1): p = np.pad(b, [(1, 1) if q == ax else (0, 0) for q in range(3)], mode='edge'); n = b.shape[ax]; b = sum(k[i] * np.take(p, range(i, i + n), ax) for i in range(3))
    # never past what the neighbours already show, or slanted edges turn into a row of dark and white dots
    p = np.pad(x, ((1, 1), (1, 1), (0, 0)), mode='edge'); near = [p[i:i + x.shape[0], j:j + x.shape[1]] for i in range(3) for j in range(3)]; lo, hi = np.minimum.reduce(near), np.maximum.reduce(near)
    x = np.clip(x + np.clip((x - b) * P['crisp'] * 2, -.05, .05), lo, hi); g = np.random.default_rng(seed).normal(size=x.shape[:2]); g = g * .7 + .3 * np.roll(g, 1, 1); l = x @ (.2126, .7152, .0722)
    return np.clip(x + (g * P['grain'] * (1.35 - .9 * np.clip(l, 0, 1)))[..., None], 0, 1)

def shrink(x):
    h, w = x.shape[0] // 8, x.shape[1] // 8; return x[:h * 8, :w * 8].astype(np.float32).reshape(h, 8, w, 8, 3).mean((1, 3))

def expose(x, ex, lo, hi, P):
    """Real bounce light can come out brighter or darker than the live view: hold the picture's mean brightness in a photographer's range"""
    t = shrink(x)
    if t.shape[0] < 24: return ex
    mean = lambda e: float((grade(t, e, P) @ (.2126, .7152, .0722)).mean()); m = mean(ex); goal = min(max(m, lo), hi)
    if goal == m: return ex
    a, b = ex / 12, ex * 12
    for _ in range(18): c = math.sqrt(a * b); a, b = (c, b) if mean(c) < goal else (a, c)
    return c

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--look', default='tools/look.json'); ap.add_argument('--exposure', type=float, default=1.88); ap.add_argument('--smooth', type=float, default=1.5, help='how many frames the exposure takes to adapt, as an eye does when a lamp goes off'); ap.add_argument('--floor', type=float, default=.37, help='never darker than this on average, also when the power is off'); ap.add_argument('--quality', type=int, default=80); ap.add_argument('--plain', action='store_true', help='lossless, without grain and labels: what tools/polish.py starts from'); ap.add_argument('--worn', help='folder with the pictures tools/polish.py made of the plain ones, to be finished in place of the renders')
    a = ap.parse_args(); from PIL import Image; look = json.load(open(a.look)); F = sorted(glob.glob(a.src + '/[0-9][0-9][0-9].npy')); os.makedirs(a.out, exist_ok=True)
    I = [json.load(open(f[:-4] + '.json')) if os.path.exists(f[:-4] + '.json') else {} for f in F]
    # Moments of a move close to a room: part of the light comes from a second picture, with the room by itself (tools/film.mjs)
    fade = json.load(open(a.src + '/fade.json')) if os.path.exists(a.src + '/fade.json') else {}; own = [fade.get(os.path.basename(f)[:-4], 0) for f in F]
    load = lambda f, k: np.load(f) if not k else np.load(f).astype(np.float32) * (1 - k) + np.load(f[:-4] + '-alone.npy').astype(np.float32) * k
    for f, q, k in zip(F, I, own):
        if k: q['live'] = q['live'] * (1 - k) + json.load(open(f[:-4] + '-alone.json'))['live'] * k
    S = [settings(look, q.get('places')) for q in I]
    # The live frame says how bright each moment is meant to be, up to what a photographer would call well exposed in that room
    e = np.log([expose(load(f, g), q.get('exposure', a.exposure), *([min(p['mean'], max(p['low'], q.get('live', 1) * .92))] * 2), p) for f, q, g, p in zip(F, I, own, S)])
    k = np.exp(-np.arange(-9, 10) ** 2 / (2 * a.smooth ** 2)); k /= k.sum(); pad = np.pad(e, 9, mode='reflect', reflect_type='odd') if len(e) > 9 else np.pad(e, 9, mode='edge'); e = np.exp(np.convolve(pad, k, 'valid')) if len(e) > 9 else np.exp(e)
    print('exposure', e.round(2), flush=True)
    for f, x, q, g, p in zip(F, e, I, own, S):
        n = os.path.basename(f)[:-4]
        if a.plain: Image.fromarray((np.clip(crisp(grade(load(f, g), x, p), {**p, 'grain': 0}), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{a.out}/{n}.png', compress_level=1); continue
        o = (crisp(np.asarray(Image.open(f'{a.worn}/{n}.png').convert('RGB')) / 255., {**p, 'crisp': 0}) if a.worn else crisp(grade(load(f, g), x, p), p)) * 255
        if os.path.exists(f[:-4] + '-over.png'): v = np.asarray(Image.open(f[:-4] + '-over.png').convert('RGBA')).astype(np.float32); al = v[..., 3:] / 255; o = o * (1 - al) + v[..., :3] * al  # labels and flames
        Image.fromarray((np.clip(o, 0, 255) + .5).astype(np.uint8)).save(f'{a.out}/{n}.webp', quality=a.quality, method=5)
        if q.get('texts'): json.dump(dict(texts=q['texts'], notes=q['notes']), open(f'{a.out}/{n}.json', 'w'))
