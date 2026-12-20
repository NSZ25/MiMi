# 피피가 만들어 준 질감 사진 4장을 게임용으로 다듬음
# - 이음새 없이 이어 붙게, 다다미는 한 장(0.9 x 1.8m) 모양과 테두리 방향에 맞게, 마루는 판 한 장만, 창호지는 종이 부분만
# - 평균 밝기를 원래 코드 질감과 같게 맞춰서, 피피가 좋아한 명암이 밝아지거나 바래지 않게 함
# 실행: python photos.py <tex 폴더>
import sys, os
import numpy as np
from PIL import Image
T = sys.argv[1]; S = os.path.join(T, 'photo', 'src'); O = os.path.join(T, 'photo')
def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
def load(p): return lin(np.asarray(Image.open(p).convert('RGB')).astype(np.float64) / 255)
def lum(a): return float((a @ np.array([0.2126, 0.7152, 0.0722])).mean())
def match(a, ref_name, mask=None):
    ref = load(os.path.join(T, ref_name)); k = lum(ref) / max(1e-6, (lum(a) if mask is None else float((a[mask] @ np.array([0.2126, 0.7152, 0.0722])).mean())))
    print('  밝기 맞춤', ref_name, 'x', round(k, 3)); return a * k
def save(name, a, size, q=84):
    im = Image.fromarray((srgb(a) * 255 + 0.5).astype(np.uint8)).resize(size, Image.LANCZOS)
    im.save(os.path.join(O, name), quality=q, subsampling=0); print(name, size, os.path.getsize(os.path.join(O, name)) // 1024, 'KB')
def xfade_v(a, n):   # 위아래가 이어지게 끝을 섞음
    a = a.copy(); w = np.linspace(0, 1, n)[:, None, None]
    top = a[:n].copy(); a[:n] = top * w + a[-n:] * (1 - w); return a[:-n]

# 다다미: 테두리(헤리)가 위아래 → 돌려서 좌우로, 길이 방향으로 두 번 이어 붙여 1:2
t = load(os.path.join(S, 'tatami.png')); t = np.transpose(t, (1, 0, 2))
t2 = np.concatenate([t, t], 0)
t2 = match(t2, 'tatami.jpg')
save('tatami.jpg', t2, (1024, 2048))
# 회벽: 거의 이어져 있음
p = load(os.path.join(S, 'plaster.png')); p = match(p, 'plaster.jpg'); save('plaster.jpg', p, (1024, 1024))
# 나무 마루: 판 한 장(가운데 줄)만 잘라 세로로 길게, 끝을 섞어 이음
f = load(os.path.join(S, 'floor.png'))
board = f[312:464]                         # 판 사이 틈(어두운 줄) 안쪽
board = np.transpose(board, (1, 0, 2))     # 길이 방향을 세로로
board = xfade_v(board, 90)
board = match(board, 'wood_floor.jpg'); save('floor.jpg', board, (256, 1024))
# 창호지: 격자 칸 안의 종이만 4칸 모아 2x2 로 붙이고, 이음새는 칸마다 거울처럼 뒤집어 맞춤
s = load(os.path.join(S, 'shoji.png'))
cells = []
for cy in (1, 2):
    for cx in (1, 2):
        x0 = 266 + (cx - 1) * 248; y0 = 268 + (cy - 1) * 248
        cells.append(s[y0 + 8:y0 + 222, x0 + 8:x0 + 222])
c = cells[0]; tile = np.concatenate([np.concatenate([c, c[:, ::-1]], 1), np.concatenate([c[::-1], c[::-1, ::-1]], 1)], 0)
tile = match(tile, 'paper.jpg'); save('washi.jpg', tile, (512, 512))

# 사진에서 울퉁불퉁함·반들거림 지도도 뽑음 (detail.py 와 같은 방법)
import importlib.util
spec = importlib.util.spec_from_file_location('detail', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'detail.py'))
D = importlib.util.module_from_spec(spec); spec.loader.exec_module(D); D.T = T
h = D.normal('photo/tatami_n.jpg', 'photo/tatami.jpg', 0.9, hp=6, smooth=0.5, k=2); D.rough('photo/tatami_r.jpg', h, 0.6, 0.22, k=2)
h = D.normal('photo/plaster_n.jpg', 'photo/plaster.jpg', 0.8, hp=5, smooth=0.6, k=2)
h = D.normal('photo/floor_n.jpg', 'photo/floor.jpg', 0.6, hp=10); D.rough('photo/floor_r.jpg', h, 0.28, 0.14)
