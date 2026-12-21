# 피피가 GPT 로 만들어 준 질감 14장(5판)을 게임용으로 다듬음
# - 이음새: 겹치는 띠에서 두 끝이 가장 비슷한 길을 찾아 잘라 붙임 (결·무늬가 겹쳐 보이지 않게)
# - 큰 얼룩 빛(그림 속 조명) 빼기, 밝기를 실제 재료 밝기로 맞춤
# - 나무 판(천장·툇마루)은 판 한 장만 잘라 씀 (모양이 이미 판으로 나뉘어 있어서)
# - 울퉁불퉁함(노멀맵)·반들거림(거칠기맵)도 뽑음
# 실행: python photos5.py <원본 폴더 01.png..14.png> <출력 폴더>
import sys, os
import numpy as np, cv2
S, O = sys.argv[1], sys.argv[2]; os.makedirs(O, exist_ok=True)
def lin(a): a = a / 255.0; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
def load(i): return lin(cv2.imread(os.path.join(S, '%02d.png' % i))[..., ::-1].astype(np.float64))
L3 = np.array([0.2126, 0.7152, 0.0722])
def lum(a): return a @ L3
def save(name, a, size=None, q=92, data=False):
    img = (np.clip(a, 0, 1) if data else srgb(a)) * 255 + 0.5
    img = img.astype(np.uint8)
    if size: img = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
    if img.ndim == 3: img = img[..., ::-1]
    cv2.imwrite(os.path.join(O, name), img, [cv2.IMWRITE_JPEG_QUALITY, q])
    print('%-16s %s %4d KB' % (name, img.shape[1::-1] if img.ndim == 3 else img.shape[::-1], os.path.getsize(os.path.join(O, name)) // 1024))

def pblur(a, s):   # 이어지는(주기) 흐림
    if s > 40:   # 큰 흐림은 작게 줄여서
        k = s / 20; small = cv2.resize(a, (max(4, int(a.shape[1] / k)), max(4, int(a.shape[0] / k))), interpolation=cv2.INTER_AREA)
        return cv2.resize(pblur(small, 20), (a.shape[1], a.shape[0]), interpolation=cv2.INTER_CUBIC)
    p = int(3 * s) + 1
    if a.ndim == 2: return cv2.GaussianBlur(np.pad(a, p, mode='wrap'), (0, 0), s)[p:-p, p:-p]
    return cv2.GaussianBlur(np.pad(a, ((p, p), (p, p), (0, 0)), mode='wrap'), (0, 0), s)[p:-p, p:-p]

def delight(a, frac=0.3, k=0.8):
    """그림 전체에 걸친 큰 밝기 기울기(GPT 가 넣은 조명)를 k 만큼 평평하게"""
    l = lum(a); s = max(a.shape[:2]) * frac
    big = pblur(l, s); m = l.mean()   # 이어지는 흐림이라 양 끝 밝기가 서로 맞춰짐 (이음새 단차 방지)
    return a * ((m / np.maximum(big, 1e-5)) ** k)[..., None]

def cut_x(a, w):
    """좌우가 이어지게: 오른쪽 끝 띠(R)와 왼쪽 끝 띠(L)를 겹치고, 둘이 가장 비슷한 세로 길로 잘라 붙임 → 폭이 w 줄어듦"""
    H, W = a.shape[:2]
    Lb, Rb = a[:, :w], a[:, W - w:]
    gl = lum(Lb); gr = lum(Rb)
    cost = np.abs(gl - gr) + 0.5 * np.abs(np.gradient(gl, axis=1) - np.gradient(gr, axis=1))
    cost = cv2.GaussianBlur(cost, (0, 0), 1.0)
    # 가장자리 근처는 비싸게 (자른 선이 띠 한가운데쯤으로 가게)
    cost += 0.02 * np.abs(np.linspace(-1, 1, w))[None, :] ** 4 * cost.mean() * 50
    D = cost.copy(); P = np.zeros((H, w), np.int32)
    for y in range(1, H):
        prev = D[y - 1]
        cand = np.stack([np.r_[np.inf, prev[:-1]], prev, np.r_[prev[1:], np.inf]])
        k = cand.argmin(0); P[y] = k - 1; D[y] += cand.min(0)
    path = np.zeros(H, np.int32); path[-1] = int(D[-1].argmin())
    for y in range(H - 1, 0, -1): path[y - 1] = np.clip(path[y] + P[y, path[y]], 0, w - 1)
    xs = np.arange(w)[None, :]
    m = np.clip((xs - path[:, None]) / 3.0 + 0.5, 0, 1)   # 자른 선 왼쪽은 R, 오른쪽은 L (3px 부드럽게)
    if a.ndim == 3: m = m[..., None]
    over = Rb * (1 - m) + Lb * m
    return np.concatenate([over, a[:, w:W - w]], 1)
def cut_y(a, h): return np.swapaxes(cut_x(np.swapaxes(a, 0, 1), h), 0, 1)
def tile(a, fx=0.1, fy=0.1):
    if fx: a = cut_x(a, int(a.shape[1] * fx))
    if fy: a = cut_y(a, int(a.shape[0] * fy))
    return a
def mirror_y(a, h=24):
    """판재용: 길이 방향으로 거울처럼 이어 붙임 (결이 끊기지 않음). 접히는 자리는 살짝 섞어 대칭이 덜 보이게"""
    b = a[::-1]; out = np.concatenate([a, b], 0); return out
def setlum(a, target):
    k = target / lum(a).mean(); print('   밝기 x%.2f' % k); return a * k

def height(a, hp, smooth):
    h = np.log(lum(a) + 0.02)
    h = pblur(h, smooth) - pblur(h, hp)
    return h / (np.percentile(np.abs(h), 98) + 1e-6)
def normal(name, a, strength, hp=8, smooth=0.6, size=None):
    h = height(a, hp, smooth)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-gx, gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(name, n * 0.5 + 0.5, size, q=90, data=True); return h
def rough(name, r, size=None):
    r = np.clip(r, 0.04, 1.0); save(name, np.stack([r, r, r], -1), size, q=88, data=True)

# 1 회벽: 크림빛 흰색 (전보다 하얗게), 큰 얼룩 빼고 이어 붙임
a = load(1); a = delight(a); a = tile(a); a = setlum(a, 0.60); save('plaster.jpg', a)
normal('plaster_n.jpg', a, 0.9, hp=5, smooth=0.6)

# 2 다다미: 골풀이 다다미 폭 방향(가로)으로 가게 돌림. 결 줄(약 58.5px 간격)에 맞춰 잘라 무늬가 어긋나지 않게
a = load(2); a = delight(a, k=0.6)
a = a[:int(round(21 * 58.5)) + 40]                 # 21줄 + 겹칠 띠
a = tile(a, 0.06, 40 / a.shape[0])
a = np.ascontiguousarray(np.transpose(a, (1, 0, 2)))   # 골풀 가로
a = setlum(a, 0.40); save('tatami.jpg', a)
h = normal('tatami_n.jpg', a, 1.0, hp=6, smooth=0.5); rough('tatami_r.jpg', 0.62 - 0.2 * np.clip(h, -1, 1))

# 3 다다미 테두리: 무늬 간격(가로 64, 세로 112)의 배수로 잘라서 그대로 이어지게
a = load(3); a = a[:112 * 11, :64 * 19]; a = tile(a, 0.02, 0.02); save('heri.jpg', a)
h = normal('heri_n.jpg', a, 0.8, hp=4, smooth=0.5); rough('heri_r.jpg', 0.78 - 0.1 * np.clip(h, -1, 1))

# 4 히노키(창살·밝은 나무): 작은 옹이는 지움
a8 = cv2.imread(os.path.join(S, '04.png')); mk = np.zeros(a8.shape[:2], np.uint8); cv2.circle(mk, (1075, 503), 22, 255, -1)
a8 = cv2.inpaint(a8, mk, 9, cv2.INPAINT_TELEA); a = lin(a8[..., ::-1].astype(np.float64))
a = delight(a, k=0.6); a = tile(a); a = setlum(a, 0.42); save('hinoki.jpg', a)
h = normal('hinoki_n.jpg', a, 0.45, hp=10); rough('hinoki_r.jpg', 0.5 - 0.08 * np.clip(h, -1, 1))

# 5 어두운 나무(기둥·들보·문틀): 큰 옹이가 30cm 마다 되풀이되지 않게 옹이 없는 왼쪽만 씀
a = load(5)[:, :860]; a = delight(a, 0.2, 0.8); a = tile(a, 0.1, 0.2); a = setlum(a, 0.05); save('darkwood.jpg', a)
h = normal('darkwood_n.jpg', a, 0.7, hp=10); rough('darkwood_r.jpg', 0.5 - 0.12 * np.clip(h, -1, 1))

# 6·7 판 한 장 잘라내기: 판 사이 어두운 틈을 찾아 그 안쪽만
def board(i, pick, pad=10):
    a = load(i); col = lum(a).mean(0)
    sm = cv2.GaussianBlur(col.reshape(1, -1), (0, 0), 2).ravel()
    # 틈 = 주변보다 확 어두운 세로줄
    base = cv2.GaussianBlur(col.reshape(1, -1), (0, 0), 30).ravel()
    dip = sm / base; gaps = [x for x in range(5, len(dip) - 5) if dip[x] == dip[x - 5:x + 6].min() and dip[x] < 0.8]
    gaps = [0] + gaps + [len(dip) - 1]; print('   틈', gaps)
    x0, x1 = gaps[pick] + pad, gaps[pick + 1] - pad
    b = a[:, x0:x1]; b = delight(b, 0.5, 0.5); return b
a = board(6, 1); a = delight(a, 0.15, 0.7); a = mirror_y(a); a = setlum(a, 0.11); save('ceil.jpg', a)
h = normal('ceil_n.jpg', a, 0.5, hp=10); rough('ceil_r.jpg', 0.58 - 0.1 * np.clip(h, -1, 1))
a = board(7, 2); a = delight(a, 0.15, 0.7); a = mirror_y(a); a = setlum(a, 0.10); save('engawa.jpg', a)
h = normal('engawa_n.jpg', a, 0.6, hp=10); rough('engawa_r.jpg', 0.26 - 0.12 * np.clip(h, -1, 1))

# 8 창호지: 굽기 때 쓴 종이 평균색(paper.jpg)과 똑같이 맞춤 (빛 그림이 '빛 / 종이색' 이라서)
a = load(8); a = delight(a); a = tile(a)
ref = lin(cv2.imread(os.path.join(O, '..', 'paper.jpg'))[..., ::-1].astype(np.float64)).reshape(-1, 3).mean(0)
a = a * (ref / a.reshape(-1, 3).mean(0)); print('   종이색 맞춤', ref.round(3)); save('washi.jpg', a)

# 9 맹장지(구름 무늬 가라카미): 가로는 무늬가 209px 마다 되풀이 → 6번 = 딱 1254px 이라 그대로 이어짐. 세로만 이어 붙임
a = load(9); a = delight(a, 0.2, 0.9); a = tile(a, 0.04, 0.1); a = setlum(a, 0.52); save('fusuma.jpg', a)
h = normal('fusuma_n.jpg', a, 0.35, hp=6, smooth=0.6)
lo = pblur(lum(a), 4); hi = (lo - lo.mean()) / (lo.std() + 1e-6)
rough('fusuma_r.jpg', 0.78 - 0.22 * np.clip(hi, 0, 2) / 2)    # 밝은 구름 = 운모 가루라 살짝 반짝

# 10·11 방석 천
a = load(10); a = delight(a, 0.2, 0.9); a = tile(a); save('cloth_red.jpg', a)
normal('cloth_red_n.jpg', a, 0.6, hp=4, smooth=0.5)
a = load(11); a = delight(a, 0.15, 0.7); a = tile(a); save('cloth_indigo.jpg', a)
normal('cloth_indigo_n.jpg', a, 0.6, hp=4, smooth=0.5)

# 12 옻칠: 그림 속 반사광·가장자리를 피해 가운데만, 긁힌 자국은 거칠게
a = load(12)[320:980, 330:980]; a = delight(a, 0.25, 1.0); a = tile(a, 0.12, 0.12); save('lacq.jpg', a)
l = lum(a); sc = np.clip((pblur(l, 0.7) - pblur(l, 6)) / (l.mean() + 1e-4), 0, 3) / 3
rough('lacq_r.jpg', 0.16 + 0.5 * sc)
normal('lacq_n.jpg', a, 0.15, hp=4, smooth=0.6)

# 13 도자기: 타일 가장자리 빼고 가운데만, 둘레를 따라 이어지게. 초록 유약은 반들, 맨 흙은 거칠게
a = load(13)[80:1174, 80:1174]; a = tile(a, 0.1, 0.1); save('glaze.jpg', a)
g = a[..., 1] / (a.sum(-1) / 3 + 1e-4); gz = np.clip((pblur(g, 3) - 1.0) * 6, 0, 1)
rough('glaze_r.jpg', 0.55 - 0.42 * gz)
normal('glaze_n.jpg', a, 0.5, hp=5, smooth=0.6)

# 14 족자: 걸린 자리 비율(0.4 x 1.0m)에 맞게 위아래 조금 잘라냄
a = load(14)[110:2172 - 110]; save('scroll.jpg', a, (768, 1920))
