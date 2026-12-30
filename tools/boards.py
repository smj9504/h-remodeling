"""Real floor boards: cuts the boards out of a scanned oak floor (Poly Haven oak_wood_planks, CC0) and lays the straight-grained ones out as ten rows of 20 cm, so every board of a floor can show a different real one.
  python tools/boards.py .assets"""
import glob, os, sys
import cv2, numpy as np
A = sys.argv[1]; out = f'{A}/OakBoards'; os.makedirs(out, exist_ok=True)
CUT = [(1892, 2040), (4, 166), (174, 318), (340, 474), (482, 626), (638, 786), (798, 948), (960, 1122), (1133, 1285), (1296, 1426), (1449, 1568), (1577, 1724), (1735, 1884)]; ROWS = [1, 7, 0, 6, 8, 11, 1, 0, 3, 6]; H, W, G = 2048, 2048, 204.8
for k, tag in (('diff', 'Color'), ('rough', 'Roughness'), ('nor_gl', 'NormalGL')):
    im = cv2.imread(glob.glob(f'{A}/oak_wood_planks/*_{k}_2k.jpg')[0]).astype(np.float32); o = np.zeros((H, W, 3), np.float32)
    for i, r in enumerate(ROWS):
        a, b = CUT[r]; y0, y1 = round(i * G), round((i + 1) * G); q = np.roll(im[a + 3:b - 3], i * 331, 1)
        if i % 2: q = q[:, ::-1].copy(); q[..., 2] = 255 - q[..., 2] if k == 'nor_gl' else q[..., 2]
        o[y0:y1] = cv2.resize(q, (W, y1 - y0), interpolation=cv2.INTER_CUBIC)
    # The scan is a brown rustic floor. Ours is a calm select grade under satin varnish: the rings stand out less, the red is gone, only the fine pores stay as dark as they were
    if k == 'diff':
        for i in range(len(ROWS)):
            y0, y1 = round(i * G), round((i + 1) * G); q = o[y0:y1]; pad = np.concatenate([q[:, -160:], q, q[:, :160]], 1); m = q.mean((0, 1)); mid = cv2.GaussianBlur(pad, (0, 0), 2.2, borderType=cv2.BORDER_REPLICATE)[:, 160:-160]; o[y0:y1] = m + (mid - m) * .52 + (q - mid) * .95
        l = o.mean(2, keepdims=True); o = l + (o - l) * .74
    cv2.imwrite(f'{out}/OakBoards_{tag}.jpg', np.clip(o, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 93])
