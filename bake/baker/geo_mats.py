# geo.json 만들기: glb_geo.mjs 가 쓴 재질 이름 순서대로 평균 색(albedo)과 창호지 여부
# 5판 질감(room.json 의 tex5)이 있는 재질은 그 질감의 평균 색, 없으면 build.py 의 색/질감
# 실행: python baker/geo_mats.py <geo 폴더>
import sys, os, json
import numpy as np, cv2
G = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); BK = os.path.join(HERE, '..'); TEX = os.path.join(BK, 'tex')
src = open(os.path.join(BK, 'src', 'build.py')).read(); i = src.index('MATS = {'); j = src.index('\n}\n', i) + 2
ns = {}; exec(src[i:j], ns); MATS = ns['MATS']
META = json.load(open(os.path.join(BK, 'room.json'))); T5 = META.get('tex5', {}); MATS = {**MATS, **META.get('mats7', {})}
def avg(f):
    a = cv2.imread(os.path.join(TEX, f))[..., ::-1].astype(np.float64) / 255
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4).reshape(-1, 3).mean(0)
def albedo(n):
    d = MATS.get(n, {'color': (0.5, 0.5, 0.5)})
    if n in T5:
        f = T5[n]; c = avg(f['tex'])
        if 'heri' in f: c = c * (1 - 2 * f['heri']['w'] / f['heri']['mat'][0]) + avg(f['heri']['tex']) * (2 * f['heri']['w'] / f['heri']['mat'][0])
        if 'tint' in f: c = c * np.array(f['tint'])
        m = f.get('metal', d.get('metal', 0)) * (0.7 if 'mr' in f else 1)
    else:
        c = avg(d['tex']) if 'tex' in d else np.array(d['color'], dtype=np.float64)
        if 'tex' in d and 'tint' in d: c = c * np.array(d['tint'])
        m = d.get('metal', 0)
    return [float(x) for x in np.clip(c * (1 - m) + c * m * 0.5, 0, 1)]
names = json.load(open(os.path.join(G, 'names.json')))
mats = [{'name': n, 'albedo': albedo(n), 'paper': bool(MATS.get(n, {}).get('paper'))} for n in names]
json.dump({'groups': ['Near', 'Paper', 'Far', 'Shell', 'M', 'MP', 'X'], 'mats': mats}, open(os.path.join(G, 'geo.json'), 'w'), indent=1)
for m in mats: print('%-11s %s %s' % (m['name'], [round(x, 3) for x in m['albedo']], 'paper' if m['paper'] else ''))
