# 질감에서 울퉁불퉁함(노멀맵)과 반들거림 차이(거칠기맵)를 뽑아냄
# 밝기가 어두운 곳(다다미 골 사이, 나무 늦재, 회벽 모래알)을 살짝 파인 곳으로 봄
# 실행: python detail.py <tex 폴더>
import sys, os
import numpy as np
from PIL import Image
T = sys.argv[1] if len(sys.argv) > 1 else '.'
def load(n):
    a = np.asarray(Image.open(os.path.join(T, n)).convert('RGB')).astype(np.float32) / 255
    return (a ** 2.2) @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
def blur(a, r):
    if r <= 0: return a
    F = np.fft.rfft2(a); fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.rfftfreq(a.shape[1])[None, :]
    return np.fft.irfft2(F * np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2)), s=a.shape)
def shrink(img, k):
    return img if k == 1 else img.resize((img.width // k, img.height // k), Image.LANCZOS)
def normal(name, src, strength, hp=8, smooth=0.6, k=1):
    l = load(src); h = np.log(l + 0.02)
    h = blur(h, smooth) - blur(h, hp)                      # 큰 얼룩은 빼고 결만
    h /= (np.percentile(np.abs(h), 98) + 1e-6)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-gx, gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    img = ((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)
    shrink(Image.fromarray(img), k).save(os.path.join(T, name), quality=86, subsampling=0)
    print(name, os.path.getsize(os.path.join(T, name)) // 1024, 'KB')
    return h
def rough(name, h, base, amp, k=1):
    r = np.clip(base - amp * np.clip(h, -1, 1), 0.05, 1.0)
    g = (r * 255 + 0.5).astype(np.uint8)
    shrink(Image.fromarray(np.stack([g, g, g], -1)), k).save(os.path.join(T, name), quality=82)
    print(name, os.path.getsize(os.path.join(T, name)) // 1024, 'KB')
if __name__ == '__main__':
    h = normal('tatami_n.jpg', 'tatami.jpg', 0.9, hp=6, smooth=0.5, k=2); rough('tatami_r.jpg', h, 0.6, 0.22, k=2)   # 솟은 골풀은 반들, 골은 거칠게
    h = normal('wood_post_n.jpg', 'wood_post.jpg', 0.5, hp=10); rough('wood_post_r.jpg', h, 0.42, 0.12)
    h = normal('wood_ceil_n.jpg', 'wood_ceil.jpg', 0.5, hp=10)
    h = normal('wood_floor_n.jpg', 'wood_floor.jpg', 0.55, hp=10); rough('wood_floor_r.jpg', h, 0.28, 0.14)   # 툇마루: 닳아서 반들반들
    h = normal('plaster_n.jpg', 'plaster.jpg', 0.8, hp=5, smooth=0.6, k=2)
    h = normal('gold_n.jpg', 'gold.jpg', 0.35, hp=12, k=2); rough('gold_r.jpg', h, 0.32, 0.12, k=2)
