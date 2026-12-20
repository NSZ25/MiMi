# 굽기 프로그램 결과(.f32)를 블렌더 EXR 로 바꿈 (노이즈 제거·인코딩은 블렌더 판과 같은 도구 사용)
# 실행: python to_exr.py <f32 폴더> <출력 폴더> 그룹:크기[:배율] ...
import bpy, sys, os
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
for spec in sys.argv[3:]:
    parts = spec.split(':'); g, S = parts[0], int(parts[1]); k = float(parts[2]) if len(parts) > 2 else 1.0
    a = np.fromfile(os.path.join(SRC, f'{g}.f32'), np.float32).reshape(S, S, 3) * k
    rgba = np.concatenate([a, np.ones((S, S, 1), np.float32)], -1)[::-1]   # 블렌더 그림은 아래 줄부터
    img = bpy.data.images.new('lm_' + g, S, S, float_buffer=True, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = os.path.join(OUT, f'lm_{g}.exr'); img.file_format = 'OPEN_EXR'; img.save()
    print('exr', g, S, 'x', k, float(a.mean()))
