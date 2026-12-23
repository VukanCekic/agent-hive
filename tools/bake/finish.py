# Turns the raw renders into the pictures the page uses: python finish.py <raw folder> <public/assets/ui>
import sys, os, numpy as np
from PIL import Image, ImageFilter
raw, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True); L = lambda n: np.asarray(Image.open(f'{raw}/{n}.png').convert('RGB')).astype(float) / 255
def cut(n):  # same picture on black and on white gives the true edge transparency
    k, w = L(n + '.0'), L(n + '.1'); a = np.clip(1 - (w - k).mean(2), 0, 1); a[a < .02] = 0; return np.dstack([np.clip(k / np.maximum(a, .02)[..., None], 0, 1), a])
sv = lambda a, n, q=88: Image.fromarray((a * 255 + .5).astype(np.uint8)).save(f'{out}/{n}.webp', quality=q, method=6)
for n in os.listdir(raw):
    if not n.endswith('.png'): continue
    b = n[:-4]
    if b.startswith('frame-') and b.endswith('.0'): sv(cut(b[:-2]), b[:-2])
    elif b.startswith('unit-') and b.endswith('.0'):  # hologram: bright contours and folds, faint body
        c = cut(b[:-2]); g = c[..., :3].mean(2) * c[..., 3]; im = Image.fromarray((np.clip(g ** .7, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8)); s = np.asarray(im).astype(float) / 255; gx, gy = np.gradient(s); e = np.hypot(gx, gy) * 9; ax, ay = np.gradient(c[..., 3]); rim = np.hypot(ax, ay) * 1.6; al = np.clip(e * .85 + rim + s * .42, 0, 1) * np.clip(c[..., 3] * 1.2, 0, 1); Image.fromarray((np.dstack([np.ones_like(al)] * 3 + [al]) * 255).astype(np.uint8)).resize((128, 128), Image.LANCZOS).save(f'{out}/{b[:-2]}.webp', quality=90, method=6)
    elif b.startswith('face-'): sv(L(b), b, 86)
print(sorted((f, os.path.getsize(f'{out}/{f}') // 1024) for f in os.listdir(out)))
