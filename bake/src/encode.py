# 구운 라이트맵(EXR, 밝기 범위가 넓음)을 폰이 읽기 좋은 8비트 그림으로 바꿈
# 밝기를 로그(2의 거듭제곱 단계)로 담아서 어두운 구석도 계단 없이 표현
# 실행: python encode.py <작업 폴더> <출력 폴더>
import sys, os, json
import numpy as np, bpy
from PIL import Image
WORK, OUT = sys.argv[1], sys.argv[2]
LO, HI = -9.0, 5.0          # 2^-9 .. 2^5 범위 (14단계)
meta = {'lo': LO, 'hi': HI, 'maps': {}}
for name, dith in [('Near', 0.0), ('Paper', 1.0), ('Far', 1.0)]:   # 4판: 손실 압축은 네모 블록(최대 30% 밝기 오차)을 만들어서 무손실로 바꿈
    img = bpy.data.images.load(os.path.join(WORK, f'lm_{name}.exr'))
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]
    a = np.nan_to_num(a, nan=0.0, posinf=32.0)
    den = os.path.join(WORK, f'lm_{name}_dn.npy')
    if os.path.exists(den): a = np.load(den)
    print(name, w, 'min', a.min(), 'p50', np.percentile(a, 50), 'p99', np.percentile(a, 99), 'max', a.max())
    e = (np.log2(np.maximum(a, 2 ** LO)) - LO) / (HI - LO)
    e = np.clip(e, 0, 1)
    rng = np.random.default_rng(1)
    e8 = np.clip(e * 255 + (rng.random(e.shape) - 0.5) * dith + 0.5, 0, 255).astype(np.uint8)   # 아주 약한 디더링
    fn = f'lm_{name.lower()}.webp'
    Image.fromarray(e8).save(os.path.join(OUT, fn), lossless=True, quality=100, method=6)
    meta['maps'][name] = fn
    print(fn, os.path.getsize(os.path.join(OUT, fn)) // 1024, 'KB')
    # 사람이 볼 미리보기
    v = a / (1 + a); Image.fromarray((np.clip(v, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(os.path.join(WORK, f'view_{name}.png'))
json.dump(meta, open(os.path.join(WORK, 'lm_meta.json'), 'w'))
