# 방 하나를 블렌더로 짓고, 빛을 라이트맵에 구워서 three.js 용 파일로 내보내는 스크립트
# 실행: python build.py <단계: build|bake|preview|all> [샘플 수]
# 좌표: three.js 기준 (x 오른쪽, y 위, z 남쪽=앞마당 쪽) 으로 쓰고, 블렌더(z 위)로 바꿔 넣음
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix, noise

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, '..', 'tex')
WORK = os.environ.get('BAKE_WORK', '/home/user/bakework')
os.makedirs(WORK, exist_ok=True)
STAGE = sys.argv[1] if len(sys.argv) > 1 else 'build'
SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 256

FL = 0.45; KM = FL + 1.8; CEIL = FL + 2.6
SUN_EL = 0.36
_az = Vector((-0.48, 0.88)).normalized()
SUN3 = Vector((_az.x * math.cos(SUN_EL), math.sin(SUN_EL), _az.y * math.cos(SUN_EL))).normalized()   # 해 쪽 방향 (three)

def B(x, y, z): return Vector((x, -z, y))
def T(v): return (v.x, v.z, -v.y)          # 블렌더 → three
rnd = random.Random(11)

# ---------------------------------------------------------------
# 재질 목록: 이름 → 질감 파일, 질감 한 장이 덮는 크기(m), 거칠기, 금속성, 결 방향 여부
# ---------------------------------------------------------------
MATS = {
  'tatami':    dict(tex='tatami.jpg', tile=(0.9, 1.8), rough=0.62),
  'heri':      dict(color=(0.012, 0.009, 0.007), rough=0.8),
  'post':      dict(tex='wood_post.jpg', tile=(0.45, 3.6), rough=0.42, grain=True),
  'ceil':      dict(tex='wood_ceil.jpg', tile=(0.4, 1.6), rough=0.6, tint=(0.82, 0.74, 0.7)),
  'chochin':   dict(color=(0.5, 0.06, 0.03), rough=0.8),
  'sao':       dict(tex='wood_post.jpg', tile=(0.3, 2.4), rough=0.5, grain=True, tint=(0.55, 0.5, 0.48)),
  'floor':     dict(tex='wood_floor.jpg', tile=(0.24, 0.96), rough=0.3),
  'kumiko':    dict(tex='wood_light.jpg', tile=(0.2, 0.8), rough=0.55, grain=True),
  'plaster':   dict(tex='plaster.jpg', tile=(1.2, 1.2), rough=0.95),
  'plasterOut':dict(tex='plaster.jpg', tile=(1.6, 1.6), rough=0.95, tint=(1.18, 1.18, 1.12)),
  'gold':      dict(tex='gold.jpg', tile=(1.09, 1.09), rough=0.55, metal=0.4),
  'lacq':      dict(color=(0.018, 0.008, 0.005), rough=0.18),
  'black':     dict(color=(0.006, 0.005, 0.005), rough=0.25),
  'scroll':    dict(tex='scroll.jpg', tile=(0.46, 0.92), rough=0.9),
  'mount':     dict(color=(0.10, 0.075, 0.05), rough=0.8),
  'ceramic':   dict(color=(0.32, 0.36, 0.30), rough=0.2),
  'clay':      dict(color=(0.20, 0.08, 0.04), rough=0.35),
  'iron':      dict(color=(0.03, 0.028, 0.026), rough=0.5, metal=0.6),
  'red':       dict(tex='cloth_red.jpg', tile=(0.5, 0.5), rough=0.85),
  'indigo':    dict(tex='cloth_indigo.jpg', tile=(0.5, 0.5), rough=0.85),
  'paperIn':   dict(tex='paper.jpg', tile=(0.5, 0.5), rough=0.9, paper=True),
  'paperOut':  dict(tex='paper.jpg', tile=(0.5, 0.5), rough=0.9, paper=True),
  'lamp':      dict(tex='paper.jpg', tile=(0.5, 0.5), rough=0.9),
  'bloom':     dict(color=(0.85, 0.6, 0.62), rough=0.7),
  'bark':      dict(color=(0.07, 0.05, 0.035), rough=0.9),
  'gravel':    dict(tex='gravel.jpg', tile=(2.0, 2.0), rough=0.95),
  'moss':      dict(tex='moss.jpg', tile=(1.0, 1.0), rough=0.95),
  'stone':     dict(tex='stone.jpg', tile=(0.8, 0.8), rough=0.85),
  'leaves':    dict(tex='leaves.jpg', tile=(0.9, 0.9), rough=0.8),
  'maple':     dict(tex='leaves.jpg', tile=(0.9, 0.9), rough=0.8, tint=(2.4, 0.9, 0.35)),
  'roof':      dict(tex='roof.jpg', tile=(1.0, 1.0), rough=0.6),
  'eave':      dict(tex='wood_ceil.jpg', tile=(0.4, 1.6), rough=0.7, tint=(0.8, 0.75, 0.7)),
}

def make_materials():
    for name, d in MATS.items():
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree; nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        bsdf.inputs['Roughness'].default_value = d.get('rough', 0.6)
        bsdf.inputs['Metallic'].default_value = d.get('metal', 0.0)
        col = None
        if 'tex' in d:
            img = bpy.data.images.load(os.path.join(TEX, d['tex']), check_existing=True)
            tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img
            uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'
            nt.links.new(uvn.outputs['UV'], tn.inputs['Vector'])
            col = tn.outputs['Color']
            if 'tint' in d:
                mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
                mul.inputs['Factor'].default_value = 1.0
                nt.links.new(col, mul.inputs[6]); mul.inputs[7].default_value = (*d['tint'], 1)
                col = mul.outputs[2]
            nt.links.new(col, bsdf.inputs['Base Color'])
        else:
            bsdf.inputs['Base Color'].default_value = (*d['color'], 1)
        shader = bsdf.outputs['BSDF']
        if d.get('paper'):
            # 창호지: 얇아서 빛이 비쳐 들어오고(투광), 일부는 그대로 통과(살 그림자가 바닥에 생김)
            tl = nt.nodes.new('ShaderNodeBsdfTranslucent'); tl.inputs['Color'].default_value = (1.0, 0.93, 0.82, 1)
            if col is not None: nt.links.new(col, tl.inputs['Color'])
            tr = nt.nodes.new('ShaderNodeBsdfTransparent')
            m1 = nt.nodes.new('ShaderNodeMixShader'); m1.inputs['Fac'].default_value = 0.55
            nt.links.new(shader, m1.inputs[1]); nt.links.new(tl.outputs[0], m1.inputs[2])
            m2 = nt.nodes.new('ShaderNodeMixShader'); m2.inputs['Fac'].default_value = 0.16
            nt.links.new(m1.outputs[0], m2.inputs[1]); nt.links.new(tr.outputs[0], m2.inputs[2])
            shader = m2.outputs[0]
        nt.links.new(shader, out.inputs['Surface'])
        bake = nt.nodes.new('ShaderNodeTexImage'); bake.name = 'BAKE'; bake.label = 'BAKE'
        nt.nodes.active = bake

# ---------------------------------------------------------------
# 형태 묶음 (한 묶음 = 한 라이트맵)
# ---------------------------------------------------------------
class Group:
    def __init__(s, name):
        s.name = name; s.bm = bmesh.new()
        s.uv = s.bm.loops.layers.uv.new('UVMap'); s.mats = []
    def mi(s, m):
        if m not in s.mats: s.mats.append(m)
        return s.mats.index(m)

def uv_for(p, axis, m, dims, off, mode=None, box=None):
    d = MATS[m]; tu, tv = d.get('tile', (1, 1))
    x, y, z = p
    if axis == 0: a, b, da, db = z, y, dims[2], dims[1]
    elif axis == 1: a, b, da, db = x, z, dims[0], dims[2]
    else: a, b, da, db = x, y, dims[0], dims[1]
    if mode and axis == 1:
        x0, x1, z0, z1 = box
        if mode[0] == 'board':          # 판: u = 판 폭 0..1, v = 길이 방향
            if mode[1] == 'x': return ((z - z0) / (z1 - z0), x / tv + off[1])
            return ((x - x0) / (x1 - x0), z / tv + off[1])
        if mode[0] == 'tatami':         # 다다미 한 장 전체
            fl = mode[2]
            if mode[1] == 'x': u, v = (z - z0) / (z1 - z0), (x - x0) / (x1 - x0)
            else: u, v = (x - x0) / (x1 - x0), (z - z0) / (z1 - z0)
            return ((1 - u, 1 - v) if fl else (u, v))
    if d.get('grain') and da > db: a, b = b, a; tu, tv = tv, tu
    return (a / tu + off[0], b / tv + off[1])

def box(g, m, x0, x1, y0, y1, z0, z1, bev=0.0, skip=(), mode=None, mats=None):
    """상자. skip: 빼 버릴 면 ('-y','+x' 등). mats: 면별 재질 덮어쓰기"""
    bm = g.bm
    X, Y, Z = (x0, x1), (y0, y1), (z0, z1)
    V = {}
    for i in range(2):
        for j in range(2):
            for k in range(2): V[(i, j, k)] = bm.verts.new(B(X[i], Y[j], Z[k]))
    dims = (x1 - x0, y1 - y0, z1 - z0)
    off = (rnd.random(), rnd.random())
    faces = []
    spec = [('-x', 0, 0, [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)]), ('+x', 0, 1, [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)]),
            ('-y', 1, 0, [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)]), ('+y', 1, 1, [(0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)]),
            ('-z', 2, 0, [(0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)]), ('+z', 2, 1, [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)])]
    for key, axis, sgn, idx in spec:
        if key in skip: continue
        mm = (mats or {}).get(key, m)
        try: f = bm.faces.new([V[t] for t in idx])
        except ValueError: continue
        f.material_index = g.mi(mm)
        f.normal_update()
        want = [0, 0, 0]; want[axis] = 1 if sgn else -1
        if f.normal.dot(B(*want)) < 0: f.normal_flip()
        for l in f.loops:
            l[g.uv].uv = uv_for(T(l.vert.co), axis, mm, dims, off, mode if key == '+y' else None, (x0, x1, z0, z1))
        faces.append(f)
    if bev > 0 and faces:
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bev, segments=1, affect='EDGES', profile=0.5, clamp_overlap=True)
    return faces

def quad(g, m, pts, uvs=None):
    vs = [g.bm.verts.new(B(*p)) for p in pts]
    f = g.bm.faces.new(vs); f.material_index = g.mi(m)
    uvs = uvs or [(0, 0), (1, 0), (1, 1), (0, 1)]
    for l, uv in zip(f.loops, uvs): l[g.uv].uv = uv
    return f

def lathe(g, m, prof, cx, cy, cz, seg=24, tv=0.3):
    """회전체. prof: [(반지름, 높이)]"""
    bm = g.bm; rings = []
    for r, h in prof:
        ring = []
        for k in range(seg + 1):
            a = 2 * math.pi * k / seg
            ring.append(bm.verts.new(B(cx + r * math.cos(a), cy + h, cz + r * math.sin(a))) if k < seg else None)
        ring[seg] = ring[0]; rings.append(ring)
    mi = g.mi(m)
    for i in range(len(prof) - 1):
        for k in range(seg):
            a, b, c, d = rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]
            if a == b or c == d: continue
            try: f = bm.faces.new([a, d, c, b])
            except ValueError: continue
            f.material_index = mi
            for l, (uu, vv) in zip(f.loops, [(k, i), (k, i + 1), (k + 1, i + 1), (k + 1, i)]):
                l[g.uv].uv = (uu / seg * 2, prof[vv][1] / tv)
    return rings

def lump(g, m, cx, cy, cz, rx, ry, rz, sub=3, amp=0.18, seed=0, flat_bottom=None):
    """울퉁불퉁한 덩어리 (나무 수관, 관목, 바위)"""
    mat = Matrix.Translation(B(cx, cy, cz)) @ Matrix.Diagonal((rx, rz, ry, 1))
    res = bmesh.ops.create_icosphere(g.bm, subdivisions=sub, radius=1.0, matrix=Matrix.Identity(4), calc_uvs=False)
    vs = res['verts']; off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in vs:
        n = v.co.normalized()
        k = 1 + amp * noise.noise(n * 1.8 + off) + amp * 0.4 * noise.noise(n * 5 + off)
        v.co = n * k
        if flat_bottom is not None and v.co.z < flat_bottom: v.co.z = flat_bottom
        v.co = mat @ v.co
    mi = g.mi(m); tu, tv = MATS[m].get('tile', (1, 1))
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = mi
        for l in f.loops:
            p = T(l.vert.co); nn = f.normal
            # 세 방향 투영 중 가장 맞는 면으로
            ax = max(range(3), key=lambda i: abs(nn[i]))
            l[g.uv].uv = ((p[0] if ax != 0 else p[2]) / tu, (p[1] if ax != 1 else p[2]) / tv)

def tube(g, m, pts, r0, r1, seg=10):
    """휘어진 줄기"""
    bm = g.bm; rings = []; n = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p); t = i / (n - 1); r = r0 + (r1 - r0) * t
        d = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        a = d.orthogonal().normalized(); b = d.cross(a)
        rings.append([bm.verts.new(B(*(p + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r))) for k in range(seg)])
    mi = g.mi(m)
    for i in range(n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            f = bm.faces.new([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]]); f.material_index = mi
            for l, uv in zip(f.loops, [(k / seg, i * 0.3), ((k + 1) / seg, i * 0.3), ((k + 1) / seg, (i + 1) * 0.3), (k / seg, (i + 1) * 0.3)]): l[g.uv].uv = uv

# ===============================================================
# 방 짓기
# ===============================================================
NEAR = Group('Near'); PAPER = Group('Paper'); FAR = Group('Far'); SHELL = Group('Shell')   # Shell: 빛만 막고 내보내지 않음
SOLIDS = []      # 걷기 충돌 상자 (x0, z0, x1, z1)
def block(x0, z0, x1, z1): SOLIDS.append([round(x0, 3), round(z0, 3), round(x1, 3), round(z1, 3)])

PW = 0.12
X0, X1, Z0, Z1 = -2.7, 2.7, -2.25, 2.25

def build_room():
    g = NEAR
    # 마루 밑 받침 (빛 새지 않게) + 다다미
    box(SHELL, 'post', X0 - 0.1, X1 + 0.1, FL - 0.3, FL - 0.05, Z0 - 0.85, Z1 + 0.05, skip=('-y',))
    layout = [(0, 0, 'h'), (2, 0, 'h'), (4, 0, 'v'), (5, 0, 'v'), (0, 1, 'h'), (2, 1, 'h'),
              (0, 2, 'v'), (1, 2, 'v'), (2, 2, 'h'), (2, 3, 'h'), (4, 2, 'h'), (4, 3, 'h'),
              (0, 4, 'h'), (2, 4, 'h'), (4, 4, 'h')]
    for c, r, o in layout:
        x0 = X0 + c * 0.9; z0 = Z0 + r * 0.9
        x1 = x0 + (1.8 if o == 'h' else 0.9); z1 = z0 + (0.9 if o == 'h' else 1.8)
        e = 0.002
        box(g, 'tatami', x0 + e, x1 - e, FL - 0.05, FL, z0 + e, z1 - e, bev=0.004, skip=('-y',),
            mode=('tatami', 'x' if o == 'h' else 'z', rnd.random() < 0.5))
    # 천장: 판(남북으로 길게) + 사오(동서 방향 가는 막대) + 둘레 몰딩
    x = X0
    while x < X1 - 1e-3:
        w = min(X1 - x, rnd.choice([0.36, 0.42, 0.45]))
        box(g, 'ceil', x, x + w, CEIL, CEIL + 0.015, Z0, Z1, skip=('+y',), mode=('board', 'z'))
        x += w
    for k in range(1, 10):
        z = Z0 + k * 0.45
        box(g, 'sao', X0, X1, CEIL - 0.035, CEIL, z - 0.017, z + 0.017, bev=0.003, skip=('+y',))
    for (a, b, c, d) in [(X0, X1, Z0, Z0 + 0.07), (X0, X1, Z1 - 0.07, Z1), (X0, X0 + 0.07, Z0, Z1), (X1 - 0.07, X1, Z0, Z1)]:
        box(g, 'post', a, b, CEIL - 0.07, CEIL, c, d, bev=0.004, skip=('+y',))
    # 다락 (위를 막아 하늘빛이 새지 않게)
    box(SHELL, 'post', X0 - 0.2, X1 + 0.2, CEIL + 0.015, CEIL + 0.06, Z0 - 0.9, Z1 + 0.1)
    # 기둥
    for (px, pz) in [(X0, Z0), (X1, Z0), (X0, Z1), (X1, Z1), (X0, 0.0), (X1, 0.0), (-0.9, Z0), (0.9, Z0)]:
        box(g, 'post', px - PW / 2, px + PW / 2, FL, CEIL, pz - PW / 2, pz + PW / 2, bev=0.008, skip=('-y', '+y'))
        block(px - 0.08, pz - 0.08, px + 0.08, pz + 0.08)
    # 나게시 (가모이 위 띠) 네 면
    for (a, b, c, d) in [(X0, X1, Z1 - 0.04, Z1 + 0.02), (X0, X1, Z0 - 0.02, Z0 + 0.04)]:
        box(g, 'post', a, b, KM + 0.22, KM + 0.34, c, d, bev=0.005)
    for (a, b, c, d) in [(X0 - 0.02, X0 + 0.04, Z0, Z1), (X1 - 0.04, X1 + 0.02, Z0, Z1)]:
        box(g, 'post', a, b, KM + 0.22, KM + 0.34, c, d, bev=0.005)

    # ---- 남쪽: 쇼지 네 짝 (가운데 활짝 열림) + 오사 란마 ----
    box(g, 'post', X0, X1, FL - 0.02, FL + 0.005, Z1 - 0.06, Z1 + 0.1, bev=0.003)             # 문지방
    box(g, 'post', X0, X1, KM, KM + 0.08, Z1 - 0.06, Z1 + 0.1, bev=0.004)                      # 가모이
    # 란마: 가는 세로 살 (해 질 녘 하늘빛이 줄무늬로)
    box(g, 'post', X0, X1, KM + 0.5, KM + 0.56, Z1 - 0.04, Z1 + 0.04, bev=0.003)
    xx = X0 + 0.08
    while xx < X1 - 0.05:
        box(g, 'kumiko', xx - 0.006, xx + 0.006, KM + 0.08, KM + 0.5, Z1 - 0.012, Z1 + 0.012, skip=('-y', '+y'))
        xx += 0.045
    box(g, 'plaster', X0, X1, KM + 0.56, CEIL, Z1 - 0.04, Z1 + 0.04, skip=('-y', '+y'), mats={'+z': 'plasterOut'})
    SW, SH = 1.35, KM - FL - 0.005
    for cx, cz in [(X0 + SW / 2, Z1 - 0.03), (X0 + SW / 2 + 0.06, Z1 + 0.05), (X1 - SW / 2 - 0.06, Z1 + 0.05), (X1 - SW / 2, Z1 - 0.03)]:
        shoji(cx, cz, SW, SH, 'z', rows=7, cols=4, low=0.24)
    block(X0 - 0.05, Z1 - 0.08, -1.25, Z1 + 0.12); block(1.25, Z1 - 0.08, X1 + 0.05, Z1 + 0.12)

    # ---- 서쪽: 북쪽 반은 금박 맹장지 두 짝, 남쪽 반은 창 (아래 벽 + 쇼지 창 한 짝 열림) ----
    box(g, 'post', X0 - 0.06, X0 + 0.04, KM, KM + 0.08, Z0, Z1, bev=0.004)
    box(g, 'plaster', X0 - 0.04, X0 + 0.04, KM + 0.08, KM + 0.22, Z0, Z1, mats={'-x': 'plasterOut'})
    box(g, 'plaster', X0 - 0.04, X0 + 0.04, KM + 0.34, CEIL, Z0, Z1, mats={'-x': 'plasterOut'})
    FW = 1.125
    fusuma(X0 + 0.015, Z0 + FW / 2, FW, KM - FL, 'x')
    fusuma(X0 - 0.025, Z0 + FW * 1.5, FW, KM - FL, 'x')
    box(g, 'post', X0 - 0.06, X0 + 0.04, FL - 0.02, FL + 0.005, Z0, 0.0)
    # 창: z 0.06..2.19, 창턱 높이 FL+0.72
    WS = FL + 0.72
    box(g, 'plaster', X0 - 0.04, X0 + 0.04, FL, WS - 0.05, 0.06, Z1 - 0.06, mats={'-x': 'plasterOut'})
    box(g, 'post', X0 - 0.08, X0 + 0.1, WS - 0.05, WS, 0.06, Z1 - 0.06, bev=0.004)                # 창턱
    box(g, 'post', X0 - 0.06, X0 + 0.04, FL - 0.3, FL, -0.06, Z1 + 0.06, skip=('+y',), mats={'-x': 'post'})
    for pz in [0.06 + 0.03, Z1 - 0.09]:
        box(g, 'post', X0 - 0.05, X0 + 0.05, WS, KM, pz - 0.03, pz + 0.03, bev=0.004)
    # 바깥 격자 (고시): 세로 살
    zz = 0.2
    while zz < Z1 - 0.12:
        box(g, 'kumiko', X0 - 0.075, X0 - 0.05, WS, KM, zz - 0.012, zz + 0.012, bev=0.002, skip=('-y', '+y'))
        zz += 0.11
    WW = (Z1 - 0.12 - 0.12) / 2
    shoji(X0 + 0.02, 0.12 + WW / 2, WW, KM - WS, 'x', rows=4, cols=3, low=0, y0=WS)
    shoji(X0 - 0.02, 0.12 + WW / 2 + 0.05, WW, KM - WS, 'x', rows=4, cols=3, low=0, y0=WS)   # 열어 둔 짝 (겹침)
    block(X0 - 0.2, Z0, X0 + 0.08, Z1)

    # ---- 동쪽: 둥근 창 (마루마도) 벽 ----
    round_window_wall()
    box(g, 'post', X1 - 0.04, X1 + 0.06, KM, KM + 0.08, Z0, Z1, bev=0.004)
    box(g, 'plaster', X1, X1 + 0.08, KM + 0.08, CEIL, Z0, Z1, skip=('-y', '+y'), mats={'+x': 'plasterOut'})
    block(X1 - 0.08, Z0, X1 + 0.2, Z1)

    # ---- 북쪽: 도코노마 · 선반 · 벽 + 반닫이장 ----
    D = -3.0
    box(g, 'plaster', X0, -0.9, FL, CEIL, D - 0.08, D, skip=('-y', '+y', '-z'))                               # 도코노마 뒷벽
    box(g, 'plaster', X0 - 0.08, X0, FL, CEIL, D, Z0, skip=('-y', '+y', '-x'))                                 # 옆벽
    box(g, 'lacq', X0, -0.9, FL, FL + 0.12, D, Z0 - 0.03, bev=0.004)                  # 도코이타 (검은 칠)
    box(g, 'post', X0, -0.9, FL + 0.115, FL + 0.125, D, Z0 - 0.035)                   # 위 나무판
    box(g, 'post', X0, -0.9, FL + 1.95, FL + 2.03, Z0 - 0.04, Z0 + 0.04, bev=0.004)   # 오토시가케
    box(g, 'plaster', X0, -0.9, FL + 2.03, CEIL, Z0 - 0.03, Z0 + 0.03)
    box(g, 'ceil', X0, -0.9, CEIL - 0.25, CEIL - 0.24, D, Z0 - 0.03, mode=('board', 'z'))   # 도코노마 천장
    # 족자
    box(g, 'mount', -2.1, -1.5, FL + 0.5, FL + 1.88, D + 0.002, D + 0.01)
    box(g, 'scroll', -2.0, -1.6, FL + 0.66, FL + 1.66, D + 0.008, D + 0.014, mode=None)
    quad(g, 'scroll', [(-2.0, FL + 0.66, D + 0.0145), (-1.6, FL + 0.66, D + 0.0145), (-1.6, FL + 1.66, D + 0.0145), (-2.0, FL + 1.66, D + 0.0145)])
    lathe(g, 'black', [(0.014, -0.33), (0.014, 0.33)], -1.8, FL + 0.5, D + 0.03, seg=8)   # (아래 축)
    # 꽃병 + 가지
    vase = [(0.0, 0), (0.06, 0), (0.08, 0.06), (0.085, 0.12), (0.06, 0.22), (0.028, 0.28), (0.034, 0.32), (0.03, 0.33), (0.0, 0.33)]
    lathe(g, 'ceramic', vase, -1.25, FL + 0.125, -2.62, seg=28)
    tube(g, 'bark', [(-1.25, FL + 0.42, -2.62), (-1.3, FL + 0.62, -2.64), (-1.42, FL + 0.8, -2.68), (-1.5, FL + 0.9, -2.66)], 0.008, 0.003, seg=6)
    tube(g, 'bark', [(-1.25, FL + 0.42, -2.62), (-1.15, FL + 0.58, -2.6), (-1.05, FL + 0.66, -2.62)], 0.006, 0.003, seg=6)
    for (bx_, by_, bz_) in [(-1.5, FL + 0.9, -2.66), (-1.42, FL + 0.8, -2.68), (-1.05, FL + 0.66, -2.62), (-1.33, FL + 0.66, -2.64)]:
        lump(g, 'bloom', bx_, by_, bz_, 0.028, 0.022, 0.028, sub=1, amp=0.25, seed=int(bx_ * 100))
    block(X0 - 0.1, D - 0.1, -0.85, Z0 + 0.05)
    box(g, 'plaster', -0.95, -0.9, FL, CEIL, D, Z0 - 0.06, skip=('-y', '+y'))   # 도코노마와 선반 사이 칸막이
    box(SHELL, 'post', X0 - 0.1, 1.0, CEIL + 0.01, CEIL + 0.04, D - 0.1, Z0)
    # 선반 (x -0.9..0.9, 깊이 -2.85)
    E = -2.85
    box(g, 'plaster', -0.9, 0.9, FL, CEIL, E - 0.08, E, skip=('-y', '+y', '-z'))
    box(g, 'plaster', 0.9, 0.98, FL, CEIL, E, Z0, skip=('-y', '+y', '+x'))
    box(g, 'post', -0.9, 0.9, FL, FL + 0.07, E, Z0 - 0.03, bev=0.003)
    box(g, 'lacq', -0.9, 0.9, FL + 0.07, FL + 0.45, E, -2.42, bev=0.004)      # 아래 찬장
    box(g, 'gold', -0.88, 0.0, FL + 0.1, FL + 0.42, -2.42, -2.415)
    box(g, 'gold', 0.0, 0.88, FL + 0.1, FL + 0.42, -2.415, -2.41)
    box(g, 'lacq', -0.9, 0.12, FL + 1.05, FL + 1.08, E, -2.44, bev=0.003)     # 엇갈린 선반
    box(g, 'lacq', -0.1, 0.9, FL + 1.27, FL + 1.3, E, -2.44, bev=0.003)
    box(g, 'post', -0.02, 0.02, FL + 1.08, FL + 1.27, -2.62, -2.58)
    box(g, 'lacq', -0.9, 0.9, FL + 1.95, KM, E, -2.42, bev=0.004)            # 위 찬장
    box(g, 'gold', -0.88, 0.0, FL + 1.97, KM - 0.02, -2.42, -2.415)
    box(g, 'gold', 0.0, 0.88, FL + 1.97, KM - 0.02, -2.415, -2.41)
    lathe(g, 'clay', [(0, 0), (0.05, 0), (0.07, 0.03), (0.075, 0.08), (0.05, 0.13), (0.03, 0.15), (0, 0.15)], -0.5, FL + 1.08, -2.65, seg=24)
    lathe(g, 'ceramic', [(0, 0), (0.09, 0), (0.1, 0.015), (0.065, 0.05), (0, 0.05)], 0.45, FL + 1.3, -2.65, seg=24)
    block(-0.9, E - 0.1, 0.9, Z0 + 0.05)
    box(g, 'ceil', -0.9, 0.9, CEIL - 0.005, CEIL + 0.01, E, Z0, skip=('+y',), mode=('board', 'z'))   # 선반 위 천장
    # 붉은 종이 초롱 (천장에 매달림)
    lathe(g, 'chochin', [(0.0, 0.0), (0.07, 0.0), (0.13, 0.05), (0.15, 0.14), (0.15, 0.24), (0.13, 0.33), (0.07, 0.38), (0.0, 0.38)], -1.75, KM - 0.05, 1.15, seg=28, tv=0.38)
    lathe(g, 'black', [(0.0, -0.02), (0.075, -0.02), (0.075, 0.01), (0.0, 0.01)], -1.75, KM - 0.05, 1.15, seg=16)
    lathe(g, 'black', [(0.0, 0.37), (0.075, 0.37), (0.075, 0.4), (0.0, 0.4)], -1.75, KM - 0.05, 1.15, seg=16)
    lathe(g, 'black', [(0.004, 0.4), (0.004, CEIL - KM + 0.05)], -1.75, KM - 0.05, 1.15, seg=5)
    # 동쪽 벽 (x 0.9..2.7) + 반닫이장
    box(g, 'plaster', 0.9, X1, FL, KM, Z0 - 0.08, Z0, skip=('-y', '+y', '-z'))
    box(g, 'post', 0.9, X1, KM, KM + 0.08, Z0 - 0.04, Z0 + 0.04, bev=0.004)
    box(g, 'plaster', 0.9, X1, KM + 0.08, KM + 0.22, Z0 - 0.08, Z0, skip=('-z',))
    box(g, 'plaster', 0.9, X1, KM + 0.34, CEIL, Z0 - 0.08, Z0, skip=('+y', '-z'))
    tansu(1.75, Z0 + 0.25)
    # 동쪽 벽에 세로 서예 족자 대신 고요하게 비움 (빛을 보려고)

    # ---- 방 안 물건: 낮은 탁자, 방석, 안돈 ----
    table(0.15, 0.25)
    cushion(0.15, -0.45, 'indigo'); cushion(0.15, 0.98, 'red'); cushion(-0.8, 0.25, 'indigo', ry=True)
    andon(2.25, 1.75)
    # 다기
    lathe(g, 'iron', [(0, 0), (0.055, 0), (0.07, 0.04), (0.065, 0.09), (0.03, 0.11), (0.02, 0.13), (0, 0.13)], 0.32, FL + 0.36, 0.18, seg=20)
    for (cx, cz) in [(0.0, 0.38), (-0.12, 0.38)]:
        lathe(g, 'ceramic', [(0, 0), (0.025, 0), (0.035, 0.05), (0.036, 0.06), (0.0, 0.06)], cx, FL + 0.36, cz, seg=16)

def shoji(cx, cz, w, h, axis, rows=7, cols=4, low=0.22, y0=FL):
    """쇼지 한 짝. axis 'z': 남북 벽(면이 z를 봄), 'x': 동서 벽. 종이는 바깥쪽."""
    g = NEAR; fw, ft = 0.03, 0.03; kw, kt = 0.009, 0.016
    def bxw(a0, a1, b0, b1, d0, d1, m='kumiko', bev=0.0, skip=()):
        if axis == 'z': box(g, m, cx + a0, cx + a1, y0 + b0, y0 + b1, cz + d0, cz + d1, bev=bev, skip=skip)
        else: box(g, m, cx + d0, cx + d1, y0 + b0, y0 + b1, cz + a0, cz + a1, bev=bev, skip=skip)
    hw = w / 2
    bxw(-hw, -hw + fw, 0, h, -ft / 2, ft / 2, bev=0.003); bxw(hw - fw, hw, 0, h, -ft / 2, ft / 2, bev=0.003)
    bxw(-hw + fw, hw - fw, h - fw, h, -ft / 2, ft / 2); bxw(-hw + fw, hw - fw, 0, 0.05 if low == 0 else low, -ft / 2, ft / 2)
    top, bot = h - fw, (0.05 if low == 0 else low)
    for i in range(1, cols):
        a = -hw + fw + (w - 2 * fw) * i / cols
        bxw(a - kw / 2, a + kw / 2, bot, top, -kt / 2, kt / 2, skip=('-y', '+y'))
    for j in range(1, rows):
        b = bot + (top - bot) * j / rows
        bxw(-hw + fw, hw - fw, b - kw / 2, b + kw / 2, -kt / 2, kt / 2)
    # 종이 (안/밖 두 면을 따로: 각자 라이트맵에 '보이는 빛'을 구움)
    eps = 0.0008; po = ft / 2 - 0.002
    a0, a1 = -hw + fw, hw - fw
    if axis == 'z':
        P = [(cx + a0, y0 + bot, cz + po), (cx + a1, y0 + bot, cz + po), (cx + a1, y0 + top, cz + po), (cx + a0, y0 + top, cz + po)]
        quad(PAPER, 'paperOut', [(p[0], p[1], p[2] + eps) for p in P], [(p[0] / 0.5, p[1] / 0.5) for p in P])
        quad(PAPER, 'paperIn', [(p[0], p[1], p[2] - eps) for p in reversed(P)], [(p[0] / 0.5, p[1] / 0.5) for p in reversed(P)])
    else:   # 서쪽 벽: 바깥은 -x
        P = [(cx - po, y0 + bot, cz + a0), (cx - po, y0 + bot, cz + a1), (cx - po, y0 + top, cz + a1), (cx - po, y0 + top, cz + a0)]
        quad(PAPER, 'paperIn', [(p[0] + eps, p[1], p[2]) for p in P], [(p[2] / 0.5, p[1] / 0.5) for p in P])
        quad(PAPER, 'paperOut', [(p[0] - eps, p[1], p[2]) for p in reversed(P)], [(p[2] / 0.5, p[1] / 0.5) for p in reversed(P)])

def fusuma(cx, cz, w, h, axis):
    g = NEAR; t = 0.02; fw = 0.025
    if axis == 'x':
        box(g, 'gold', cx - t / 2 + 0.002, cx + t / 2 - 0.002, FL + fw, FL + h - fw, cz - w / 2 + fw, cz + w / 2 - fw, mats={'-x': 'plasterOut'})
        for (a0, a1, b0, b1) in [(-w / 2, -w / 2 + fw, 0, h), (w / 2 - fw, w / 2, 0, h), (-w / 2, w / 2, 0, fw), (-w / 2, w / 2, h - fw, h)]:
            box(g, 'lacq', cx - t / 2, cx + t / 2, FL + b0, FL + b1, cz + a0, cz + a1, bev=0.002)
        lathe(g, 'iron', [(0.0, 0), (0.028, 0), (0.028, 0.004), (0.0, 0.004)], cx, FL + 0.85, cz + (w / 2 - 0.12 if cz < 0 else -w / 2 + 0.12), seg=16)  # 손잡이 (회전 방향 단순화)

def round_window_wall():
    """동쪽 벽 (x=2.7): 둥근 구멍. 불리언으로 뚫음."""
    g = NEAR; cy, r = FL + 1.15, 0.52
    tmp = Group('tmp')
    box(tmp, 'plaster', X1, X1 + 0.1, FL, KM, Z0, Z1, mats={'+x': 'plasterOut'})
    me = bpy.data.meshes.new('wall'); tmp.bm.to_mesh(me)
    for m in tmp.mats: me.materials.append(bpy.data.materials[m])
    wall = bpy.data.objects.new('wall', me); bpy.context.scene.collection.objects.link(wall)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=0.6, location=B(X1 + 0.05, cy, 0), rotation=(0, math.pi / 2, 0))
    cut = bpy.context.active_object
    cut.data.uv_layers[0].name = 'UVMap'
    mod = wall.modifiers.new('cut', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.object = cut; mod.solver = 'EXACT'
    mod.material_mode = 'INDEX'
    bpy.context.view_layer.objects.active = wall; wall.select_set(True)
    bpy.ops.object.modifier_apply(modifier='cut')
    bpy.data.objects.remove(cut)
    # 재질 번호를 Near 묶음 번호로 맞춰 옮겨 담기
    remap = {i: g.mi(m.name if m else 'plaster') for i, m in enumerate(wall.data.materials)}
    bm2 = bmesh.new(); bm2.from_mesh(wall.data)
    uv2 = bm2.loops.layers.uv['UVMap']
    for f in bm2.faces:
        vs = [g.bm.verts.new(v.co) for v in f.verts]
        nf = g.bm.faces.new(vs); nf.material_index = remap.get(f.material_index, g.mi('plaster'))
        for l, ol in zip(nf.loops, f.loops):
            p = T(ol.vert.co); l[g.uv].uv = (p[2] / 1.2, p[1] / 1.2)
    bm2.free(); bpy.data.objects.remove(wall)
    # 둥근 창틀, 창호지, 살
    ring = []
    for k in range(48):
        a = 2 * math.pi * k / 48
        ring.append((math.cos(a), math.sin(a)))
    for k in range(48):
        (c0, s0), (c1, s1) = ring[k], ring[(k + 1) % 48]
        ro, ri = r + 0.04, r - 0.005
        quad(g, 'post', [(X1 - 0.004, cy + s0 * ri, c0 * ri), (X1 - 0.004, cy + s1 * ri, c1 * ri), (X1 - 0.004, cy + s1 * ro, c1 * ro), (X1 - 0.004, cy + s0 * ro, c0 * ro)],
             [(k / 12, 0), ((k + 1) / 12, 0), ((k + 1) / 12, 0.2), (k / 12, 0.2)])
    po = X1 + 0.05
    pin = [(po - 0.0008, cy + s * r, c * r) for (c, s) in ring]
    pout = [(po + 0.0008, cy + s * r, c * r) for (c, s) in reversed(ring)]
    for pts, m in [(pin, 'paperIn'), (pout, 'paperOut')]:
        vs = [PAPER.bm.verts.new(B(*p)) for p in pts]
        f = PAPER.bm.faces.new(vs); f.material_index = PAPER.mi(m)
        f.normal_update()
        want = B(-1, 0, 0) if m == 'paperIn' else B(1, 0, 0)
        if f.normal.dot(want) < 0: f.normal_flip()
        for l in f.loops: p = T(l.vert.co); l[PAPER.uv].uv = (p[2] / 0.5, p[1] / 0.5)
    for d in [-0.3, -0.15, 0, 0.15, 0.3]:
        L = 2 * math.sqrt(r * r - d * d)
        box(g, 'kumiko', po - 0.022, po - 0.004, cy - L / 2, cy + L / 2, d - 0.006, d + 0.006, skip=('-y', '+y'))
        box(g, 'kumiko', po - 0.022, po - 0.004, cy + d - 0.006, cy + d + 0.006, -L / 2, L / 2)

def tansu(cx, cz):
    g = NEAR; w, d, h = 1.0, 0.45, 0.95
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2
    box(g, 'post', x0, x1, FL, FL + h, z0, z1, bev=0.006, skip=('-y',))
    for (y0, y1) in [(0.08, 0.36), (0.4, 0.64), (0.68, 0.9)]:
        box(g, 'post', x0 + 0.04, x1 - 0.04, FL + y0, FL + y1, z1, z1 + 0.012, bev=0.003)
        for hx in [cx - 0.25, cx + 0.25]:
            box(g, 'iron', hx - 0.07, hx + 0.07, FL + (y0 + y1) / 2 - 0.035, FL + (y0 + y1) / 2 + 0.035, z1 + 0.012, z1 + 0.016)
            lathe(g, 'iron', [(0.006, 0), (0.006, 0.09)], hx - 0.045, FL + (y0 + y1) / 2 - 0.0, z1 + 0.03, seg=6)
    for (ex, ez) in [(x0, z1), (x1, z1)]:
        box(g, 'iron', ex - 0.02, ex + 0.02, FL + h - 0.06, FL + h + 0.002, ez - 0.04, ez + 0.004)
    lathe(g, 'clay', [(0, 0), (0.07, 0), (0.1, 0.06), (0.09, 0.16), (0.05, 0.22), (0.035, 0.25), (0, 0.25)], cx + 0.25, FL + h, cz, seg=24)
    block(x0 - 0.02, z0 - 0.05, x1 + 0.02, z1 + 0.05)

def table(cx, cz):
    g = NEAR; w, d, h = 1.1, 0.7, 0.33
    box(g, 'lacq', cx - w / 2, cx + w / 2, FL + h - 0.03, FL + h, cz - d / 2, cz + d / 2, bev=0.006)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(g, 'lacq', cx + sx * (w / 2 - 0.09) - 0.025, cx + sx * (w / 2 - 0.09) + 0.025, FL, FL + h - 0.03, cz + sz * (d / 2 - 0.08) - 0.025, cz + sz * (d / 2 - 0.08) + 0.025, bev=0.004, skip=('-y',))
    box(g, 'lacq', cx - w / 2 + 0.06, cx + w / 2 - 0.06, FL + h - 0.08, FL + h - 0.03, cz - d / 2 + 0.06, cz - d / 2 + 0.08)
    box(g, 'lacq', cx - w / 2 + 0.06, cx + w / 2 - 0.06, FL + h - 0.08, FL + h - 0.03, cz + d / 2 - 0.08, cz + d / 2 - 0.06)
    block(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2)

def cushion(cx, cz, m, ry=False):
    """방석: 둥글게 부푼 네모"""
    g = NEAR; s = 0.28
    box(g, m, cx - s, cx + s, FL, FL + 0.07, cz - s, cz + s, bev=0.03, skip=('-y',))
    lathe(g, 'black', [(0.0, 0.0), (0.018, 0.0), (0.018, 0.006), (0.0, 0.006)], cx, FL + 0.07, cz, seg=8)

def andon(cx, cz):
    g = NEAR; w = 0.3; h = 0.72
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(g, 'lacq', cx + sx * w / 2 - 0.012, cx + sx * w / 2 + 0.012, FL, FL + h, cz + sz * w / 2 - 0.012, cz + sz * w / 2 + 0.012, bev=0.002, skip=('-y',))
    for y in [0.06, 0.32, h - 0.02]:
        for (a, b, c, d) in [(-w / 2, w / 2, -w / 2 - 0.01, -w / 2 + 0.01), (-w / 2, w / 2, w / 2 - 0.01, w / 2 + 0.01), (-w / 2 - 0.01, -w / 2 + 0.01, -w / 2, w / 2), (w / 2 - 0.01, w / 2 + 0.01, -w / 2, w / 2)]:
            box(g, 'lacq', cx + a, cx + b, FL + y, FL + y + 0.02, cz + c, cz + d)
    box(g, 'lamp', cx - w / 2 + 0.005, cx + w / 2 - 0.005, FL + 0.33, FL + h - 0.02, cz - w / 2 + 0.005, cz + w / 2 - 0.005, skip=('-y',))
    box(g, 'lacq', cx - w / 2, cx + w / 2, FL + 0.06, FL + 0.08, cz - w / 2, cz + w / 2)
    block(cx - 0.2, cz - 0.2, cx + 0.2, cz + 0.2)

# ===============================================================
# 툇마루 · 처마 · 바깥
# ===============================================================
EZ0, EZ1 = Z1 + 0.1, Z1 + 1.35          # 툇마루
EAVE_Z, EAVE_Y = Z1 + 2.5, 2.78

def build_engawa():
    g = NEAR
    z = EZ0
    while z < EZ1 - 1e-3:
        w = min(EZ1 - z, 0.15)
        box(g, 'floor', X0 - 0.5, X1 + 0.5, FL - 0.03, FL - 0.005, z + 0.001, z + w - 0.001, bev=0.002, skip=('-y',), mode=('board', 'x'))
        z += w
    box(g, 'post', X0 - 0.5, X1 + 0.5, FL - 0.12, FL - 0.03, EZ1 - 0.08, EZ1, bev=0.004)
    box(FAR, 'post', X0 - 0.5, X1 + 0.5, 0.05, FL - 0.03, EZ0, EZ1 - 0.1, skip=('+y', '-y'))      # 아래 막기
    for px in [X0 - 0.45, 0.0, X1 + 0.45]:
        box(g, 'stone', px - 0.15, px + 0.15, -0.05, 0.1, EZ1 - 0.2, EZ1 + 0.1, bev=0.02)
        box(g, 'post', px - 0.06, px + 0.06, 0.1, EAVE_Y - 0.2, EZ1 - 0.11, EZ1 + 0.01, bev=0.006)
        block(px - 0.08, EZ1 - 0.14, px + 0.08, EZ1 + 0.04)
    box(g, 'post', X0 - 0.6, X1 + 0.6, EAVE_Y - 0.36, EAVE_Y - 0.2, EZ1 - 0.12, EZ1 + 0.02, bev=0.006)   # 도리
    # 처마 밑: 서까래 + 판 (경사)
    y_wall = CEIL + 0.25
    def slope_y(z): return y_wall + (EAVE_Y - y_wall) * (z - Z1) / (EAVE_Z - Z1)
    xx = X0 - 0.6
    while xx < X1 + 0.6:
        n = 14
        for i in range(n):
            za, zb = Z1 + (EAVE_Z - Z1) * i / n, Z1 + (EAVE_Z - Z1) * (i + 1) / n
            pass
        # 서까래 하나: 기울어진 상자 (사각 단면 6x8cm)
        verts = []
        for (zz, yy) in [(Z1, slope_y(Z1)), (EAVE_Z, slope_y(EAVE_Z))]:
            for (dx, dy) in [(-0.03, -0.08), (0.03, -0.08), (0.03, 0), (-0.03, 0)]:
                verts.append((xx + dx, yy + dy, zz))
        bm = g.bm; V = [bm.verts.new(B(*v)) for v in verts]; mi = g.mi('post')
        for (a, b, c, d) in [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]:
            f = bm.faces.new([V[a], V[b], V[c], V[d]]); f.material_index = mi; f.normal_update()
            for l in f.loops: p = T(l.vert.co); l[g.uv].uv = (p[0] / 0.45 + 0.3 * xx, p[2] / 3.6)
        xx += 0.45
    # 처마 밑판 (넓은 판) + 지붕 덩어리 + 기와
    for (zz0, zz1) in [(Z1, EAVE_Z)]:
        P = [(X0 - 0.7, slope_y(zz0), zz0), (X0 - 0.7, slope_y(zz1), zz1), (X1 + 0.7, slope_y(zz1), zz1), (X1 + 0.7, slope_y(zz0), zz0)]
        quad(g, 'eave', P, [(p[0] / 1.6, p[2] / 0.4) for p in P])
        Q = [(p[0], p[1] + 0.25, p[2]) for p in reversed(P)]
        quad(SHELL, 'roof', [(X0 - 0.7, slope_y(zz0) + 0.25, zz0), (X1 + 0.7, slope_y(zz0) + 0.25, zz0), (X1 + 0.7, slope_y(zz1) + 0.25, zz1), (X0 - 0.7, slope_y(zz1) + 0.25, zz1)],
             [(0, 0), (6.8, 0), (6.8, 2.5), (0, 2.5)])
        box(g, 'black', X0 - 0.7, X1 + 0.7, slope_y(zz1), slope_y(zz1) + 0.25, zz1 - 0.04, zz1, skip=())
    # 방 위 지붕 (뒤쪽으로)
    box(SHELL, 'roof', X0 - 0.7, X1 + 0.7, CEIL + 0.06, CEIL + 1.2, Z0 - 1.0, Z1 + 0.05, skip=('-y',))
    box(SHELL, 'post', X0 - 0.7, X0 - 0.25, FL - 0.3, CEIL + 0.3, Z0 - 1.0, Z0 - 0.3)    # 북서쪽 덩어리 (빛 막음)
    box(FAR, 'plasterOut', X0 - 0.12, X0 - 0.04, FL - 0.3, KM + 0.34, Z0 - 0.9, 0.0, skip=('-y', '+x'))  # 서벽 바깥 북쪽 반
    box(FAR, 'plasterOut', X1 + 0.1, X1 + 0.18, FL - 0.3, CEIL, Z0 - 0.9, Z1, skip=('-y', '-x'))          # 동벽 바깥
    block(X0 - 0.7, EZ1 + 0.02, X1 + 0.7, EZ1 + 0.3)        # 툇마루 끝 (마당으로는 못 내려감)
    block(X0 - 0.75, EZ0 - 0.2, X0 - 0.45, EZ1 + 0.3); block(X1 + 0.45, EZ0 - 0.2, X1 + 0.75, EZ1 + 0.3)

def build_garden():
    g = FAR
    # 땅: 자갈 + 이끼
    box(g, 'gravel', -14, 14, -0.1, 0.0, Z1 + 1.35, 13, skip=('-y',))
    box(g, 'moss', -14, X0 - 0.2, -0.1, 0.0, -9, Z1 + 1.35, skip=('-y',))
    box(g, 'moss', X1 + 0.2, 14, -0.1, 0.0, -9, Z1 + 1.35, skip=('-y',))
    # 디딤돌 (툇마루 앞)
    box(FAR, 'stone', -0.45, 0.45, 0.0, 0.28, EZ1 + 0.05, EZ1 + 0.6, bev=0.04)
    for i, (sx, sz) in enumerate([(0.3, 4.6), (-0.2, 5.3), (0.4, 6.0), (-0.1, 6.8)]):
        lump(g, 'stone', sx, 0.0, sz, 0.32, 0.08, 0.26, sub=2, amp=0.15, seed=i + 5, flat_bottom=-0.2)
    # 이끼 언덕, 바위
    for i, (mx, mz, rx, rz) in enumerate([(-3.4, 5.4, 1.8, 1.2), (3.2, 6.4, 2.0, 1.4), (-1.6, 8.0, 2.4, 0.9), (2.0, 4.6, 0.9, 0.7)]):
        lump(g, 'moss', mx, -0.05, mz, rx, 0.35, rz, sub=3, amp=0.12, seed=i + 20, flat_bottom=0.0)
    for i, (rx_, rz_, s) in enumerate([(-2.6, 5.2, 0.55), (-2.0, 5.6, 0.32), (2.9, 6.0, 0.6), (1.2, 7.9, 0.4)]):
        lump(g, 'stone', rx_, 0.1, rz_, s, s * 0.75, s * 0.8, sub=2, amp=0.25, seed=i + 40, flat_bottom=-0.2)
    # 석등
    lx, lz = -1.9, 4.6
    lathe(g, 'stone', [(0.18, 0), (0.18, 0.08), (0.08, 0.1), (0.07, 0.55), (0.14, 0.58), (0.14, 0.66), (0.0, 0.66)], lx, 0.0, lz, seg=12)
    box(g, 'stone', lx - 0.16, lx + 0.16, 0.66, 0.92, lz - 0.16, lz + 0.16, bev=0.01)
    lathe(g, 'stone', [(0.3, 0), (0.26, 0.08), (0.08, 0.2), (0.05, 0.26), (0.0, 0.3)], lx, 0.92, lz, seg=6)
    # 담 (쓰이지 벽, 기와 얹음)
    WZ = 10.0
    # 4판: 담을 낮추고(2.3m → 1.8m) 담 너머 큰 나무를 멀리 물림. 낮은 오후 해가 마당 앞쪽에 내리쬐게
    # (전에는 담과 큰 나무 그림자가 마당 전체를 덮어서, 마당은 흐리고 집 안에만 해가 들었음)
    WH = 1.6
    box(g, 'plasterOut', -14, 14, 0.0, WH, WZ, WZ + 0.4)
    box(g, 'roof', -14.2, 14.2, WH, WH + 0.2, WZ - 0.25, WZ + 0.65)
    box(g, 'plasterOut', -9.0, -8.6, 0.0, WH, -9, WZ)
    box(g, 'roof', -9.2, -8.4, WH, WH + 0.2, -9, WZ)
    box(g, 'moss', -24, 24, -0.1, 0.0, 13, 24, skip=('-y',))   # 담 너머 땅 (담이 낮아져서 보임)
    # 나무: 단풍, 소나무, 관목, 담 너머 큰 나무
    def tree(x, z, h, crowns, m='leaves', seed=0):
        tube(g, 'bark', [(x, 0, z), (x + 0.1, h * 0.35, z - 0.05), (x - 0.05, h * 0.7, z + 0.08), (x + 0.05, h, z)], 0.13 * h / 4, 0.05, seg=8)
        for i, (dx, dy, dz, r) in enumerate(crowns):
            lump(g, m, x + dx, h * dy, z + dz, r, r * 0.6, r, sub=3, amp=0.22, seed=seed + i)
    tree(3.6, 7.6, 3.6, [(0, 0.95, 0, 1.4), (0.9, 0.82, 0.3, 1.0), (-0.8, 0.85, -0.2, 1.0), (0.2, 1.12, 0.1, 0.9)], 'maple', 60)
    tree(-4.2, 7.0, 3.2, [(0, 0.95, 0, 1.2), (-0.9, 0.78, 0.2, 0.9), (0.8, 0.8, -0.3, 0.8)], 'leaves', 70)
    for i, (sx, sz, r) in enumerate([(-0.9, 4.4, 0.45), (1.3, 5.0, 0.5), (-3.0, 6.2, 0.6), (4.6, 5.4, 0.55), (0.3, 8.6, 0.6)]):
        lump(g, 'leaves', sx, r * 0.45, sz, r, r * 0.7, r, sub=2, amp=0.2, seed=80 + i, flat_bottom=-0.6)
    for i, x in enumerate(range(-13, 14, 3)):
        lump(g, 'leaves', x + 0.7 * math.sin(i), 3.0 + 0.6 * math.cos(i * 1.7), 17.5 + 0.8 * math.sin(i * 0.7), 2.2, 1.6, 1.5, sub=3, amp=0.25, seed=100 + i)
    # 서쪽 (창 밖)
    for i, z in enumerate([-6.0, -2.5, 1.0, 4.5]):
        lump(g, 'leaves', -11.5, 3.0, z, 2.2, 1.8, 1.8, sub=3, amp=0.25, seed=120 + i)

# ===============================================================
# 장면 만들기 · 굽기
# ===============================================================
def to_object(grp):
    me = bpy.data.meshes.new(grp.name)
    bmesh.ops.remove_doubles(grp.bm, verts=grp.bm.verts, dist=0.00001) if False else None
    grp.bm.normal_update()
    grp.bm.to_mesh(me)
    for m in grp.mats: me.materials.append(bpy.data.materials[m])
    ob = bpy.data.objects.new(grp.name, me); bpy.context.scene.collection.objects.link(ob)
    return ob

def lightmap_uv(ob, margin):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    lm = ob.data.uv_layers.new(name='lm'); ob.data.uv_layers.active = lm
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    ob.data.uv_layers['UVMap'].active_render = True

def setup_world():
    sc = bpy.context.scene
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
    # 하늘: 위는 맑은 파랑, 지평선은 따뜻하게 밝게 (오후)
    grad = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(grad.outputs['Generated'], sep.inputs[0])
    ramp.color_ramp.elements[0].position = 0.5; ramp.color_ramp.elements[0].color = (1.0, 0.82, 0.62, 1)
    ramp.color_ramp.elements[1].position = 0.85; ramp.color_ramp.elements[1].color = (0.32, 0.52, 0.95, 1)
    nt.links.new(sep.outputs['Z'], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.1
    nt.links.new(bg.outputs[0], out.inputs[0])
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 9.0; sun.angle = math.radians(0.8)
    sun.color = (1.0, 0.74, 0.48)
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    d = -B(*SUN3)
    so.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    # 하늘빛 길잡이 (포털): 열린 곳에 두면 실내 노이즈가 줄어듦
    for (loc, size, rot) in [((0, (FL + KM) / 2, Z1 + 0.12), (2.8, KM - FL), (math.pi / 2, 0, 0)),
                             ((0, KM + 0.28, Z1 + 0.06), (5.4, 0.44), (math.pi / 2, 0, 0)),
                             ((X0 - 0.09, (FL + 0.72 + KM) / 2, Z1 / 2 + 0.06), (2.1, KM - FL - 0.72), (math.pi / 2, 0, -math.pi / 2))]:
        L = bpy.data.lights.new('portal', 'AREA'); L.shape = 'RECTANGLE'; L.size, L.size_y = size; L.cycles.is_portal = True
        o = bpy.data.objects.new('portal', L); sc.collection.objects.link(o)
        o.location = B(*loc)
        # 포털은 -Z 로 빛을 보냄: 방 안쪽을 향하게
        if rot[2] == 0: o.rotation_euler = (math.pi / 2, 0, 0)         # 남쪽 열린 곳: 안쪽(-z three = +y blender)
        else: o.rotation_euler = (0, -math.pi / 2, 0)                   # 서쪽 창: 안쪽은 +x
        o.rotation_euler = (B(0, 0, -1) if rot[2] == 0 else B(1, 0, 0)).to_track_quat('-Z', 'Y').to_euler()

def cycles_setup(samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 4; sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 4; sc.cycles.transparent_max_bounces = 8
    sc.cycles.sample_clamp_indirect = 3.0
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'None'

def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    build_room(); build_engawa(); build_garden()
    obs = {g.name: to_object(g) for g in (NEAR, PAPER, FAR, SHELL)}
    lightmap_uv(obs['Near'], 0.0015)
    lightmap_uv(obs['Paper'], 0.004)
    lightmap_uv(obs['Far'], 0.003)
    setup_world()
    cycles_setup(SAMPLES)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'room.blend'))
    import json
    json.dump({'solids': SOLIDS}, open(os.path.join(WORK, 'solids.json'), 'w'))
    for n, o in obs.items(): print(n, len(o.data.polygons), 'faces', len(o.data.materials), 'mats')

def bake_group(name, size, kind, samples):
    sc = bpy.context.scene
    ob = bpy.data.objects[name]
    img = bpy.data.images.new('lm_' + name, size, size, float_buffer=True, alpha=False)
    for m in ob.data.materials:
        n = m.node_tree.nodes['BAKE']; n.image = img; m.node_tree.nodes.active = n
    ob.data.uv_layers.active = ob.data.uv_layers['lm']
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    sc.cycles.samples = samples
    sc.render.bake.margin = 6; sc.render.bake.margin_type = 'EXTEND'
    if kind == 'DIFFUSE':
        sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, use_clear=True)
    else:
        bpy.ops.object.bake(type='COMBINED', margin=6, use_clear=True)
    img.filepath_raw = os.path.join(WORK, f'lm_{name}.exr'); img.file_format = 'OPEN_EXR'; img.save()
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    print('baked', name)

def export_glb():
    bpy.ops.object.select_all(action='DESELECT')
    for n in ('Near', 'Paper', 'Far'): bpy.data.objects[n].select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(WORK, 'room.glb'), use_selection=True, export_format='GLB',
                              export_materials='EXPORT', export_texcoords=True, export_normals=True,
                              export_yup=True, export_apply=True, export_image_format='NONE')

CAMS = {
    'a': ((1.65, FL + 0.95, -0.95), 2.42, -0.06),
    'b': ((0.3, FL + 0.95, 1.6), 0.15, -0.05),
    'c': ((-1.9, FL + 0.95, 0.9), -1.95, -0.02),
    'd': ((-0.6, FL + 0.95, 3.2), -0.35, -0.08),
}
def preview(samples, w=540, h=960, keys=None):
    sc = bpy.context.scene
    sc.cycles.samples = samples; sc.render.resolution_x = w; sc.render.resolution_y = h
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.exposure = float(os.environ.get('EXPO', '0'))
    cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    aspect = w / h
    vf = max(52, min(86, 2 * math.degrees(math.atan(math.tan(math.radians(37.5)) / aspect))))
    cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(vf); cam.clip_start = 0.05
    for k, (p, yaw, pitch) in CAMS.items():
        if keys and k not in keys: continue
        co.location = B(*p)
        # three: rotation YXZ (yaw, pitch) → 바라보는 방향
        fwd = Vector((-math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch)))
        co.rotation_euler = B(*fwd).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(WORK, f'cycles_{k}.png')
        bpy.ops.render.render(write_still=True)

if STAGE in ('build', 'all'):
    build_scene()
if STAGE in ('bake', 'all'):
    if STAGE == 'bake': bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, 'room.blend'))
    cycles_setup(SAMPLES)
    which = os.environ.get('GROUPS', 'Near,Paper,Far').split(',')
    sizes = {'Near': int(os.environ.get('NEAR_SIZE', 2048)), 'Paper': 1024, 'Far': 1024}
    for n in which:
        bake_group(n, sizes[n], 'COMBINED' if n == 'Paper' else 'DIFFUSE', SAMPLES if n != 'Far' else max(64, SAMPLES // 2))
    export_glb()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'room_baked.blend'))
if STAGE == 'preview':
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, 'room.blend'))
    cycles_setup(SAMPLES)
    preview(SAMPLES, keys=os.environ.get('CAMS'))
if STAGE == 'export':
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, 'room.blend'))
    export_glb()
