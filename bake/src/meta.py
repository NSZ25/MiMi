# 페이지가 읽을 room.json (재질 표, 충돌 상자, 해 방향, 빛 기둥 자리) 만들기
import json, math, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
WORK, OUT = sys.argv[1], sys.argv[2]
src = open(os.path.join(HERE, 'build.py')).read()
i = src.index('MATS = {'); j = src.index('\n}\n', i) + 2
ns = {}; exec(src[i:j], ns)
mats = {}
for k, d in ns['MATS'].items():
    e = {'rough': d.get('rough', 0.6)}
    for key in ('tex', 'color', 'tint', 'metal'):
        if key in d: e[key] = d[key]
    if d.get('paper'): e['paper'] = 1
    mats[k] = e
FL, KM = 0.45, 2.25
el = 0.36; az = (-0.48, 0.88); n = math.hypot(*az); az = (az[0] / n, az[1] / n)
sun = [az[0] * math.cos(el), math.sin(el), az[1] * math.cos(el)]
EAVE_Z, EAVE_Y = 4.75, 2.78
def eave_cut(z): return EAVE_Y - 0.02 - sun[1] * ((EAVE_Z - z) / sun[2])
top = min(KM - 0.02, eave_cut(2.25))
WS = FL + 0.72
shafts = [
    [[-1.27, FL + 0.02, 2.25], [1.27, FL + 0.02, 2.25], [1.27, top, 2.25], [-1.27, top, 2.25]],
    [[-2.7, WS + 0.02, 2.12], [-2.7, WS + 0.02, 1.19], [-2.7, KM - 0.04, 1.19], [-2.7, KM - 0.04, 2.12]],
]
lm = json.load(open(os.path.join(WORK, 'lm_meta.json')))
solids = json.load(open(os.path.join(WORK, 'solids.json')))['solids']
meta = {'lo': lm['lo'], 'hi': lm['hi'], 'sun': [round(v, 5) for v in sun], 'shafts': shafts,
        'bound': [-2.55, -2.1, 2.55, 3.3], 'solids': solids, 'mats': mats, 'photo': {'tatami': 'tatami.jpg', 'plaster': 'plaster.jpg', 'plasterOut': 'plaster.jpg', 'floor': 'floor.jpg'}, 'paperTex': 'paper.jpg'}   # 피피 창호지 사진(photo/washi.jpg)은 4판에서 뺌
json.dump(meta, open(os.path.join(OUT, 'room.json'), 'w'), separators=(',', ':'))
print('top of sun at opening', round(top, 3), 'size', os.path.getsize(os.path.join(OUT, 'room.json')))
