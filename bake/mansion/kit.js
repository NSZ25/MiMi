// 저택 짓는 도구 (three.js 없이 숫자만 만듦 → 페이지와 굽기 프로그램이 똑같은 모양을 씀)
// 좌표: x 동쪽, y 위, z 남쪽(앞마당). 단위 미터
// 면마다 '빛 그림 조각'(chart)을 하나씩 갖고, pack() 이 큰 빛 그림 한 장에 차곡차곡 넣음

const imul = Math.imul;
export function rng(seed) { let s = seed | 0; return () => { s = imul(s ^ (s >>> 15), 2246822507) + 0x6D2B79F5 | 0; let t = imul(s ^ (s >>> 13), 3266489909); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; }; }
function hash3(x, y, z, s) { let h = imul(x, 374761393) + imul(y, 668265263) + imul(z, 2147483647 - 1013) + imul(s, 1274126177) | 0; h = imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function noise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi); let r = 0;
  for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, c = i >> 2; r += hash3(xi + a, yi + b, zi + c, s) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w); } return r * 2 - 1;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.sqrt(dot(a, a)), nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// 나무처럼 결이 있는 재질: 결(v)이 긴 쪽을 따라가게
// 벽처럼 이어지는 재질은 질감을 세상 좌표로 깔아서 조각끼리 이음새가 안 보이게
const WORLD = new Set(['plaster', 'plasterOut', 'earth', 'leafGold', 'gold']);
const GRAIN = new Set(['post', 'sao', 'kumiko', 'eave', 'sugi']);
// 묶음: M 방 안, MP 창호지, X 바깥, S 빛만 막는 덩어리(보이지 않음)
export const DENS = { M: 42, MP: 74, X: 11, S: 0 };

export class Kit {
  constructor() { this.meshes = new Map(); this.charts = []; this.zone = 'H'; this.group = 'M'; this.solids = []; this.lamps = []; this.r = rng(20261223); this.nobake = false; this.ld = 1; }
  with(o, fn) { const s = { zone: this.zone, group: this.group, nobake: this.nobake, ld: this.ld }; Object.assign(this, o); fn(); Object.assign(this, s); }
  mesh(mat, zone = this.zone) {
    const k = zone + '|' + this.group + '|' + mat + (this.nobake ? '|n' : ''); let m = this.meshes.get(k);
    if (!m) this.meshes.set(k, m = { zone, group: this.group, mat, nobake: this.nobake, pos: [], nrm: [], uv: [], ch: [], st: [], idx: [] }); return m;
  }
  chart(w, h, ld = 1) {   // w,h 미터 → 텍셀 칸 수 (엔진마다 끝자리가 달라도 같은 값이 나오게 반올림)
    if (this.group === 'S') return -1;
    const d = DENS[this.group] * ld * this.ld, q = l => Math.max(1, Math.min(1000, Math.ceil(Math.round(l * 1000) / 1000 * d - 0.02)));
    this.charts.push({ g: this.group, w: q(w), h: q(h) }); return this.charts.length - 1;
  }
  vert(m, p, n, uv, c, s, t) { m.pos.push(p[0], p[1], p[2]); m.nrm.push(n[0], n[1], n[2]); m.uv.push(uv[0], uv[1]); m.ch.push(c); m.st.push(s, t); return m.pos.length / 3 - 1; }
  // 네모 면: P 네 점(둘레 순서), 바깥 방향 want 에 맞춰 뒤집음. uvs 네 개
  quad(mat, P, want, uvs, o = {}) {
    const m = this.mesh(mat, o.zone), n = nrm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    const flip = dot(n, want) < 0, N = flip ? n.map(x => -x) : n;
    const c = o.chart ?? this.chart(len(sub(P[1], P[0])), len(sub(P[3], P[0])), o.ld), ST = o.st || [[0, 0], [1, 0], [1, 1], [0, 1]];
    const i = P.map((p, k) => this.vert(m, p, o.N ? o.N[k] : N, uvs[k], c, ST[k][0], ST[k][1]));
    if (flip) m.idx.push(i[0], i[2], i[1], i[0], i[3], i[2]); else m.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
    return c;
  }
  faceUV(mat, P, off) {   // 미터 단위 uv: a = P0→P1, b = P0→P3
    const a = len(sub(P[1], P[0])), b = len(sub(P[3], P[0])), sw = GRAIN.has(mat) && a > b;
    return [[0, 0], [a, 0], [a, b], [0, b]].map(([u, v]) => sw ? [v + off[0], u + off[1]] : [u + off[0], v + off[1]]);
  }
  // 상자. o: bev 모서리 둥글기, skip '-y+x' 처럼 뺄 면, mats {'+x': 재질}, zones {'+x': 구역}, uvTop 윗면/아랫면 uv 함수, ld
  box(mat, x0, x1, y0, y1, z0, z1, o = {}) {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (z1 < z0) [z0, z1] = [z1, z0];
    const b = Math.min(o.bev || 0, (x1 - x0) * .45, (y1 - y0) * .45, (z1 - z0) * .45), skip = o.skip || '', off = [this.r(), this.r()];
    const lo = [x0, y0, z0], hi = [x1, y1, z1], F = [['x', 0, 2, 1], ['y', 1, 0, 2], ['z', 2, 0, 1]], info = {};
    for (const [ax, A, U, V] of F) for (const s of [-1, 1]) {
      const key = (s < 0 ? '-' : '+') + ax; if (skip.includes(key)) continue;
      const mm = (o.mats && o.mats[key]) || mat, zn = o.zones && o.zones[key], n = [0, 0, 0]; n[A] = s;
      const P = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const p = [0, 0, 0]; p[A] = s < 0 ? lo[A] : hi[A]; p[U] = u ? hi[U] - b : lo[U] + b; p[V] = v ? hi[V] - b : lo[V] + b; return p; });
      const uv = o.uvTop && ax === 'y' ? P.map(p => o.uvTop(p)) : WORLD.has(mm) && ax !== 'y' ? P.map(p => [p[U], -p[V]]) : this.faceUV(mm, P, off);
      const c = this.quad(mm, P, n, uv, { zone: zn, n, ld: o.ld }); info[key] = { c, n, uv, P, mm, zn, A, U, V };
    }
    if (b > 0) this.bevel(info, b);
    return info;
  }
  // 둥근 모서리: 이웃한 두 면의 방향을 이어서 빛이 부드럽게 넘어가게. 빛 그림은 옆 면 가장자리 것을 빌림
  bevel(info, b) {
    const AX = 'xyz';
    for (const [k1, k2] of [['-x', '-y'], ['-x', '+y'], ['+x', '-y'], ['+x', '+y'], ['-x', '-z'], ['-x', '+z'], ['+x', '-z'], ['+x', '+z'], ['-y', '-z'], ['-y', '+z'], ['+y', '-z'], ['+y', '+z']]) {
      const f = info[k1], g = info[k2]; if (!f || !g) continue;
      const ia = AX.indexOf(k1[1]), ib = AX.indexOf(k2[1]), sg = k2[0] === '+' ? 1 : -1, sf = k1[0] === '+' ? 1 : -1;
      // f 면에서 g 쪽 가장자리 두 점, g 면에서 f 쪽 가장자리 두 점
      const pick = (F, ax, s) => [0, 1, 2, 3].filter(i => F.P[i][ax] * s === Math.max(...F.P.map(p => p[ax] * s))), ic = 3 - ia - ib;
      const e1 = pick(f, ib, sg).sort((p, q) => f.P[p][ic] - f.P[q][ic]), e2 = pick(g, ia, sf).sort((p, q) => g.P[p][ic] - g.P[q][ic]);
      const Q = [f.P[e1[0]], f.P[e1[1]], g.P[e2[1]], g.P[e2[0]]], ST = [[0, 0], [1, 0], [1, 1], [0, 1]], st = [ST[e1[0]], ST[e1[1]], ST[e1[1]], ST[e1[0]]];
      const w = nrm([f.n[0] + g.n[0], f.n[1] + g.n[1], f.n[2] + g.n[2]]), U = [f.uv[e1[0]], f.uv[e1[1]], f.uv[e1[1]].map(x => x + b), f.uv[e1[0]].map(x => x + b)];
      this.quad(f.mm, Q, w, U, { zone: f.zn, chart: f.c, st, N: [f.n, f.n, g.n, g.n] });
    }
  }
  // 마루 밑: 틈으로 바깥이 비치지 않게 깜깜한 판을 깖
  under(x0, x1, z0, z1, y, e = [.25, .25, .25, .25]) { x0 -= e[0]; x1 += e[1]; z0 -= e[2]; z1 += e[3]; this.shell(x0, x1, y - .24, y, z0, z1); this.quad('voidB', [[x0, y + .004, z0], [x1, y + .004, z0], [x1, y + .004, z1], [x0, y + .004, z1]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], { ld: .03 }); }
  shell(x0, x1, y0, y1, z0, z1) { this.with({ group: 'S' }, () => this.box('shell', x0, x1, y0, y1, z0, z1)); }
  // 기울어진 각재: 앞 네모 A 네 점 → 뒤 네모 B 네 점
  prism(mat, A, B, o = {}) {
    const off = [this.r(), this.r()], c = [0, 1, 2].map(k => (A.reduce((s, p) => s + p[k], 0) + B.reduce((s, p) => s + p[k], 0)) / 8);
    const side = P => { const m = [0, 1, 2].map(k => P.reduce((s, p) => s + p[k], 0) / 4); this.quad(mat, P, sub(m, c), this.faceUV(mat, P, off), o); };
    for (let i = 0; i < 4; i++) { if (o.skip && o.skip.includes(i)) continue; const j = (i + 1) % 4; side([A[i], A[j], B[j], B[i]]); }
    if (!o.open) { side(A); side(B); }
  }
  beam(mat, p, q, w, h, o = {}) {   // p→q 를 잇는 각재 (단면 w x h, h 는 위쪽)
    const d = nrm(sub(q, p)), s = nrm(cross(d, [0, 1, 0])), u = cross(s, d), R = c => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [0, 1, 2].map(k => c[k] + s[k] * a * w / 2 + u[k] * b * h / 2)); this.prism(mat, R(p), R(q), o);
  }
  // 회전체. prof [(반지름, 높이)], axis 'y' 기본. o.frame 으로 눕히기: {u,v,w} 축
  lathe(mat, prof, cx, cy, cz, o = {}) {
    const seg = o.seg || 24, tv = o.tv || .3, m = this.mesh(mat, o.zone), ax = o.axes || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    let L = 0, rm = 0; const D = [0]; for (let i = 1; i < prof.length; i++) { L += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]); D.push(L); } for (const p of prof) rm = Math.max(rm, p[0]);
    const c = this.chart(6.2832 * rm, L, o.ld ?? .7), N = [];
    for (let i = 0; i < prof.length; i++) { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)]; let dr = b[0] - a[0], dh = b[1] - a[1]; const l = Math.hypot(dr, dh) || 1; N.push([dh / l, -dr / l]); }
    const base = m.pos.length / 3;
    for (let i = 0; i < prof.length; i++) for (let k = 0; k <= seg; k++) { const a = 6.283185307 * k / seg, C = Math.cos(a), S = Math.sin(a), [r, h] = prof[i], [nr, nh] = N[i];
      const at = (x, y, z) => [0, 1, 2].map(j => ax[0][j] * x + ax[1][j] * y + ax[2][j] * z), p = at(r * C, h, r * S);
      this.vert(m, [cx + p[0], cy + p[1], cz + p[2]], at(nr * C, nh, nr * S), o.uvm ? [6.283 * rm * k / seg, D[i]] : [k / seg * 2, h / tv], c, k / seg, L ? D[i] / L : 0); }
    const right = dot(cross(ax[0], ax[1]), ax[2]) > 0;
    for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k, b = a + 1, d = a + seg + 1, e = d + 1; const t = right ? [a, d, b, b, d, e] : [a, b, d, b, e, d]; if (prof[i][0] < 1e-6) m.idx.push(...(right ? [a, d, e] : [a, e, d])); else if (prof[i + 1][0] < 1e-6) m.idx.push(...(right ? [a, d, b] : [a, b, d])); else m.idx.push(...t); }
  }
  rod(mat, p, q, r, o = {}) { const d = nrm(sub(q, p)), a = Math.abs(d[1]) < .9 ? nrm(cross(d, [0, 1, 0])) : [1, 0, 0], b = cross(a, d), L = len(sub(q, p)); this.lathe(mat, o.prof || [[0, 0], [r, 0], [r, L], [0, L]], p[0], p[1], p[2], { seg: 10, uvm: true, ...o, axes: [a, d, nrm(cross(a, d))] }); void b; }
  tube(mat, pts, r0, r1, o = {}) { for (let i = 0; i < pts.length - 1; i++) { const n = pts.length - 1, a = r0 + (r1 - r0) * i / n, b = r0 + (r1 - r0) * (i + 1) / n, L = len(sub(pts[i + 1], pts[i])); this.rod(mat, pts[i], pts[i + 1], a, { seg: 7, ld: .5, ...o, prof: [[a, 0], [b, L]] }); } }
  // 격자 면: f(u,v) → 점. 방석·이불·바위처럼 부드러운 것
  patch(mat, nu, nv, f, w, h, want, o = {}) {
    const m = this.mesh(mat, o.zone), c = this.chart(w, h, o.ld ?? .7), base = m.pos.length / 3, e = 1e-3; let s0 = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v), du = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v)), dv = sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e))); let n = nrm(cross(du, dv)); if (!s0 && i * 2 === nu && j * 2 === nv) s0 = 1; this.vert(m, p, n, o.uv ? o.uv(u, v, p) : [u * w, v * h], c, u, v); }
    const mid = (Math.floor(nv / 2) * (nu + 1) + Math.floor(nu / 2) + base) * 3, flip = dot([m.nrm[mid], m.nrm[mid + 1], m.nrm[mid + 2]], want) < 0;
    if (flip) for (let i = base * 3; i < m.nrm.length; i++) m.nrm[i] = -m.nrm[i];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, d = a + nu + 1, g = d + 1; if (flip) m.idx.push(a, d, b, b, d, g); else m.idx.push(a, b, d, b, g, d); }
  }
  // 폭신한 것: 네모난 솜 덩어리
  puff(mat, cx, cz, y, w, d, h, o = {}) {
    const p = o.p || 4, wr = o.wr ?? .006, rot = o.rot || 0, C = Math.cos(rot), S = Math.sin(rot), sd = o.seed || 1, sag = o.sag || 0;
    const g = (u, v, up) => { let a = u * 2 - 1, b = v * 2 - 1; const ea = Math.sign(a) * (1 - Math.pow(1 - Math.abs(a), 1.7)), eb = Math.sign(b) * (1 - Math.pow(1 - Math.abs(b), 1.7)); const k = Math.pow(Math.max(0, (1 - Math.pow(Math.abs(ea), p)) * (1 - Math.pow(Math.abs(eb), p))), .5);
      const pull = 1 - .05 * (1 - Math.abs(ea)) * Math.abs(eb) ** 6, pul2 = 1 - .05 * (1 - Math.abs(eb)) * Math.abs(ea) ** 6, x = ea * w / 2 * pul2, z = eb * d / 2 * pull;
      const dim = sag * Math.exp(-(ea * ea + eb * eb) * 14), n = wr * (noise3(x * 9, z * 9, sd, 3) + .5 * noise3(x * 21, z * 21, sd, 5)) * k;
      return [cx + x * C - z * S, y + h * .42 + (up ? h * .58 * k - dim + n : -h * .42 * k), cz + x * S + z * C]; };
    this.patch(mat, o.n || 18, o.n || 18, (u, v) => g(u, v, true), w, d, [0, 1, 0], o); if (!o.noBottom) this.patch(mat, 8, 8, (u, v) => g(u, v, false), w, d, [0, -1, 0], { ...o, ld: .3 });
  }
  // 울퉁불퉁한 덩어리 (바위·나무 덤불)
  lump(mat, cx, cy, cz, rx, ry, rz, o = {}) {
    const amp = o.amp ?? .2, sd = o.seed || 1, tile = o.tile || 1.2, n = o.n || 16;
    this.patch(mat, n, Math.round(n * .6), (u, v) => { const a = u * 6.283185, b = (v - .5) * 3.1, C = Math.cos(b), d = [Math.cos(a) * C, Math.sin(b), Math.sin(a) * C], k = 1 + amp * noise3(d[0] * 1.8 + sd, d[1] * 1.8, d[2] * 1.8, sd) + amp * .45 * noise3(d[0] * 5, d[1] * 5 + sd, d[2] * 5, sd); return [cx + d[0] * rx * k, Math.max(o.floor ?? -9, cy + d[1] * ry * k), cz + d[2] * rz * k]; }, 6 * Math.max(rx, rz), 3 * ry, [Math.cos(Math.floor(n / 2) / n * 6.283185), 0, Math.sin(Math.floor(n / 2) / n * 6.283185)], { ld: .6, uv: (u, v, p) => [(p[0] + p[2] * .6) / tile, (p[1] + p[2] * .3) / tile], ...o });
  }
  block(x0, z0, x1, z1) { this.solids.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); }

  // 빛 그림 조각들을 S x S 한 장에 넣고 uv1 을 채움. 넘치면 오류
  pack(sizes) {
    const by = {}; this.charts.forEach((c, i) => (by[c.g] || (by[c.g] = [])).push(i)); const use = {}; let hash = 17;
    for (const g in by) { const S = sizes[g]; by[g].sort((a, b) => this.charts[b].h - this.charts[a].h || this.charts[b].w - this.charts[a].w || a - b); let x = 0, y = 0, row = 0;
      for (const i of by[g]) { const c = this.charts[i], w = c.w + 2, h = c.h + 2; if (x + w > S) { x = 0; y += row; row = 0; } c.x = x + 1; c.y = y + 1; x += w; row = Math.max(row, h); hash = imul(hash ^ (c.x * 4099 + c.y), 16777619); if (y + h > S) throw new Error('빛 그림 자리가 모자람: ' + g + ' ' + S); }
      use[g] = Math.round((y + row) / S * 100); }
    for (const m of this.meshes.values()) { m.uv1 = new Float32Array(m.ch.length * 2); if (m.group === 'S') continue; const S = sizes[m.group]; for (let i = 0; i < m.ch.length; i++) { const c = this.charts[m.ch[i]]; m.uv1[i * 2] = (c.x + m.st[i * 2] * c.w) / S; m.uv1[i * 2 + 1] = (c.y + m.st[i * 2 + 1] * c.h) / S; } }
    this.use = use; this.hash = hash >>> 0; return use;
  }
}

// 벽 한 줄: s = 벽을 따라가는 좌표, d = 방 안쪽(+) / 바깥(-). axis 'x' 는 동서로 뻗은 벽
export class Wall {
  constructor(k, axis, at, dir, zin, zout) { Object.assign(this, { k, axis, at, dir, zin, zout: zout || zin }); this.kin = axis === 'x' ? (dir > 0 ? '+z' : '-z') : (dir > 0 ? '+x' : '-x'); this.kout = (dir > 0 ? '-' : '+') + this.kin[1]; }
  pt(s, y, d) { const w = this.at + d * this.dir; return this.axis === 'x' ? [s, y, w] : [w, y, s]; }
  nd(sg) { const v = sg * this.dir; return this.axis === 'x' ? [0, 0, v] : [v, 0, 0]; }
  box(mat, s0, s1, y0, y1, d0, d1, o = {}) {
    const a = this.pt(s0, y0, d0), b = this.pt(s1, y1, d1), mats = {}, zones = {}; if (o.in) mats[this.kin] = o.in; if (o.out) mats[this.kout] = o.out;
    const z = d1 <= 0.0001 ? this.zout : this.zin; for (const q of ['-x', '+x', '-y', '+y', '-z', '+z']) zones[q] = z; zones[this.kin] = this.zin; zones[this.kout] = this.zout; if (d0 >= -0.0001) zones[this.kout] = this.zin; if (d1 <= 0.0001) zones[this.kin] = this.zout;
    let skip = o.skip || ''; if (o.noEnds) skip += this.axis === 'x' ? '-x+x' : '-z+z';
    this.k.box(mat, Math.min(a[0], b[0]), Math.max(a[0], b[0]), y0, y1, Math.min(a[2], b[2]), Math.max(a[2], b[2]), { bev: o.bev, ld: o.ld, mats, zones, skip });
  }
  // 그림 한 폭: sg +1 이면 방 안에서 보임. uv [u0,u1,v0,v1] (v 0 = 위) 또는 미터
  pic(mat, s0, s1, y0, y1, d, sg, uv, o = {}) { const P = [this.pt(s0, y0, d), this.pt(s1, y0, d), this.pt(s1, y1, d), this.pt(s0, y1, d)]; const U = uv ? [[uv[0], uv[3]], [uv[1], uv[3]], [uv[1], uv[2]], [uv[0], uv[2]]] : [[s0, -y0], [s1, -y0], [s1, -y1], [s0, -y1]]; this.k.quad(mat, P, this.nd(sg), U, { zone: sg > 0 ? this.zin : this.zout, ...o }); }
  disc(mat, s, y, d, sg, r, th = .006) { const p = this.pt(s, y, d), q = this.pt(s, y, d + sg * th); this.k.rod(mat, p, q, r, { seg: 18, ld: .5, zone: sg > 0 ? this.zin : this.zout, prof: [[r * .99, 0], [r, th * .5], [r * .92, th], [r * .72, th], [r * .66, th * .35], [0, th * .35]] }); }
  // 맹장지 한 짝. pin/pout: {mat, uv(s)→u, v:[위,아래]} 또는 재질 이름
  fusuma(s0, s1, y0, y1, d, pin, pout, o = {}) {
    s0 -= .007; s1 += .007; y1 += .008;   // 기둥·문틀에 살짝 물려서 틈이 없게
    const f = .026, t = .012; for (const [a, b, c, e] of [[s0, s0 + f, y0, y1], [s1 - f, s1, y0, y1], [s0 + f, s1 - f, y0, y0 + f], [s0 + f, s1 - f, y1 - f, y1]]) this.box('lacq', a, b, c, e, d - t, d + t, { bev: .003, ld: .6 });
    for (const [p, sg] of [[pin, 1], [pout, -1]]) { if (!p) continue; const uv = typeof p === 'string' ? null : [p.u(s0 + f), p.u(s1 - f), p.v ? p.v[0] : 0, p.v ? p.v[1] : 1]; this.pic(typeof p === 'string' ? p : p.mat, s0 + f, s1 - f, y0 + f, y1 - f, d + sg * t * .6, sg, uv);
      if (o.h !== 0) this.disc('brass', o.h > 0 ? s1 - .1 : s0 + .1, y0 + (y1 - y0) * .46, d + sg * t * .6, sg, .034); }
  }
  // 쇼지 한 짝. side: 종이가 붙는 쪽(-1 바깥)
  shoji(s0, s1, y0, y1, d, o = {}) {
    s0 -= .007; s1 += .007; y1 += .008;
    const { rows = 6, cols = 3, low = .24, side = -1 } = o, fw = .032, ft = .015, kw = .0045, kt = .008, K = { ld: .5 }, bot = y0 + (low || .045), top = y1 - fw;
    this.box('kumiko', s0, s0 + fw, y0, y1, d - ft, d + ft, { bev: .003, ...K }); this.box('kumiko', s1 - fw, s1, y0, y1, d - ft, d + ft, { bev: .003, ...K });
    this.box('kumiko', s0 + fw, s1 - fw, top, y1, d - ft, d + ft, { noEnds: 1, ...K }); this.box('kumiko', s0 + fw, s1 - fw, y0, bot, d - ft * (low ? .7 : 1), d + ft * (low ? .7 : 1), { noEnds: 1 });
    if (low) { this.box('kumiko', s0 + fw, s1 - fw, bot - .03, bot, d - ft, d + ft, { noEnds: 1, ...K }); this.box('kumiko', s0 + fw, s1 - fw, y0, y0 + .035, d - ft, d + ft, { noEnds: 1, ...K }); }
    const w = s1 - s0 - 2 * fw, a0 = s0 + fw, a1 = s1 - fw;
    for (let i = 1; i < cols; i++) { const a = a0 + w * i / cols; this.box('kumiko', a - kw, a + kw, bot, top, d - kt, d + kt, { skip: '-y+y', ld: .32 }); }
    for (let j = 1; j < rows; j++) { const b = bot + (top - bot) * j / rows; this.box('kumiko', a0, a1, b - kw, b + kw, d - kt, d + kt, { noEnds: 1, ld: .32 }); }
    this.paper(a0, a1, bot, top, d + side * .012);
  }
  paper(s0, s1, y0, y1, d) { this.k.with({ group: 'MP' }, () => { this.pic('paperIn', s0, s1, y0, y1, d + .0008, 1, [s0 / .5, s1 / .5, -y1 / .5, -y0 / .5]); this.pic('paperOut', s0, s1, y0, y1, d - .0008, -1, [s0 / .5, s1 / .5, -y1 / .5, -y0 / .5]); }); }
  block(s0, s1, t = .09) { const a = this.pt(s0, 0, -t), b = this.pt(s1, 0, t); this.k.block(a[0], a[2], b[0], b[2]); }
}
