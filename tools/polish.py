"""
The last bit of reality. An open image model (FLUX.2 klein 4B, Apache 2.0, on this machine) retouches a few key moments of a strip as if
they had been photographed; what it added (picture minus render) is laid onto every other moment with the exact motion tables of the 3D
scene, so a stain, a nail mark or the weave of a cushion stays where it is while the camera moves.
    polish.py keys   <frames> <tab> <layers> --keys 37,0<37,45<37 --prompts tools/polish.json --strip basement --model <folder>   (in order; 0<37: 0 already wears what 37 got)
    polish.py cover  <frames> <tab> - --only 9          how much of that moment the two keys around it show
    polish.py apply  <frames> <tab> <layers> <out> --only 0,1,2
frames: developed pictures without labels (tools/film.py --plain); tab: tables of tools/motion.ts with `glass`, moment i against the keys around it;
--bare: key pictures as they were before the plan lines were drawn over them.
"""
import argparse, gc, hashlib, json, os, sys, time
import cv2, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tween import tables, sky

G = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
rd = lambda f: np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255
lab = lambda x: cv2.cvtColor(x.astype(np.float32), cv2.COLOR_RGB2LAB)
rgb = lambda x: np.clip(cv2.cvtColor(x.astype(np.float32), cv2.COLOR_LAB2RGB), 0, 1)
picture = lambda x: Image.fromarray((rgb(x) * 255 + .5).astype(np.uint8))
name = lambda d, i: next(f'{d}/{i:03d}.{e}' for e in ('png', 'webp') if os.path.exists(f'{d}/{i:03d}.{e}'))

def seen(a, i):
    """A key as the model saw it"""
    return lab(rd(f'{a.bare}/{i:03d}.png' if a.bare and os.path.exists(f'{a.bare}/{i:03d}.png') else name(a.frames, i)))
def table(tab, i):
    j = json.load(open(f'{tab}/{i:03d}.json')); T, _ = tables(f'{tab}/{i:03d}.bin', j['w'], j['h'], 1); uv, z, leaf = T[0]; uv, z = uv.copy(), z.copy()
    far = sky(uv, z, j['now'], j['cams'][0], j['w'], j['h']); return j['pair'], uv, z, leaf, far
def ground(tab, i):
    """Which pixels are floor"""
    j = json.load(open(f'{tab}/{i:03d}.json')); w, h = j['w'], j['h']
    if j.get('floor') is None: return np.zeros((h, w), np.float32)
    z = table(tab, i)[2][..., 2]; V, P = [np.array(q).reshape(4, 4).T for q in (j['now']['view'], j['now']['proj'])]; xx, yy = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, 1 - (np.arange(h) + .5) / h * 2)
    c = np.stack([(xx + P[0, 2]) / P[0, 0] * z, (yy + P[1, 2]) / P[1, 1] * z, -z], -1) - V[:3, 3]; y = c @ V[:3, 1]; return G(((np.abs(y - j['floor']) < .02) & (z > 0)).astype(np.float32), 1.5)
def flags(tab, i): j = json.load(open(f'{tab}/{i:03d}.json')); N = j['w'] * j['h']; return np.fromfile(f'{tab}/{i:03d}.bin', np.uint8)[N * 20:N * 21].reshape(j['h'], j['w'])
def quiet(tab, i, px):
    """Where detail belongs to the surface itself: not on an outline, not behind glass, not in a mirror"""
    z = table(tab, i)[2][..., 2]; g = np.where(z > 0, z, 1e3); e = (cv2.dilate(g, np.ones((3, 3))) - cv2.erode(g, np.ones((3, 3))) > .03 * g + .01).astype(np.uint8)
    bad = cv2.dilate(e, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1,) * 2)) | cv2.dilate((flags(tab, i) & 2) // 2, np.ones((19, 19), np.uint8)); return 1 - G(bad.astype(np.float32), 1.5)

def lay(D, base, now, dk, uv, z, leaf, far, k):
    """Detail D of key k on this moment, and how far to trust it (0..1): the same surface, in view, and looking the same"""
    h, w = D.shape[:2]; u, v = uv[..., k * 2] * w - .5, uv[..., k * 2 + 1] * h - .5; e = z[..., k]; m = lambda x, q=cv2.INTER_LINEAR: cv2.remap(x, u, v, q, borderMode=cv2.BORDER_REPLICATE)
    ok = (u > 0) & (u < w - 1) & (v > 0) & (v < h - 1) & (e >= 0); got = m(dk, cv2.INTER_NEAREST); ok &= np.where(far, got == 0, (got > 0) & (np.abs(got - e) < np.where(leaf, .15, .02) * e + .01))
    # what the render itself looked like there: a reflection or the edge of a shadow that has moved on must not keep old detail. Lamps going on or off are no
    # reason (broad differences do not count, short of a wall in another colour), and something new is known by its distance
    b, n = m(G(base, 2.5)), G(now, 2.5); wide = G(b, 25) - G(n, 25); diff = np.abs(b - n - wide * np.clip(1.6 - np.abs(wide) / 40, 0, 1)); far_off = np.clip((diff[..., 0] / 14 + diff[..., 1:].max(-1) / 12 - .5) / .8, 0, 1)
    # detail seen from much further away, or at a flatter angle, would be stretched to mush: what counts is the direction it is stretched most in
    ux, uy, vx, vy = np.gradient(u, axis=1), np.gradient(u, axis=0), np.gradient(v, axis=1), np.gradient(v, axis=0); p, q, r = ux * ux + vx * vx, uy * uy + vy * vy, ux * uy + vx * vy; near = G(np.sqrt(np.maximum((p + q - np.sqrt((p - q) ** 2 + 4 * r * r)) / 2, 0)), 2)
    t = ok.astype(np.float32) * (1 - far_off) * np.clip((near - .4) / .2, 0, 1); t = np.minimum(t, G(cv2.erode(t, np.ones((3, 3))), 1.2) * 1.4); dim = np.clip((G(n[..., :1], 12) + 4) / (G(b[..., :1], 12) + 4), .35, 1.4)[..., None]; return m(D, cv2.INTER_CUBIC) * dim, np.clip(t, 0, 1)

def wear(a, i, T, use, now=None):
    """The detail of the keys `use` as moment i shows it, and how far each spot of the picture is known from them (0..1)"""
    pair, uv, z, leaf, far = T; now = lab(rd(name(a.frames, i))) if now is None else now; acc, wt = np.zeros_like(now), np.zeros(now.shape[:2], np.float32); p, q = pair; t = (i - p) / max(1, q - p); t = t * t * (3 - 2 * t)
    for k, key in enumerate(pair):
        f = f'{a.layers}/{key:03d}.npy'
        if key not in use or not os.path.exists(f): continue
        D, c = lay(np.load(f).astype(np.float32), seen(a, key), now, table(a.tab, key)[2][..., 2], uv, z, leaf, far, k); c = c * (1 if len(use) == 1 else max(t if k else 1 - t, 1e-3)); acc += D * c[..., None]; wt += c
    know = np.clip(wt * 12, 0, 1)[..., None]; return now, acc / np.maximum(wt, 1e-6)[..., None] * know, np.clip(wt, 0, 1)

def keep(a, i, x, now, s):
    """Of what the model added only the surface: grain, grime, small wrinkles, each held within what a surface does. Broad colour and brightness stay the design's. Where the
    picture itself has changed (a bag that was not there, a box of another shape) nothing is taken over: things belong to the design, not to the model"""
    D = lab(cv2.resize(x, now.shape[1::-1], interpolation=cv2.INTER_CUBIC)) - now; b = G(D, 1.8 * s); f, m = D - b, b - G(D, 21 * s); lim = lambda v, k: k * np.tanh(v / k)
    odd = np.sqrt(G((m[..., 0] / 8) ** 2 + (np.abs(m[..., 1:]).max(-1) / 7) ** 2, 5 * s)); odd = G(cv2.dilate(odd, np.ones((15, 15))), 4 * s); t = np.clip((odd - a.odd) / (.8 * a.odd), 0, 1); w = 1 - t * t * (3 - 2 * t)
    D = np.stack([lim(m[..., 0], a.mid) + lim(f[..., 0], a.most)] + [lim(m[..., c], .4 * a.mid) + lim(f[..., c], .3 * a.most) for c in (1, 2)], -1)
    # a floor gets stains and dust, but no bits of paper lying about
    g = ground(a.tab, i); L = D[..., 0]; low = np.where(L > 0, a.up * np.tanh(L / a.up), a.down * np.tanh(L / a.down)); D[..., 0] = L * (1 - g) + low * g
    return D * (w * quiet(a.tab, i, a.rim))[..., None]

def add(a, i, on, x, now):
    """Layer of key i: what the keys before it already know stays as it is, only the rest is new. So nothing is retouched twice and contrast does not pile up"""
    D = keep(a, i, x, now, now.shape[1] / 1024) if x is not None else np.zeros_like(now)
    if on is not None: _, was, c = wear(a, i, table(a.tab, i), [on], now); D = was * c[..., None] + D * (1 - c[..., None])
    np.save(f'{a.layers}/{i:03d}.part.npy', D.astype(np.float16)); os.replace(f'{a.layers}/{i:03d}.part.npy', f'{a.layers}/{i:03d}.npy'); return D

def cover(a):
    """How much of moment i the two keys around it show together: tells tools/film.mjs how far apart keys may stand"""
    for i in map(int, a.only.split(',')):
        T = table(a.tab, i); pair, uv, z, leaf, far = T; now = lab(rd(name(a.frames, i))); g = quiet(a.tab, i, 1) > .5
        c = np.maximum(*[lay(b, b, now, table(a.tab, k)[2][..., 2], uv, z, leaf, far, q)[1] for q, k in enumerate(pair) for b in [lab(rd(name(a.frames, k)))]]); print(f'cover {i} {float((c[g] > .5).mean()):.3f}', flush=True)

def plan(a): return [(int(q.split('<')[0]), int(q.split('<')[1]) if '<' in q else None) for q in a.keys.split(',')]
def keys(a):
    import torch; from diffusers import Flux2KleinPipeline
    t0 = time.time(); say = lambda m: print(f'{time.time() - t0:7.0f}s {m}', flush=True); dt = torch.bfloat16; K = plan(a); J = json.load(open(a.prompts)); S = J['strips'][a.strip]
    need = {i: J['ask'].replace('…', next(q[2] for q in S if q[0] <= i <= q[1])) for i, _ in K}; seed = a.seed or J.get('seed', {}).get(a.strip, 3); os.makedirs(a.layers, exist_ok=True); os.makedirs(a.embeds, exist_ok=True)
    key = lambda q: f'{a.embeds}/{hashlib.sha1(q.encode()).hexdigest()[:12]}.pt'; todo = [i for i, _ in K if a.force or not os.path.exists(f'{a.layers}/{i:03d}.npy')]; new = [q for q in dict.fromkeys(need[i] for i in todo) if not os.path.exists(key(q))]
    if not todo: return
    with torch.inference_mode():
        if new:
            p = Flux2KleinPipeline.from_pretrained(a.model, transformer=None, vae=None, dtype=dt)
            for q in new: torch.save(p.encode_prompt(prompt=q)[0], key(q))
            del p; gc.collect(); say(f'{len(new)} prompts read')
        p = Flux2KleinPipeline.from_pretrained(a.model, text_encoder=None, tokenizer=None, dtype=dt); p.set_progress_bar_config(disable=True)
        for i, on in K:
            if i not in todo: continue
            now = seen(a, i); h, w = now.shape[:2]; W, H = round(w / 16) * 16, round(h / 16) * 16 + (16 if h % 16 and round(h / 16) * 16 < h else 0); miss = 1; put = now
            if on is not None: _, D, c = wear(a, i, table(a.tab, i), [on], now); put, miss = now + D, float(((c < .5) & (quiet(a.tab, i, 1) > .5)).mean())
            if miss < .015: add(a, i, on, None, now); say(f'key {i}: all known'); continue
            picture(put).save(f'{a.layers}/{i:03d}-in.png'); x = p(image=[picture(put).resize((W, H), Image.LANCZOS)], prompt_embeds=torch.load(key(need[i])), height=H, width=W, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(seed)).images[0]
            x.save(f'{a.layers}/{i:03d}-ai.png'); D = add(a, i, on, np.asarray(x.convert('RGB')).astype(np.float32) / 255, now); say(f'key {i}: {miss:.0%} new, change {np.abs(D).mean((0, 1)).round(2)}')

def again(a):
    """The layers once more from the pictures the model made, with other settings"""
    for i, on in plan(a): f = f'{a.layers}/{i:03d}-ai.png'; add(a, i, on, rd(f) if os.path.exists(f) else None, seen(a, i))

def apply(a):
    os.makedirs(a.out, exist_ok=True)
    for i in map(int, a.only.split(',')):
        T = table(a.tab, i); use = [i] if i in T[0] and os.path.exists(f'{a.layers}/{i:03d}.npy') else T[0]; now, D, c = wear(a, i, T, use); picture(now + D * a.gain).save(f'{a.out}/{i:03d}.png'); print(f'{i}: {float((c < .08).mean()):.1%} without detail', flush=True)

if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('do', choices=['cover', 'keys', 'again', 'apply']); [A.add_argument(q) for q in ('frames', 'tab', 'layers')]; A.add_argument('out', nargs='?'); A.add_argument('--keys'); A.add_argument('--only'); A.add_argument('--prompts', default='tools/polish.json'); A.add_argument('--strip'); A.add_argument('--model', default=os.environ.get('KLEIN', 'klein')); A.add_argument('--embeds', default='.assets/embeds')
    A.add_argument('--mid', type=float, default=10); A.add_argument('--most', type=float, default=26); A.add_argument('--odd', type=float, default=1); A.add_argument('--rim', type=int, default=3); A.add_argument('--gain', type=float, default=1); A.add_argument('--up', type=float, default=8); A.add_argument('--down', type=float, default=15); A.add_argument('--bare'); A.add_argument('--seed', type=int, default=0); A.add_argument('--force', action='store_true')
    a = A.parse_args(); cv2.setNumThreads(3); dict(cover=cover, keys=keys, again=again, apply=apply)[a.do](a)
