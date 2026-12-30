"""Real floor boards: cuts the boards out of a scanned oak floor (Poly Haven oak_wood_planks, CC0) and lays them out as ten rows of 20 cm, so every board of a floor can show a different real one.
  python tools/boards.py .assets"""
import glob, os, sys
import cv2, numpy as np
A = sys.argv[1]; out = f'{A}/OakBoards'; os.makedirs(out, exist_ok=True)
CUT = [(1892, 2040), (4, 166), (174, 318), (340, 474), (482, 626), (638, 786), (798, 948), (960, 1122), (1133, 1285), (1296, 1426), (1449, 1568), (1577, 1724), (1735, 1884)]; ROWS = [1, 7, 2, 5, 8, 4, 6, 11, 12, 0]; H, W, G = 2048, 2048, 204.8
for k, tag in (('diff', 'Color'), ('rough', 'Roughness'), ('nor_gl', 'NormalGL')):
    im = cv2.imread(glob.glob(f'{A}/oak_wood_planks/*_{k}_2k.jpg')[0]).astype(np.float32); o = np.zeros((H, W, 3), np.float32)
    for i, r in enumerate(ROWS):
        a, b = CUT[r]; y0, y1 = round(i * G), round((i + 1) * G); q = np.roll(im[a + 3:b - 3], i * 331, 1)
        if i % 2: q = q[:, ::-1].copy(); q[..., 2] = 255 - q[..., 2] if k == 'nor_gl' else q[..., 2]
        o[y0:y1] = cv2.resize(q, (W, y1 - y0), interpolation=cv2.INTER_CUBIC)
    # the scan is a brown floor; ours is natural oak: lighter, less red, a little more contrast in the grain
    if k == 'diff': l = o.mean(2, keepdims=True); o = l + (o - l) * .85
    cv2.imwrite(f'{out}/OakBoards_{tag}.jpg', np.clip(o, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 93])
