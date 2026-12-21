# 6판 빛 그림 저장: 밝기를 로그(2^lo ~ 2^hi)로 바꾼 뒤 12비트로 → 8비트 무손실 WebP 두 장 (굵은 값 a, 잔값 b)
# 페이지는 (a + b/255) 로 되돌림. 두 장 모두 그냥 섞어(필터) 읽어도 값이 정확히 이어짐 (더하기라서)
# 실행: python encode6.py <굽기 폴더> <출력 폴더> <그룹:크기:파일이름[:입력이름]> ...
import sys, os, numpy as np, cv2
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
LO, HI = -10.0, 5.0
for spec in sys.argv[3:]:
    g, S, name, *inp = spec.split(':'); S = int(S); f = inp[0] if inp else g + '_dn'
    a = np.fromfile(os.path.join(src, f + '.f32'), np.float32).reshape(S, S, 3)
    v = (np.log2(np.clip(a, 2 ** LO, 2 ** HI)) - LO) / (HI - LO) * 255.0
    c = np.floor(v); fr = np.round((v - c) * 15) * 17          # 잔값은 16단계면 충분 (12비트 ≈ 밝기 0.25% 간격), 파일이 훨씬 작아짐
    c = np.clip(c + (fr > 254.5), 0, 255); fr = np.where(fr > 254.5, 0, fr)
    for suf, img in (('_a', c), ('_b', fr)):
        p = os.path.join(out, name + suf + '.webp')
        cv2.imwrite(p, img.astype(np.uint8)[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 101])
        print(p, os.path.getsize(p) // 1024, 'KB')
print('lo', LO, 'hi', HI)
