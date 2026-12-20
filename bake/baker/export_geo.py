# 블렌더 장면(빛을 구울 때 쓴 그대로)에서 삼각형, 라이트맵 좌표, 재질 평균 색을 꺼내 직접 짠 굽기 프로그램에 넘김
# 실행: python export_geo.py <room_baked.blend> <출력 폴더>
import bpy, bmesh, sys, os, struct, json
import numpy as np
BLEND, OUT = sys.argv[1], sys.argv[2]
bpy.ops.wm.open_mainfile(filepath=BLEND)
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tex')
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'build.py')).read()
i = src.index('MATS = {'); j = src.index('\n}\n', i) + 2
ns = {}; exec(src[i:j], ns); MATS = ns['MATS']
from PIL import Image
def avg_albedo(d):
    if 'tex' in d:
        a = np.asarray(Image.open(os.path.join(TEX, d['tex'])).convert('RGB')).astype(np.float64) / 255
        a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        c = a.reshape(-1, 3).mean(0)
        if 'tint' in d: c = c * np.array(d['tint'])
    else:
        c = np.array(d['color'], dtype=np.float64)
    m = d.get('metal', 0.0)
    return [float(x) for x in np.clip(c * (1 - m) + c * m * 0.5, 0, 1)]
names = list(MATS.keys())
mats = [{'name': n, 'albedo': avg_albedo(MATS[n]), 'paper': bool(MATS[n].get('paper'))} for n in names]
groups = ['Near', 'Paper', 'Far', 'Shell']
tris = []
dg = bpy.context.evaluated_depsgraph_get()
for gi, gname in enumerate(groups):
    ob = bpy.data.objects[gname]
    me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    lm = me.uv_layers.get('lm'); uv0 = me.uv_layers.get('UVMap')
    mw = ob.matrix_world
    for t in me.loop_triangles:
        mname = me.materials[t.material_index].name
        mid = names.index(mname)
        P = []; N = []; L = []; U = []
        for li, vi in zip(t.loops, t.vertices):
            p = mw @ me.vertices[vi].co
            n = (mw.to_3x3() @ me.corner_normals[li].vector).normalized() if hasattr(me, 'corner_normals') else (mw.to_3x3() @ t.normal).normalized()
            P.append((p.x, p.z, -p.y)); N.append((n.x, n.z, -n.y))     # three 좌표 (y 위)
            L.append(tuple(lm.data[li].uv) if lm else (0, 0)); U.append(tuple(uv0.data[li].uv) if uv0 else (0, 0))
        tris.append((gi, mid, P, N, L, U))
    ob.evaluated_get(dg).to_mesh_clear()
with open(os.path.join(OUT, 'geo.bin'), 'wb') as f:
    f.write(struct.pack('<i', len(tris)))
    for gi, mid, P, N, L, U in tris:
        f.write(struct.pack('<ii', gi, mid))
        for k in range(3): f.write(struct.pack('<3f3f2f2f', *P[k], *N[k], *L[k], *U[k]))
json.dump({'groups': groups, 'mats': mats}, open(os.path.join(OUT, 'geo.json'), 'w'), indent=1)
print('tris', len(tris))
