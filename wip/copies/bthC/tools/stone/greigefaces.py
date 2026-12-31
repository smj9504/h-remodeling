"""Makes GreigeFaces: twenty different faces of 1.2 x 0.6 m of one marble-look porcelain series, 4 by 5 in one picture of 4.8 x 3.0 m, out of the Greige slab.
Every face is another piece of the slab, turned, stretched and bent, with hairline cracks and grain drawn at full size so that it stays sharp close up. Needs numpy, scipy, opencv"""
import os, numpy as np, cv2
from scipy.ndimage import gaussian_filter as G
R = os.path.dirname(os.path.abspath(__file__)) + '/'
W, H, NX, NY = 1280, 640, 4, 5; K = W / 1.2; rs = np.random.default_rng(23)
src = cv2.imread(R + 'Greige/Greige_Color.jpg').astype(np.float32) / 255; k0 = src.shape[1] / 3.0
up = cv2.resize(src, None, fx=2, fy=2, interpolation=cv2.INTER_LANCZOS4); k1 = k0 * 2
up = np.clip(up + .7 * (up - G(up, (1.5, 1.5, 0))), 0, 1)
# the black pinholes of the slab grow into beetles once they are enlarged: fill them with the ground around them
ground = G(up, (9, 9, 0)); hole = np.clip(((ground - up).mean(2) - .13) * 9, 0, 1); hole = np.clip(G(hole, 1.4) * 1.6, 0, 1)[..., None]; up = up * (1 - .8 * hole) + ground * .8 * hole
def noise(s, h=H, w=W, a=1.0):
    """Smooth noise, features of s metres, about -1..1; a stretches it along x"""
    q = max(1, int(s * K / 5)); n = G(rs.standard_normal((h // q + 4, w // q + 4)), (s * K / q / 2.2, a * s * K / q / 2.2), mode='wrap'); n /= np.abs(n).max(); return cv2.resize(n.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
y, x = np.mgrid[0:H, 0:W].astype(np.float32); X, Y = (x / K - .6), (y / K - .3)
def crack(m, a, b, wob, wide, seed):
    """One hairline from a to b (metres on the tile), wandering the way stone breaks: short straight bits with small jumps, a side branch now and then"""
    r = np.random.default_rng(seed); L = np.hypot(b[0] - a[0], b[1] - a[1]); n = max(5, int(L / .006)); d = np.array([b[0] - a[0], b[1] - a[1]]) / L; q = np.array([-d[1], d[0]]); off = np.cumsum(r.standard_normal(n + 1) * wob * .006 ** .5); off -= np.linspace(off[0], off[-1], n + 1); off = G(off, .7) + .00035 * r.standard_normal(n + 1)
    p = np.array(a) + np.linspace(0, L, n + 1)[:, None] * d + off[:, None] * q; px = ((p + [.6, .3]) * K * 16).astype(np.int32); w = np.clip(G(r.standard_normal(n + 1), 9) * 3 + 1, .3, 1.6) * wide
    for i in range(n): cv2.line(m, tuple(map(int, px[i])), tuple(map(int, px[i + 1])), 1.0, max(1, int(round(w[i]))), cv2.LINE_AA, 4)
    if L > .25:
        for _ in range(r.integers(1, 4)): i = r.integers(2, n - 1); t = np.arctan2(d[1], d[0]) + r.choice([-1, 1]) * r.uniform(.4, 1.1); l = r.uniform(.05, .22); crack(m, p[i], p[i] + l * np.array([np.cos(t), np.sin(t)]), wob * .8, wide * .7, int(r.integers(1 << 30)))
out = np.zeros((NY * H, NX * W, 3), np.float32); mean = src.astype(np.float64).mean((0, 1)).astype(np.float32)
# where on the slab each face comes from: spread evenly, then shaken
spots = [((i + .5) / 6 * 3.0, (j + .5) / 4 * 2.0) for j in range(4) for i in range(6)]; rs.shuffle(spots)
for f in range(NX * NY):
    t = rs.uniform(-.3, .3) + (np.pi if f % 2 else 0); s = rs.uniform(.84, 1.1); fx = -1 if f % 3 == 0 else 1
    wx = .06 * noise(.45) + .007 * noise(.12) + .0009 * noise(.03); wy = .05 * noise(.42) + .007 * noise(.11) + .0009 * noise(.03)
    # as far in from the edge of the slab as the turned face needs
    ex, ey = s * (.6 * abs(np.cos(t)) + .3 * abs(np.sin(t))) + .06, s * (.6 * abs(np.sin(t)) + .3 * abs(np.cos(t))) + .05; cx, cy = np.clip(spots[f][0], ex, 3 - ex), np.clip(spots[f][1], ey, 2 - ey)
    u, v = (X * fx + wx) * s, (Y + wy) * s; U = cx + u * np.cos(t) - v * np.sin(t); V = cy + u * np.sin(t) + v * np.cos(t)
    im = cv2.remap(up, (U * k1).astype(np.float32), (V * k1).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
    # quiet the ground a little and lift what crosses it, so that a vein is a line and not a cloud
    low = G(im, (22, 22, 0)); d = im - low; lum = d.mean(2, keepdims=True); g_ = low.mean(2, keepdims=True); low = low * .55 + mean * (g_ / mean.mean()) * .45; im = low * .7 + (mean * .7 + low.mean((0, 1)) * .3) * .3 + d * (.85 + .75 * np.clip(np.abs(lum) * 5, 0, 1) * np.where(lum > 0, 1, .7))
    # soft drifting clouds, warm and cool
    c = noise(.5, a=1.6) * .6 + noise(.17, a=1.8) * .4; im *= 1 + .06 * c[..., None]; im *= 1 + .012 * noise(.35)[..., None] * np.array([-1, 0, 1], np.float32)
    # cracks: white ones healed with calcite, thin rust ones
    main = rs.uniform(.25, .75) * (-1 if fx * (1 if f % 2 else -1) > 0 else 1)
    white, rust = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    for m, n, wide in ((white, rs.integers(3, 6), 1.3), (rust, rs.integers(3, 6), 1.0)):
        for _ in range(n):
            a_ = main + rs.uniform(-.35, .35) + (0 if rs.random() < .7 else 1.1); l = rs.choice([.35, .6, 1.5]); p0 = np.array([rs.uniform(-.6, .6), rs.uniform(-.3, .3)]); e = np.array([np.cos(a_), np.sin(a_)]) * l / 2; crack(m, p0 - e, p0 + e, .055, wide, int(rs.integers(1 << 30)))
    spk = .35 + .65 * np.clip(noise(.006) * 1.6 + .55, 0, 1); a = np.clip(noise(.12) * 1.6 + .5, .06, 1) * spk; b = np.clip(noise(.09) * 1.9 + .4, 0, 1) * spk
    white = G(white, .55); rust = G(rust, .5)
    halo = G(white, 4) * .5 * a; im += (np.array([.80, .855, .88], np.float32) - im) * np.clip(white * .55 * a + halo, 0, 1)[..., None]; im += (np.array([.27, .345, .43], np.float32) - im) * np.clip(rust * .55 * b + G(rust, 3) * .3 * b, 0, 1)[..., None]
    # grain of the glaze: crystals, flecks of lime and iron
    g = G(rs.standard_normal((H, W)).astype(np.float32), .7) * .012 + G(rs.standard_normal((H, W)).astype(np.float32), 1.9) * .018; im += g[..., None]
    for sg, amp, th in ((.9, .09, 3.7), (1.2, -.11, 3.7), (2.2, .07, 3.8)): q = G(rs.standard_normal((H, W)).astype(np.float32), sg); q /= q.std(); im += (amp * np.clip(q - th + .5, 0, 1))[..., None]
    im *= mean.mean() / im.mean() * (1 + .018 * rs.standard_normal()); im *= 1 + .0025 * rs.standard_normal(3); i, j = f % NX, f // NX; out[j * H:(j + 1) * H, i * W:(i + 1) * W] = im
out *= mean / out.astype(np.float64).mean((0, 1)); os.makedirs(R + 'GreigeFaces', exist_ok=True); cv2.imwrite(R + 'GreigeFaces/GreigeFaces_Color.jpg', (np.clip(out, 0, 1) * 255).astype(np.uint8), [1, 92])
