"""How the picture moves from each frame of a strip to the next, so the site can glide between them instead of dissolving.
  python tools/moves.py <folder of NNN.webp>     writes moves.json: one affine map [a, b, c, d, e, f] per step
A point (x, y) of frame k, in fractions of the picture, sits at (a x + c y + e, b x + d y + f) in frame k + 1."""
import glob, json, sys
import cv2
import numpy as np

W = 720
def match(a, b, A, B):
    """The best single affine map for the whole picture, or None. Near and far things move differently, so the fit is loose on purpose."""
    m = cv2.BFMatcher().knnMatch(A[1], B[1], k=2) if A[1] is not None and B[1] is not None and len(B[1]) > 1 else []
    m = [p[0] for p in m if len(p) == 2 and p[0].distance < .75 * p[1].distance]
    if len(m) < 24: return None
    p, q = np.float32([A[0][i.queryIdx].pt for i in m]), np.float32([B[0][i.trainIdx].pt for i in m])
    M, ok = cv2.estimateAffine2D(p, q, method=cv2.RANSAC, ransacReprojThreshold=W * .012, maxIters=4000, confidence=.995)
    if M is None or ok.sum() < 20: return None
    # Every part of the picture counts the same, however much texture it has
    p, q = p[ok[:, 0] > 0], q[ok[:, 0] > 0]; cell = (p[:, 0] // 90).astype(int) * 100 + (p[:, 1] // 90).astype(int); n = dict(zip(*np.unique(cell, return_counts=True)))
    w = np.sqrt([1 / n[c] for c in cell])[:, None]; X = np.c_[p, np.ones(len(p))]; M = np.linalg.lstsq(X * w, q * w, rcond=None)[0].T
    s = np.linalg.svd(M[:, :2])[1]
    if s[0] > 1.6 or s[1] < .6: return None
    return M

def soft(v): return cv2.GaussianBlur(v, (0, 0), 3).astype(np.float32)
def off(M, a, b):
    """How far apart the two pictures still are: the calmer half of the picture counts, since the other half may be new work"""
    h, w = a.shape; seen = cv2.warpAffine(np.full_like(a, 255), M, (w, h)) > 250
    if seen.mean() < .5: return 1e9
    e = np.abs(soft(cv2.warpAffine(a, M, (w, h))) - soft(b))[seen]; return float(np.minimum(e, 40).mean() + np.percentile(e, 60))
def settle(M, a, b):
    """Pull a nearly right map into place by brightness alone"""
    try: return cv2.findTransformECC(soft(b) / 255, soft(a) / 255, np.float32(cv2.invertAffineTransform(M)), cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-5), None, 5)[1]
    except cv2.error: return None

if __name__ == '__main__':
    F = sorted(glob.glob(sys.argv[1] + '/[0-9][0-9][0-9].webp')); I = [cv2.imread(f, cv2.IMREAD_GRAYSCALE) for f in F]
    I = [cv2.resize(i, (W, round(W * i.shape[0] / i.shape[1])), interpolation=cv2.INTER_AREA) for i in I]; sift = cv2.SIFT_create(4000, contrastThreshold=.02); K = [sift.detectAndCompute(i, None) for i in I]; H = I[0].shape[0]
    own = [match(I[k], I[k + 1], K[k], K[k + 1]) for k in range(len(F) - 1)]; rest = np.float64([[1, 0, 0], [0, 1, 0]]); out = []; left = []
    for k in range(len(own)):
        # The camera never jumps, so the steps around this one are a good guess where the work has changed too much to compare
        near = [v for v in (next((v for v in own[k - 1::-1] if v is not None), None) if k else None, next((v for v in own[k + 1:] if v is not None), None)) if v is not None]
        tries = [v for v in (own[k], *near, np.mean(near, 0) if near else None, rest) if v is not None]
        tries += [cv2.invertAffineTransform(v) for v in (settle(t, I[k], I[k + 1]) for t in tries) if v is not None and abs(np.linalg.det(v[:, :2])) > .3]
        M = min(tries, key=lambda t: off(t, I[k], I[k + 1])); left.append((off(M, I[k], I[k + 1]), off(rest, I[k], I[k + 1])))
        out.append([round(float(v), 5) for v in (M[0, 0], M[1, 0] * W / H, M[0, 1] * H / W, M[1, 1], M[0, 2] / W, M[1, 2] / H)])
    json.dump(out, open(sys.argv[1] + '/moves.json', 'w'), separators=(',', ':')); print(len(out), 'steps, left over / without gliding:', ' '.join(f'{k}:{a:.0f}/{b:.0f}' for k, (a, b) in enumerate(left) if a > 12))
