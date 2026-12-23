# Joins the workers' texels, bleeds the borders and writes the texture the page loads: python finish.py <raw folder> <assets> name:texels ...
import sys, glob, numpy as np
from PIL import Image
d, out = sys.argv[1:3]
for spec in sys.argv[3:]:
    name, n = spec.split(':'); n = int(n); A = np.zeros((n, n, 5), np.uint8)
    for f in glob.glob(f'{d}/{name}.part*'): p = np.fromfile(f, np.uint8).reshape(n, n, 5); m = p[..., 4] > A[..., 4]; A[m] = p[m]
    v = A[..., :4].astype(np.float32); m = A[..., 4] > 0; cov = m.mean()
    for _ in range(6):
        s = np.zeros_like(v); c = np.zeros((n, n), np.float32)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)): mm = np.roll(m, sh, ax); s += np.roll(v, sh, ax) * mm[..., None]; c += mm
        f = ~m & (c > 0); v[f] = s[f] / c[f][:, None]; m = m | f
    v[~m] = (128, 128, 255, 128); v = v.round().astype(np.uint8); G = np.zeros((2 * n, 2 * n), np.uint8); G[:n, :n] = v[..., 0]; G[:n, n:] = v[..., 1]; G[n:, :n] = v[..., 2]; G[n:, n:] = v[..., 3]
    Image.fromarray(G).save(f'{out}/{name}-skin.webp', quality=82, method=4); import os; print(name, 'covered', round(float(cov), 3), os.path.getsize(f'{out}/{name}-skin.webp') // 1024, 'KB')
