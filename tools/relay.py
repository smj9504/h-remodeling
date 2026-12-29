"""Photographs that move: redraw a few key frames of a scroll strip as photographs, then lay them back onto the 3D scene for every frame in between, so nothing flickers.
  python tools/relay.py kitchen [--set wide|tall] [--plan] [--work .assets/strips] [--out public/frames] [--model <folder or Hugging Face id>] [--w 1024] [--n 0]
Needs the strip rendered with depth first (node tools/frames.mjs kitchen --set wide --depth) and, for the best look, the key moments path-traced into <work>/<set>/<strip>/pt/NNN.png. Wording lives in tools/photo.json ("strips"). Finished keys are kept, so a stopped run can be started again."""
import argparse, gc, glob, json, os, sys, time
import cv2, numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); C = json.load(open(f'{HERE}/photo.json')); f32 = np.float32
lab = lambda a: cv2.cvtColor(a.astype(f32), cv2.COLOR_RGB2LAB); rgb = lambda a: np.clip(cv2.cvtColor(a.astype(f32), cv2.COLOR_LAB2RGB), 0, 1)
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s); lo = lambda a, n: cv2.erode(a, np.ones((n, n))); hi = lambda a, n: cv2.dilate(a, np.ones((n, n)))
to8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)

def load(folder, i, scale=1):
    """One frame: colour, distance and camera, and the world position of every pixel. "clean" is the picture without drawn lines and labels, when there is one."""
    f = f'{folder}/{i:03d}'; j = json.load(open(f + '.json')); full = np.asarray(Image.open(f + '.png').convert('RGB')) / f32(255); h, w = full.shape[:2]
    c = np.asarray(Image.open(f + '-clean.png').convert('RGB')) / f32(255) if os.path.exists(f + '-clean.png') else full
    z = np.fromfile(f + '.depth', f32).reshape(j.get('h', h), j.get('w', w))
    if z.shape != (h, w): z = cv2.resize(z, (w, h), interpolation=cv2.INTER_NEAREST)
    lines = full - c if c is not full else None
    if scale != 1: h, w = int(h * scale), int(w * scale); c = cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA); z = cv2.resize(z, (w, h), interpolation=cv2.INTER_NEAREST)
    V, P = (np.array(j[k], np.float64).reshape(4, 4).T for k in ('view', 'proj')); x, y = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, 1 - (np.arange(h) + .5) / h * 2)
    X = np.stack([(x + P[0, 2]) / P[0, 0] * z, (y + P[1, 2]) / P[1, 1] * z, -z, np.ones_like(z)], -1)
    return dict(i=i, p=j['p'], lab=lab(c), rgb=c, lines=lines, z=z, V=V, P=P, W=(X @ np.linalg.inv(V).T), w=w, h=h)

def one_surface(z):
    """1 where a pixel shows one surface only. 1/distance is flat across any plane, so only real outlines stand out; the far side of an outline is dropped more widely."""
    d = (1 / np.maximum(z, 1e-3)).astype(f32); m = cv2.blur(d, (3, 3)); e = (np.abs(d - m) / m > .006).astype(f32)
    return 1 - np.maximum(hi(e, 3), hi(e, 9) * (d < cv2.blur(d, (9, 9)) * .998)).astype(f32)

def look(f, k):
    """Where every pixel of frame f sits in key k, and how far the key can be trusted there"""
    c = f['W'] @ k['V'].T; z = -c[..., 2]; q = np.maximum(z, 1e-3)
    u = (((k['P'][0, 0] * c[..., 0] / q - k['P'][0, 2]) + 1) / 2 * k['w'] - .5).astype(f32); v = ((1 - (k['P'][1, 1] * c[..., 1] / q - k['P'][1, 2])) / 2 * k['h'] - .5).astype(f32)
    s = lambda a, o=cv2.INTER_LINEAR: cv2.remap(a, u, v, o, borderMode=cv2.BORDER_REPLICATE)
    if 'clean' not in k: k.update(clean=one_surface(k['z']), zn=lo(k['z'], 3), zx=hi(k['z'], 3))
    tol = .012 * q + .01; ok = (z > .05) & (u > 1) & (u < k['w'] - 2) & (v > 1) & (v < k['h'] - 2) & (s(k['clean']) > .98) & (z > s(k['zn'], cv2.INTER_NEAREST) - tol) & (z < s(k['zx'], cv2.INTER_NEAREST) + tol)
    edge = np.minimum(np.minimum(u, k['w'] - u) / k['w'], np.minimum(v, k['h'] - v) / k['h'])
    a = np.abs(np.gradient(u, axis=1) * np.gradient(v, axis=0) - np.gradient(u, axis=0) * np.gradient(v, axis=1)) * (f['w'] / k['w']) ** 2  # stretched where the key saw the surface at a flatter angle
    e = np.linalg.norm((s(k['lab']) - f['lab']) * f32([.6, 1, 1]), axis=-1)  # painted, covered or lit up in between
    t = (np.clip(edge * 14, 0, 1) * np.clip((a - .12) / .3, 0, 1) * np.clip(1.6 - blur(e, 1.5) / 10, 0, 1) * ok).astype(f32)
    return s, np.minimum(blur(lo(t, 3), 1.0), t)

def project(f, keys, gap, base=None):
    """keys: (frame, photograph in Lab). The nearest keys count most, further ones only fill what those cannot see, the rest keeps the 3D render (or `base`, its path-traced version) in the photographs' broad colour."""
    acc, W, A = np.zeros_like(f['lab']), np.zeros(f['z'].shape, f32), np.zeros(f['z'].shape, f32); shift, sw = np.zeros_like(acc), np.zeros_like(W)
    for k, ph in keys:
        far = abs(f['i'] - k['i']) / max(gap, 1); near = max(1 - far, 0) ** 1.5 + 1e-3; fade = np.clip(3 - far, 0, 1); s, t = look(f, k)
        if fade <= 0: continue
        d = 'shift' if base is None else 'shift_pt'
        if d not in k: k[d] = blur(ph - (k['lab'] if base is None else k.get('pt', k['lab'])), 18 * k['w'] / 1024)
        acc += s(ph, cv2.INTER_CUBIC) * (t * near * fade)[..., None]; W += t * near * fade; A = np.maximum(A, t * fade); q = (t + 1e-4) * near; shift += s(k[d]) * q[..., None]; sw += q
    a = np.clip(A * 4, 0, 1)[..., None]; base = (f['lab'] if base is None else base) + shift / np.maximum(sw, 1e-9)[..., None]
    return base * (1 - a) + acc / np.maximum(W, 1e-9)[..., None] * a, a[..., 0]

def plan(folder, n, enough, most):
    """Key frames, last frame first: walk back until too little of the picture is still covered by the keys so far"""
    S = [load(folder, i, .5) for i in range(n)]; keys = [n - 1]; i = n - 2; cover = lambda i: np.max([look(S[i], S[k])[1] for k in keys[-3:]], 0).mean()
    while i > 0:
        if cover(i) < enough or keys[-1] - i >= most: keys.append(min(i + 1, keys[-1] - 1) if keys[-1] - i > 3 else i)
        i = min(i, keys[-1]) - 1
    return keys + ([0] if keys[-1] else [])

def lock(photo, design, colour, light):
    """Keep the photograph's detail, but pull broad colour and brightness back to the 3D design"""
    s = photo.shape[1] / 1024; o = photo.copy()
    for c, k, sg in ((0, light, 60), (1, colour, 14), (2, colour, 14)): o[..., c] += k * (blur(design[..., c], sg * s) - blur(photo[..., c], sg * s))
    return o

PH = [('before', .14), ('design', .30), ('demolition', .44), ('construction', .84), ('finished', 9)]
def words(strip, p, patch):
    T = C['strips'][strip]; T = T if isinstance(T, str) else T[next(n for n, e in PH if p < e)]
    return ' '.join([C['patch'] if patch else C['start'], C['keep'], T, C['outside' if strip in ('exterior', 'decking') else 'inside']])

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('strip'); ap.add_argument('--set', default='wide'); ap.add_argument('--plan', action='store_true'); ap.add_argument('--work', default='.assets/strips'); ap.add_argument('--out', default='public/frames'); ap.add_argument('--model', default=os.environ.get('KLEIN', 'black-forest-labs/FLUX.2-klein-4B'))
    ap.add_argument('--w', type=int, default=1024); ap.add_argument('--enough', type=float, default=.5); ap.add_argument('--most', type=int, default=9); ap.add_argument('--n', type=int, default=0); ap.add_argument('--seed', type=int, default=1); ap.add_argument('--quality', type=int, default=76)
    a = ap.parse_args(); t0 = time.time(); say = lambda m: print(f'{time.time() - t0:7.0f}s {m}', flush=True); src = f'{a.work}/{a.set}/{a.strip}'; out = f'{a.out}/{a.set}/{a.strip}'; n = a.n or len(glob.glob(f'{src}/[0-9][0-9][0-9].depth'))
    if not n: sys.exit(f'nothing in {src}')
    pf = f'{src}/keys.json'; ks = json.load(open(pf)) if os.path.exists(pf) else plan(src, n, a.enough, a.most); json.dump(ks, open(pf, 'w')); say(f'{n} frames, {len(ks)} keys: {ks}')
    if a.plan: sys.exit()
    # The strips on either side already have photographs of the shared moment
    done = []
    if '-' in a.strip:
        for name, end in zip(a.strip.split('-'), (-1, 0)):
            d = f'{a.work}/{a.set}/{name}'; have = sorted(glob.glob(f'{d}/key*.png'))
            if have: i = int(have[end][-7:-4]); k = load(d, i); k['i'] = -.01 if end else n - .99; done.append((k, lab(np.asarray(Image.open(have[end]).convert('RGB').resize((k['w'], k['h']), Image.LANCZOS)) / f32(255))))
        ks = [k for k in ks if 2 < k < n - 3] if len(done) == 2 else ks
    todo = [k for k in ks if not os.path.exists(f'{src}/key{k:03d}.png')]; pipe = None
    if todo:
        import torch; from diffusers import Flux2KleinPipeline; import hashlib; torch.set_grad_enabled(False)
        text = {(k, b): words(a.strip, json.load(open(f'{src}/{k:03d}.json'))['p'], b) for k in todo for b in (False, True)}; cache = f'{a.work}/words'; os.makedirs(cache, exist_ok=True); at = lambda q: f'{cache}/{hashlib.sha1(q.encode()).hexdigest()[:14]}.pt'
        new = [q for q in dict.fromkeys(text.values()) if not os.path.exists(at(q))]
        if new:
            pipe = Flux2KleinPipeline.from_pretrained(a.model, transformer=None, vae=None, dtype=torch.bfloat16)
            for q in new: torch.save(pipe.encode_prompt(prompt=q)[0].clone(), at(q))
            del pipe; gc.collect()
        pipe = Flux2KleinPipeline.from_pretrained(a.model, text_encoder=None, tokenizer=None, dtype=torch.bfloat16); pipe.set_progress_bar_config(disable=True); say('model ready')
    for i in ks:
        f = load(src, i); fn = f'{src}/key{i:03d}.png'
        if i in todo:
            if os.path.exists(f'{src}/pt/{i:03d}.png'): f['pt'] = lab(np.asarray(Image.open(f'{src}/pt/{i:03d}.png').convert('RGB').resize((f['w'], f['h']), Image.LANCZOS)) / f32(255))
            near = sorted(done, key=lambda d: abs(d[0]['i'] - i))[:3]; (start, cov) = project(f, near, a.most * 1.5, f.get('pt')) if near else (f.get('pt', f['lab']), np.zeros(f['z'].shape, f32)); W, H = a.w // 16 * 16, round(a.w * f['h'] / f['w'] / 16) * 16
            im = Image.fromarray(to8(rgb(start))).resize((W, H), Image.LANCZOS)
            r = pipe(image=[im], prompt_embeds=torch.load(at(text[i, cov.mean() > .15])), height=H, width=W, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(a.seed)).images[0]
            r = lock(lab(np.asarray(r.resize((f['w'], f['h']), Image.LANCZOS)) / f32(255)), start, *C['lock']); m = (blur(lo(cov, 5), 3) ** 2)[..., None]; Image.fromarray(to8(rgb(r * (1 - m) + start * m))).save(fn); say(f'key {i}, {cov.mean():.0%} carried over')
        done.append((f, lab(np.asarray(Image.open(fn).convert('RGB')) / f32(255))))
    del pipe; gc.collect(); os.makedirs(out, exist_ok=True); at_ = sorted(d[0]['i'] for d in done)
    for i in range(n):
        f = load(src, i); L, R = max([k for k in at_ if k <= i], default=at_[0]), min([k for k in at_ if k >= i], default=at_[-1])
        o = rgb(project(f, sorted(done, key=lambda d: abs(d[0]['i'] - i))[:5], max(R - L, 1))[0]); o = o + f['lines'] if f['lines'] is not None else o
        Image.fromarray(to8(o)).save(f'{out}/{i:03d}.webp', quality=a.quality, method=5)
    say('frames done')
