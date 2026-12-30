"""
Fill the moments between path-traced ones. The 3D scene knows exactly where every visible point was in both neighbours
(tools/motion.ts), so the finished pictures can be laid onto the moment between them: no guessing, no ghosts.
    tween.py plan <inbox> <plan.json> --n 127     which moments must be rendered for real, judged on quick live pictures
    tween.py fill <inbox> <keys> <out>            the others, from raw light, before developing
Both are run by tools/film.mjs, which drops NNN.json + NNN.bin into the inbox.
"""
import argparse, json, math, os, time
import cv2, numpy as np
from scipy import ndimage

def tables(path, w, h, n):
    """The file holds n tables: where each pixel was (picture 0 xy, picture 1 xy), how far away (0, 1, now), whether it is a leaf. A quick picture may follow."""
    d = np.fromfile(path, np.uint8); N = w * h; T = []
    for k in range(n): q = d[k * N * 21:]; T.append((q[:N * 8].view('<u2').reshape(h, w, 4).astype(np.float32) / 65535 * 1.5 - .25, q[N * 8:N * 20].copy().view('<f4').reshape(h, w, 3), (q[N * 20:N * 21].reshape(h, w) & 1).astype(bool)))
    rest = d[n * N * 21:]; return T, rest.reshape(h, w, 4)[..., :3].astype(np.float32) / 255 if len(rest) else None
def inbox(src):
    wait = time.time()
    while True:
        F = sorted((f for f in os.listdir(src) if f.endswith('.json')), key=lambda f: int(f[:-5]))
        if F: j = json.load(open(f'{src}/{F[0]}')); b = f'{src}/{F[0][:-5]}.bin'; yield j, *tables(b, j['w'], j['h'], len(j['cams'])); os.remove(b); os.remove(f'{src}/{F[0]}'); wait = time.time()
        elif os.path.exists(src + '/end') or time.time() - wait > 900: return
        else: time.sleep(.1)
def sky(uv, z, now, cams, w, h):
    """Open sky and the view through windows is infinitely far away: it only turns with the camera"""
    m = z[..., 2] == 0
    if not m.any(): return m
    yy, xx = np.nonzero(m); V, P = [np.array(q).reshape(4, 4).T for q in (now['view'], now['proj'])]; d = np.c_[((xx + .5) / w * 2 - 1 + P[0, 2]) / P[0, 0], (1 - (yy + .5) / h * 2 + P[1, 2]) / P[1, 1], -np.ones(len(xx))] @ V[:3, :3]
    for k, c in enumerate(cams):
        V, P = [np.array(q).reshape(4, 4).T for q in (c['view'], c['proj'])]; e = d @ V[:3, :3].T; s = np.maximum(-e[:, 2], 1e-3); uv[yy, xx, k * 2] = ((e[:, 0] * P[0, 0] - P[0, 2] * s) / s * .5 + .5); uv[yy, xx, k * 2 + 1] = .5 - (e[:, 1] * P[1, 1] - P[1, 2] * s) / s * .5; z[yy, xx, k] = np.where(e[:, 2] < -1e-3, 0, -1)
    return m
pack = lambda x: x / (1 + x); unpack = lambda y: y / np.maximum(1 - y, 1e-3)

def tween(keys, depths, uv, z, leaf, far, t=.5, crisp=.3):
    """keys: two raw pictures; depths: how far away every pixel of them is; the rest describes the moment to make"""
    H, W = z.shape[:2]; h, w = keys[0].shape[:2]; S, Q = [], []
    for k, (x, (dk, lk)) in enumerate(zip(keys, depths)):
        u, v = uv[..., k * 2], uv[..., k * 2 + 1]; e = z[..., k]; inside = (u > 0) & (u < 1) & (v > 0) & (v < 1) & (e >= 0)
        dh, dw = dk.shape; got = cv2.remap(dk, u * dw - .5, v * dh - .5, cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE); lf = cv2.remap(lk.astype(np.uint8), u * dw - .5, v * dh - .5, cv2.INTER_NEAREST) > 0
        ok = inside & np.where(far, got == 0, (got > 0) & (np.abs(got - e) < np.where(leaf | lf, .15, .012) * e + .008))
        # Pixels on an outline are a mix of what is in front and behind: trust them only if nothing else is known
        g = np.where(dk > 0, dk, 1e3); rim = (cv2.dilate(g, np.ones((3, 3))) - cv2.erode(g, np.ones((3, 3))) > .04 * g + .01).astype(np.float32); rim = cv2.remap(rim, u * dw - .5, v * dh - .5, cv2.INTER_LINEAR)
        S.append(cv2.remap(pack(x), u * w - .5, v * h - .5, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)); Q.append(ok * (1 - .93 * np.clip(rim, 0, 1)) * ((1 - t) if k == 0 else t))
    q = Q[0] + Q[1]; hole = q <= 0; o = (S[0] * Q[0][..., None] + S[1] * Q[1][..., None]) / np.maximum(q, 1e-6)[..., None]
    if hole.any(): i = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True); o = np.where(hole[..., None], o[i[0], i[1]], o)
    big = ndimage.binary_opening(hole, np.ones((5, 5)))
    o = cv2.resize(o, (w, h), interpolation=cv2.INTER_AREA); o = o + crisp * (o - cv2.GaussianBlur(o, (0, 0), .8))  # moving a picture softens it a touch
    return np.maximum(unpack(np.clip(o, 0, .9999)), 0), float(big.mean())

def plan(a):
    """Frames sit 8 apart, 4, 2 or 1. A stretch may be filled if filling it from quick live pictures gives the same quick live pictures."""
    D, L, M = {}, {}, {}
    for j, T, live in inbox(a.src): D[j['i']] = (T[0][1][..., 2], T[0][2]); L[j['i']] = live; M[j['i']] = [(q, T[k], j['cams'][k], j['now']) for k, q in enumerate(j['pairs'])]
    err, soft = {}, lambda x: cv2.blur(x, (7, 7))
    for i in M:
        for (p, q), (uv, z, leaf), cams, now in M[i]:
            if p == q: continue
            uv, z = uv.copy(), z.copy(); h, w = z.shape[:2]; far = sky(uv, z, now, cams, w, h); x, hole = tween([L[p] ** 2.2 * .9, L[q] ** 2.2 * .9], [D[p], D[q]], uv, z, leaf, far, (i - p) / (q - p), 0); d = soft(np.abs((x / .9) ** (1 / 2.2) - L[i]).mean(2)) * 255
            err[i, p, q] = (float(np.percentile(d, 99.5)), hole)
    real = set()
    def cut(p, q):
        real.update((p, q)); E = [err[i, p, q] for i in range(p + 1, q) if (i, p, q) in err]
        if q - p > 1 and (len(E) < q - p - 1 or max(e[0] for e in E) > a.error or max(e[1] for e in E) > a.holes): m = p + max(1, 2 ** int(math.log2(q - p - 1))) if q - p > 2 else p + 1; cut(p, m); cut(m, q)
    for p in range(0, a.n - 1, 8): cut(p, min(p + 8, a.n - 1))
    real = sorted(real); json.dump(dict(n=a.n, real=real, error={f'{i}<{p},{q}': [round(v, 4) for v in e] for (i, p, q), e in err.items()}), open(a.out, 'w')); print(f'plan: render {len(real)} of {a.n}', flush=True)

def fill(a):
    depth = {}
    for j, T, _ in inbox(a.src):
        t0 = time.time(); (uv, z, leaf) = T[0]
        if j.get('key') is not None: depth[j['key']] = (z[..., 2].copy(), leaf); [depth.pop(k) for k in sorted(depth)[:-2]]; continue
        uv, z = uv.copy(), z.copy(); far = sky(uv, z, j['now'], j['cams'][0], j['w'], j['h']); p, q = j['pair']; x, hole = tween([np.load(f'{a.keys}/{k:03d}.npy').astype(np.float32) for k in (p, q)], [depth[p], depth[q]], uv, z, leaf, far, (j['i'] - p) / (q - p)); n = f"{a.out}/{j['i']:03d}"
        np.save(n + '.part.npy', np.minimum(x, 6e4).astype(np.float16)); os.replace(n + '.part.npy', n + '.npy'); print(f"filled {j['i']} from {p} and {q}: {time.time() - t0:.1f}s, {hole * 100:.1f}% unseen", flush=True)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); S = ap.add_subparsers(dest='do', required=True); b = S.add_parser('plan'); b.add_argument('src'); b.add_argument('out'); b.add_argument('--n', type=int, required=True); b.add_argument('--error', type=float, default=28); b.add_argument('--holes', type=float, default=.015)
    b = S.add_parser('fill'); b.add_argument('src'); b.add_argument('keys'); b.add_argument('out'); a = ap.parse_args(); cv2.setNumThreads(3); (plan if a.do == 'plan' else fill)(a)
