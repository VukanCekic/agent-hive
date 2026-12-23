# Height and tone to the packed picture the page loads: python floor.py <raw> <size> <out.webp> [relief]
import sys, os, numpy as np
from PIL import Image
raw, n, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]; k = float(sys.argv[4]) if len(sys.argv) > 4 else 1; A = np.fromfile(raw, np.float32).reshape(n, n, 2); h, t = A[..., 0], A[..., 1]
def blur(a, r):
    for ax in (0, 1):
        for _ in range(2): c = np.cumsum(np.concatenate([np.take(a, range(-r - 1, 0), ax), a, np.take(a, range(r), ax)], ax).astype(np.float64), ax); a = ((np.take(c, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * r + 1)).astype(np.float32)
    return a
s = n / 10 * k; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * s; l = 1 / np.sqrt(1 + gx * gx + gy * gy); f = n / 2048
ao = np.ones_like(h)
for r, w in ((5, 5.), (16, 2.6), (48, 1.2)): ao *= np.clip(1 - np.maximum(0, blur(h, max(1, int(r * f))) - h) * w, .35, 1)
g = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); Image.fromarray(np.block([[g(.5 - .5 * gx * l), g(.5 - .5 * gy * l)], [g(ao), g(t)]])).save(out, quality=80, method=4); print(out, os.path.getsize(out) // 1024, 'KB, height', h.min().round(2), h.max().round(2))
