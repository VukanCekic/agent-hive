# Tileable surface detail, made from scratch: RG = normal, B = height.
import sys, numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from PIL import Image
out = sys.argv[1]
def spec(n, beta, seed, lo=0, hi=1e9):
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n)*n; fx, fy = np.meshgrid(f, f); k = np.hypot(fx, fy); k[0,0]=1
    a = k**(-beta/2)*((k>=lo)&(k<=hi)); a[0,0]=0
    v = np.real(np.fft.ifft2(np.fft.fft2(r.normal(size=(n,n)))*a)); return (v-v.mean())/v.std()
def worley(n, cells, seed, warp=0, stretch=(1,1)):
    r = np.random.default_rng(seed); g = int(np.sqrt(cells)); u = (np.stack(np.meshgrid(np.arange(g), np.arange(g)),-1).reshape(-1,2)+r.uniform(.05,.95,(g*g,2)))/g
    p = np.concatenate([u+[i,j] for i in(-1,0,1) for j in(-1,0,1)]); t = cKDTree(p*np.array(stretch))
    x, y = np.meshgrid((np.arange(n)+.5)/n, (np.arange(n)+.5)/n)
    if warp: x = x+warp*spec(n,3.2,seed+1); y = y+warp*spec(n,3.2,seed+2)
    d,_ = t.query(np.stack([x%1, y%1],-1).reshape(-1,2)*np.array(stretch), k=2); return d[:,0].reshape(n,n)*g, d[:,1].reshape(n,n)*g
def save(h, name, strength, q=92):
    h = (h-h.min())/(h.max()-h.min()); dx = (np.roll(h,-1,1)-np.roll(h,1,1))*strength*h.shape[0]/512; dy = (np.roll(h,-1,0)-np.roll(h,1,0))*strength*h.shape[0]/512
    l = np.sqrt(dx*dx+dy*dy+1); im = np.stack([-dx/l*.5+.5, -dy/l*.5+.5, h],-1); Image.fromarray((np.clip(im,0,1)*255+.5).astype(np.uint8)).save(f"{out}/{name}.webp", quality=q, method=6); print(name, h.shape, 'mean', h.mean().round(3))
n=512
f1,f2 = worley(n, 24**2, 3, .012); pits = np.clip((f2-f1)*2.2,0,1)**.6           # plated scales
g1,g2 = worley(n, 70**2, 9, .004); pores = np.clip(g1*2.2,0,1)
save(gaussian_filter(.62*pits+.16*pores+.07*spec(n,1.6,5),.7,mode='wrap'), 'chitin', 7)
n=1024
a1,a2 = worley(n, 9**2, 11, .035); veins = np.exp(-((a2-a1)/.085)**2)                # thick vein net
b1,b2 = worley(n, 26**2, 21, .018); fine = np.exp(-((b2-b1)/.13)**2)
c1,c2 = worley(n, 90**2, 31, .006); cells=np.clip(c1*1.6,0,1)
h = .95*gaussian_filter(veins,2.2,mode='wrap')+.34*gaussian_filter(fine,1.2,mode='wrap')*(1-veins)+.10*(1-cells)+.16*spec(n,3,41)*.5
save(gaussian_filter(h,.8,mode='wrap'), 'flesh', 8, 90)
