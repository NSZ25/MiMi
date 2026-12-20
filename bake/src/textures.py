# 실사풍 질감을 코드로 만드는 스크립트 (사진 자료를 받을 수 없어 직접 그림)
# 실행: python textures.py <출력 폴더>
import sys, os
import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else '../tex'
os.makedirs(OUT, exist_ok=True)
R = np.random.default_rng(7)

def fnoise(h, w, beta=2.0, lo=0.0, sx=1.0, sy=1.0, seed=None):
    """주기적(이어 붙여도 이음새 없는) 1/f 노이즈. sx, sy 로 방향별 늘이기."""
    rng = np.random.default_rng(seed) if seed is not None else R
    wn = rng.standard_normal((h, w))
    F = np.fft.rfft2(wn)
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.rfftfreq(w)[None, :] * w
    f = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2)
    f[0, 0] = 1
    amp = 1.0 / np.power(f, beta / 2.0)
    if lo > 0: amp *= (f >= lo)
    amp[0, 0] = 0
    n = np.fft.irfft2(F * amp, s=(h, w))
    n -= n.mean(); n /= (n.std() + 1e-9)
    return n

def band(h, w, f0, f1, sx=1.0, sy=1.0, seed=None):
    """특정 크기대만 남긴 주기 노이즈"""
    rng = np.random.default_rng(seed) if seed is not None else R
    F = np.fft.rfft2(rng.standard_normal((h, w)))
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.rfftfreq(w)[None, :] * w
    f = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2)
    m = np.exp(-((np.log(f + 1e-6) - np.log((f0 * f1) ** 0.5)) / (0.5 * np.log(f1 / f0) + 1e-6)) ** 2)
    m[0, 0] = 0
    n = np.fft.irfft2(F * m, s=(h, w)); n -= n.mean(); n /= (n.std() + 1e-9)
    return n

def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(c, 1 / 2.4) - 0.055)
def lin(hexs): v = int(hexs.lstrip('#'), 16); c = np.array([(v >> 16) & 255, (v >> 8) & 255, v & 255]) / 255.0; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def mix(a, b, t): t = np.clip(t, 0, 1)[..., None]; return a * (1 - t) + b * t
def save(name, lin_rgb, q=88):
    img = (srgb(lin_rgb) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(img).save(os.path.join(OUT, name), quality=q, subsampling=0)
    print(name, img.shape, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')
def save_gray(name, g, q=90):
    img = (np.clip(g, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(img).save(os.path.join(OUT, name), quality=q)
def smooth(x, lo, hi): t = np.clip((x - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)

# ---------------------------------------------------------------
# 다다미 (한 장 = 0.9 x 1.8 m, 긴 쪽 가장자리에 헤리 천 띠)
# ---------------------------------------------------------------
def tatami():
    H, W = 2048, 1024        # v: 길이 1.8m, u: 폭 0.9m
    y = np.arange(H)[:, None].repeat(W, 1); x = np.arange(W)[None, :].repeat(H, 0)
    stalk_px = 2.9            # 골풀 한 줄 폭 (가로로 누움)
    sid = np.floor(y / stalk_px + 0.6 * band(H, W, 2, 6, sx=0.2, sy=1, seed=1) * 0.3).astype(int)
    rs = np.random.default_rng(3).random(H)
    per = rs[np.clip(sid, 0, H - 1)]
    phase = (y / stalk_px) % 1.0
    ridge = np.sin(np.pi * phase) ** 0.6          # 줄기 하나가 둥글게 솟음
    warp_px = 1024 / 0.9 * 0.0145                  # 날실 간격 약 1.45cm
    wx = (x / warp_px) % 1.0
    warp = np.exp(-((wx - 0.5) / 0.07) ** 2)       # 삼실이 지나는 자리
    # 날실 사이마다 줄기가 살짝 꺾여 보이게
    kink = np.sin(2 * np.pi * (x / warp_px)) * 0.5 + 0.5
    along = band(H, W, 30, 200, sx=0.15, sy=3, seed=4)       # 줄기 따라 색 변화
    big = fnoise(H, W, 3.0, seed=5)
    straw = lin('#c9a85c'); green = lin('#a9a25a'); pale = lin('#dcc283'); dark = lin('#8a6e33')
    c = mix(straw, green, 0.35 + 0.25 * big)
    c = mix(c, pale, 0.25 + 0.35 * (per - 0.5) + 0.12 * along)
    shade = 0.62 + 0.38 * ridge * (0.85 + 0.15 * kink)
    c = c * shade[..., None]
    c = mix(c, dark, warp * 0.3)
    # 헤리 (테두리 천) 3.2cm
    hw = int(1024 / 0.9 * 0.032)
    edge = (x < hw) | (x >= W - hw)
    cloth = lin('#1c1511') * (0.85 + 0.15 * np.sin(np.pi * ((y / 2.2) % 1))[..., None] * np.sin(np.pi * ((x / 2.2) % 1))[..., None])
    stripe = ((x == hw - 3) | (x == hw - 4) | (x == W - hw + 2) | (x == W - hw + 3))
    cloth = np.where(stripe[..., None], lin('#4a3a22'), cloth)
    c = np.where(edge[..., None], cloth, c)
    # 헤리 바로 안쪽의 꿰맨 자국 그늘
    inner = np.exp(-((np.minimum(x - hw, W - hw - x)) / 6.0) ** 2) * (~edge)
    c *= (1 - 0.35 * inner)[..., None]
    save('tatami.jpg', c, 86)
    # 거칠기: 줄기 솟은 곳이 더 반질반질
    save_gray('tatami_rough.jpg', np.where(edge, 0.85, 0.62 - 0.18 * ridge + 0.1 * warp))

# ---------------------------------------------------------------
# 나무 (곧은결 기둥, 무늬결 천장 판, 툇마루 판)
# ---------------------------------------------------------------
def straight_wood(name, H, W, base, late, light, rings=34, warp_amp=1.6, seed=10, q=88):
    """곧은결: 결이 v(길이) 방향으로 나란히. u 는 주기적."""
    x = np.arange(W)[None, :] / W; y = np.arange(H)[:, None] / H
    wn = fnoise(H, W, 3.5, sx=6, sy=0.25, seed=seed)         # 길이 방향으로 길게 늘어진 휨
    ph = rings * x + warp_amp * 0.08 * wn
    t = (ph % 1.0)
    lw = smooth(t, 0.66, 0.76) * (1 - smooth(t, 0.82, 0.93))  # 늦재 (진한 띠)
    pores = band(H, W, 80, 400, sx=1, sy=0.08, seed=seed + 2)
    streak = band(H, W, 4, 30, sx=1, sy=0.05, seed=seed + 3)
    tone = fnoise(H, W, 3.2, seed=seed + 4)
    c = mix(base, light, 0.35 + 0.2 * tone + 0.15 * streak)
    c = mix(c, late, lw * (0.75 + 0.2 * streak))
    c *= (0.93 + 0.07 * pores)[..., None]
    save(name, c, q)
    return lw

def flat_board(name, H, W, base, late, light, rings=9, seed=20, q=86, knots=1):
    """무늬결 판 한 장: u 0..1 이 판 폭, v 는 주기적. 산 모양(캐서드럴) 결."""
    x = np.arange(W)[None, :] / W - 0.5; y = np.arange(H)[:, None] / H
    wv = fnoise(H, W, 3.6, sx=4, sy=0.3, seed=seed)
    # 산 모양 결: 꼭대기가 판 길이 방향으로 천천히 오르내림 (주기 1)
    yw = 0.6 * np.abs(np.sin(np.pi * y + 0.4)) + 0.15 * fnoise(H, 1, 3.2, seed=seed + 1)
    xs = x + 0.02 * wv
    ph = rings * (1.6 * np.abs(xs) ** 1.35 + 0.22 * yw) + 0.04 * wv
    t = ph % 1.0
    lw = smooth(t, 0.7, 0.8) * (1 - smooth(t, 0.84, 0.95))
    fine = 0.5 + 0.5 * np.cos(2 * np.pi * ph * 3)
    pores = band(H, W, 60, 300, sx=1, sy=0.08, seed=seed + 2)
    tone = fnoise(H, W, 3.0, seed=seed + 3)
    c = mix(base, light, 0.35 + 0.22 * tone)
    c = mix(c, late, lw * 0.8)
    c *= (0.94 + 0.04 * fine + 0.06 * pores)[..., None]
    # 판 가장자리 살짝 진하게 (이음매)
    e = np.exp(-((0.5 - np.abs(x)) / 0.012) ** 2)
    c *= (1 - 0.45 * e)[..., None]
    save(name, c, q)

# ---------------------------------------------------------------
# 회반죽(쥬라쿠) 벽, 창호지, 금박
# ---------------------------------------------------------------
def plaster():
    N = 1024
    n1 = fnoise(N, N, 2.6, seed=30); n2 = band(N, N, 60, 300, seed=31)
    c = mix(lin('#c9ad85'), lin('#ddc6a2'), 0.5 + 0.18 * n1 + 0.1 * n2)
    rng = np.random.default_rng(32)
    sand = rng.random((N, N))
    c = np.where((sand > 0.992)[..., None], c * 0.72, c)
    c = np.where((sand < 0.006)[..., None], np.minimum(c * 1.18, 1), c)
    # 짚 섬유
    img = np.ones((N, N))
    for _ in range(900):
        x0, y0 = rng.random(2) * N; a = rng.random() * np.pi; L = 6 + rng.random() * 18
        for k in np.linspace(0, 1, int(L * 1.5)):
            xi = int(x0 + np.cos(a) * L * k) % N; yi = int(y0 + np.sin(a) * L * k) % N
            img[yi, xi] = 0.8
    c *= img[..., None] ** 0.9
    c = np.where((img < 0.9)[..., None], mix(c, lin('#b48a4e'), 0.5), c)
    save('plaster.jpg', c, 86)

def paper():
    N = 512
    c = mix(lin('#f3ead8'), lin('#fffaf0'), 0.5 + 0.2 * fnoise(N, N, 2.2, seed=40))
    rng = np.random.default_rng(41)
    img = np.zeros((N, N))
    for _ in range(500):
        x0, y0 = rng.random(2) * N; a = rng.random() * np.pi * 2; L = 15 + rng.random() * 60
        for k in np.linspace(0, 1, int(L * 1.3)):
            a2 = a + 0.6 * np.sin(k * 5 + x0)
            xi = int(x0 + np.cos(a2) * L * k) % N; yi = int(y0 + np.sin(a2) * L * k) % N
            img[yi, xi] += 1
    c *= (1 - 0.06 * np.clip(img, 0, 1))[..., None]
    save('paper.jpg', c, 85)
    # 빛이 비칠 때 보이는 두께 차이 (투과 무늬)
    save_gray('paper_thick.jpg', 0.5 + 0.12 * fnoise(N, N, 2.0, seed=42) + 0.25 * np.clip(img, 0, 1))

def gold():
    N = 1024           # 1.09m 를 가로세로 10칸 (한 장 약 10.9cm)
    y = np.arange(N)[:, None].repeat(N, 1); x = np.arange(N)[None, :].repeat(N, 0)
    cell = N / 10
    ix = (x // cell).astype(int); iy = (y // cell).astype(int)
    # 줄마다 반 칸씩 엇갈리지는 않음 (금박은 격자로 붙임). 장마다 톤 다르게
    rng = np.random.default_rng(50); tone = rng.random((10, 10))
    t = tone[iy % 10, ix % 10]
    c = mix(lin('#c99a3e'), lin('#e2bd62'), 0.5 + 0.1 * t + 0.06 * fnoise(N, N, 2.4, seed=51))   # 장마다 톤 차이는 아주 살짝만 (진하면 타일처럼 보임)
    fx = (x % cell) / cell; fy = (y % cell) / cell
    seam = np.exp(-(np.minimum(fx, 1 - fx) / 0.012) ** 2) + np.exp(-(np.minimum(fy, 1 - fy) / 0.012) ** 2)
    c = mix(c, lin('#a77a2a'), np.clip(seam, 0, 1) * 0.18)   # 이음 선도 아주 옅게
    wr = band(N, N, 20, 120, seed=52)
    c *= (0.95 + 0.05 * wr)[..., None]
    age = smooth(fnoise(N, N, 3.0, seed=53), 0.8, 2.2)
    c = mix(c, lin('#7a5a2a'), age * 0.35)
    save('gold.jpg', c, 86)
    save_gray('gold_rough.jpg', 0.28 + 0.12 * np.clip(seam, 0, 1) + 0.1 * age + 0.05 * wr)

def cloth(name, col, col2, N=512, seed=60):
    y = np.arange(N)[:, None].repeat(N, 1); x = np.arange(N)[None, :].repeat(N, 0)
    tw = 0.5 + 0.5 * np.sin(2 * np.pi * x / 3.0) * np.sin(2 * np.pi * y / 3.0)
    c = mix(lin(col), lin(col2), 0.4 + 0.15 * fnoise(N, N, 2.4, seed=seed) + 0.2 * tw)
    save(name, c, 86)

def ink_scroll():
    # 수묵 산수: 먼 산 세 겹 + 안개
    H, W = 1024, 512
    y = np.arange(H)[:, None] / H; x = np.arange(W)[None, :] / W
    c = np.ones((H, W, 3)) * lin('#e9dcc0')
    c *= (0.94 + 0.06 * fnoise(H, W, 2.5, seed=70))[..., None]
    for k, (base, amp, dark) in enumerate([(0.42, 0.12, 0.35), (0.55, 0.1, 0.55), (0.7, 0.08, 0.8)]):
        ridge = base + amp * fnoise(1, W, 3.2, seed=71 + k)[0] * 0.5 - 0.15 * np.exp(-((x[0] - 0.3 - 0.2 * k) / 0.15) ** 2)
        m = (y > ridge[None, :]).astype(float)
        fade = np.exp(-(y - ridge[None, :]) * (6 + 3 * k))
        ink = m * (0.25 + 0.75 * fade) * dark
        ink *= (0.8 + 0.2 * band(H, W, 30, 200, seed=74 + k))
        c = mix(c, lin('#2a2622'), ink * 0.8)
    # 낙관
    c[880:910, 400:430] = lin('#9a2a1e')
    save('scroll.jpg', c, 86)

def gravel():
    N = 1024
    y = np.arange(N)[:, None].repeat(N, 1)
    rake = 0.5 + 0.5 * np.sin(2 * np.pi * y / (N / 24))
    pebble = band(N, N, 150, 500, seed=80)
    c = mix(lin('#b7b0a2'), lin('#ded8cb'), 0.5 + 0.25 * pebble + 0.2 * rake + 0.1 * fnoise(N, N, 2.5, seed=81))
    save('gravel.jpg', c, 84)

def moss():
    N = 512
    c = mix(lin('#3f5a22'), lin('#7a8a38'), 0.5 + 0.25 * fnoise(N, N, 1.8, seed=90) + 0.2 * band(N, N, 60, 250, seed=91))
    save('moss.jpg', c, 84)

def stone():
    N = 512
    n = fnoise(N, N, 2.2, seed=100); f = band(N, N, 80, 250, seed=101)
    c = mix(lin('#6b6760'), lin('#a8a296'), 0.5 + 0.25 * n + 0.15 * f)
    lich = smooth(fnoise(N, N, 2.8, seed=102), 0.9, 1.6)
    c = mix(c, lin('#8a8a5a'), lich * 0.4)
    save('stone.jpg', c, 84)

def leaves():
    N = 512
    rng = np.random.default_rng(110)
    c = np.ones((N, N, 3)) * lin('#2d4a1c')
    for _ in range(2600):
        cx, cy = rng.random(2) * N; r = 4 + rng.random() * 7; col = mix(lin('#2f5320'), lin('#7f9a3a'), np.array(rng.random()))
        x0, x1, y0, y1 = int(cx - r), int(cx + r) + 1, int(cy - r), int(cy + r) + 1
        yy, xx = np.mgrid[y0:y1, x0:x1]
        m = ((xx - cx) ** 2 / (r * r) + (yy - cy) ** 2 / (r * r * 0.35)) < 1
        c[yy[m] % N, xx[m] % N] = col
    c *= (0.8 + 0.2 * fnoise(N, N, 2.0, seed=111))[..., None]
    save('leaves.jpg', c, 84)

def tile_roof():
    H, W = 512, 512
    y = np.arange(H)[:, None].repeat(W, 1) / H; x = np.arange(W)[None, :].repeat(H, 0) / W
    ridge = np.abs(np.sin(np.pi * x * 4)) ** 0.5
    row = (y * 6) % 1
    c = lin('#4a4d52') * (0.55 + 0.45 * ridge)[..., None] * (0.75 + 0.25 * row)[..., None]
    c *= (0.9 + 0.1 * fnoise(H, W, 2.4, seed=120))[..., None]
    save('roof.jpg', c, 84)

tatami()
straight_wood('wood_post.jpg', 2048, 256, lin('#4a2d1a'), lin('#24140b'), lin('#6b4329'), rings=11, seed=10)
flat_board('wood_ceil.jpg', 1024, 256, lin('#5a3a22'), lin('#2e1b0f'), lin('#7a5233'), rings=16, seed=20)
flat_board('wood_floor.jpg', 1024, 256, lin('#6a4126'), lin('#3a2112'), lin('#8a5a34'), rings=15, seed=25)
straight_wood('wood_light.jpg', 1024, 256, lin('#b48a5c'), lin('#8a6038'), lin('#d0a878'), rings=6, seed=15)   # 창살 (밝은 히노키)
plaster(); paper(); gold()
cloth('cloth_red.jpg', '#5a1810', '#7a2418', seed=60)
cloth('cloth_indigo.jpg', '#141c33', '#24305a', seed=61)
ink_scroll(); gravel(); moss(); stone(); leaves(); tile_roof()
