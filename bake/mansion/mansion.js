// 다이묘 저택: 서재(처음 만든 방) 옆으로 이어지는 방들. kit.js 도구로 지음
// 방을 계단처럼 어긋나게(안행, 雁行) 놓아서 남서쪽 오후 해가 방마다 들게 함
import { Kit, Wall, rng, noise3 } from './kit.js';

export const FL = 0.45, HEAD = 1.8, KM = FL + HEAD;
export const LM = { M: 2048, MP: 1024, X: 1024 };   // 빛 그림 크기
const JY = FL + 0.18;                               // 상단(주인 자리) 바닥

// 구역: box 는 방 안 공간(반사·눈 적응용), probe 는 주변 모습을 찍는 자리, ex 는 그 방의 눈 적응 밝기
export const ZONES = {
  A: { name: '서재', box: [-2.7, FL, -2.25, 2.7, 3.05, 2.25], probe: [0, FL + 1.1, .6], ex: 1.0 },
  C: { name: '복도', box: [-8.9, FL, -2.1, -2.8, 2.75, -.15], probe: [-5.8, FL + 1.1, -1.1], ex: 1.0 },
  H: { name: '대광간', box: [-16.2, FL, -4.05, -9.0, 4.05, 3.15], probe: [-12.4, FL + 1.3, -.3], ex: 1.35 },
  J: { name: '상단', box: [-20.7, JY, -4.05, -16.2, 4.35, 3.15], probe: [-18.2, JY + 1.3, -.4], ex: 1.7 },
  T: { name: '대기실', box: [-16.2, FL, -9.55, -9.0, 3.35, -4.15], probe: [-12.6, FL + 1.2, -6.8], ex: 1.7 },
  G: { name: '현관', box: [-22.5, 0, -9.55, -16.3, 3.35, -4.15], probe: [-19.6, 1.5, -6.9], ex: 1.25 },
  B: { name: '침소', box: [-7.65, FL, -5.8, -3.15, 2.95, -2.2], probe: [-5.4, FL + 1.2, -3.9], ex: 1.65 },
  K: { name: '다실', box: [-3.05, FL, -6.25, -.35, 2.45, -3.55], probe: [-1.7, FL + 1.0, -4.9], ex: 1.6 },
  E: { name: '큰 툇마루', box: [-22, 0, 3.2, -8.4, 3.6, 11], probe: [-13, FL + 1.0, 4.2], ex: .9 },
  F: { name: '서재 툇마루', box: [-3.4, 0, 2.3, 3.4, 2.75, 10], probe: [0, FL + .9, 2.95], ex: .92 },
  X: { name: '바깥', box: [-30, 0, -12, 10, 8, 12], probe: [-6, 2, 6.5], ex: .85 }
};
export function zoneAt(x, z) {
  if (x > -2.75) return z > 2.3 ? 'F' : (z < -3.3 ? 'K' : 'A');
  if (x > -8.95) { if (z > -2.15) return z > .2 ? 'X' : 'C'; return x > -3.1 && z < -3.5 ? 'K' : 'B'; }
  if (z > 3.2) return 'E'; if (z > -4.1) return x > -16.2 ? 'H' : 'J'; return x > -16.25 ? 'T' : 'G';
}
export function floorAt(x, z) {
  if (x < -16.2 && z > -4.1 && z < 3.2) return JY;
  if (z < -4.1 && x < -19.3) return x < -19.95 ? .03 : .25;
  if (z > 2.3 && x > -3.6) return FL - .005;
  return FL;
}
// 바깥이 보이는 열린 곳 (눈 적응용): [축, 자리, a0, a1, y0, y1]
export const OPEN = {
  A: [['z', 2.25, -1.27, 1.27, FL, KM], ['x', -2.7, 1.19, 2.12, FL + .72, KM], ['z', 2.25, -2.7, 2.7, KM + .08, KM + .5]],
  C: [['z', -.15, -8.8, -2.9, FL + .3, KM]], H: [['z', 3.15, -14.4, -10.8, FL, KM], ['z', 3.15, -16.2, -9, KM + .34, KM + .85]], J: [['z', 3.15, -18.4, -17.7, JY, JY + HEAD]],
  T: [], G: [['x', -22.5, -8.25, -5.45, 0, 2.45]], B: [['z', -2.2, -6.5, -4.3, FL, KM]], K: []
};

// 처음 만든 방(room.glb)에서 저택과 겹치는 것 손보기: 서쪽 맹장지 한 짝을 밀어 열고, 바깥벽·담 일부와 판때기 방석을 뺌
export function editRoom(scene) {
  scene.traverse(o => {
    if (!o.isMesh) return; const mat = o.userData.mat || o.material.name; let g = '', p = o; for (; p; p = p.parent) if (p.name === 'Near' || p.name === 'Far' || p.name === 'Paper') { g = p.name; break; }
    const geo = o.geometry, P = geo.attributes.position, I = geo.index, M = o.matrixWorld.elements, n = I ? I.count : P.count, keep = []; let cut = false, moved = null;
    const W = i => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; };
    for (let t = 0; t < n; t += 3) {
      const id = [0, 1, 2].map(k => I ? I.getX(t + k) : t + k), v = id.map(W), all = f => v.every(f); let drop = false;
      if (g === 'Far') {
        if (mat === 'plasterOut' && all(q => q[0] > -2.9 && q[0] < -2.7 && q[2] < .02 && q[2] > -3.3)) drop = true;                       // 서재 서쪽 바깥벽 (문을 막고 있던 것)
        if ((mat === 'plasterOut' || mat === 'roof') && all(q => q[0] > -9.3 && q[0] < -8.3 && q[2] < 10.2) && Math.min(...v.map(q => q[2])) < 9.5) drop = true;   // 마당 서쪽 담
      }
      if (g === 'Far' && ['leaves', 'maple', 'bark', 'stone', 'moss'].includes(mat)) {   // 저택이 들어선 자리에 있던 나무·바위·이끼 언덕
        const c = [0, 1, 2].map(k => (v[0][k] + v[1][k] + v[2][k]) / 3); if (Math.max(...v.map(q => q[1])) > .02 && c[0] > -31 && ((c[0] < -7.6 && c[2] < 9.9) || (c[0] < -3.3 && c[2] < 1.4))) drop = true;
      }
      if (g === 'Near') {
        if (mat === 'red' || mat === 'indigo') drop = true;
        if ([[.15, -.45], [.15, .98], [-.8, .25]].some(([x, z]) => all(q => Math.abs(q[0] - x) < .3 && Math.abs(q[2] - z) < .3 && q[1] > .445 && q[1] < .54))) drop = true;   // 예전 방석 모서리 띠
        if (mat === 'black' && all(q => q[1] > .5 && q[1] < .56)) drop = true;                                                           // 방석 가운데 점
        if (mat === 'black' && all(q => Math.abs(q[0] + 1.8) < .03 && q[2] > -2.995 && q[2] < -2.92 && q[1] < 1.4)) drop = true;           // 족자 앞 세로 막대
        if (['gold', 'lacq', 'iron', 'plasterOut'].includes(mat) && all(q => q[0] > -2.762 && q[0] < -2.695 && q[2] > -1.14 && q[2] < .002 && q[1] > .44 && q[1] < 2.27)) { moved = moved || new Set(); id.forEach(i => moved.add(i)); }
      }
      if (drop) cut = true; else keep.push(...id);
    }
    if (moved) { const s = Math.hypot(M[8], M[9], M[10]), q = P.clone ? P.clone() : P; for (const i of moved) { const w = W(i); w[2] -= 1.1;   // 구역 좌표 → 물체 좌표 (이동·크기만 있는 물체)
      q.setXYZ(i, (w[0] - M[12]) / M[0], (w[1] - M[13]) / M[5], (w[2] - M[14]) / M[10]); } geo.setAttribute('position', q); void s; }
    if (cut) geo.setIndex(keep);
  });
}
export function solidsOfRoom(list) { return list.filter(s => !(s[0] === -2.9 && s[1] === -2.25)).concat([[-2.9, -2.25, -2.62, -1.14], [-2.9, 0, -2.62, 2.25]]); }

const board = (axis, a0, a1, tv) => axis === 'x' ? p => [(p[2] - a0) / (a1 - a0), p[0] / tv] : p => [(p[0] - a0) / (a1 - a0), p[2] / tv];

export function buildMansion() {
  const k = new Kit(), r = rng(77);
  const PIC = (mat, s0, s1, v) => ({ mat, u: s => (s - s0) / (s1 - s0), v });
  // ---------- 되풀이해서 쓰는 부품 ----------
  const boards = (mat, axis, x0, x1, z0, z1, y0, y1, w, o = {}) => {   // 널 깔기
    const L = axis === 'x' ? z1 - z0 : x1 - x0, n = Math.max(1, Math.round(L / w)), tv = mat === 'ceil' ? 1.6 : 1.04;
    for (let i = 0; i < n; i++) { const a = (axis === 'x' ? z0 : x0) + L * i / n, b = a + L / n, off = r() * 3, e = .0008, f = board(axis, a, b, tv), uvTop = p => { const q = f(p); return [q[0], q[1] + off]; };
      if (axis === 'x') k.box(mat, x0, x1, y0, y1, a + e, b - e, { bev: o.bev ?? 0, uvTop, skip: o.skip || '-y-z+z', ld: o.ld ?? .8 }); else k.box(mat, a + e, b - e, y0, y1, z0, z1, { bev: o.bev ?? 0, uvTop, skip: o.skip || '-y-x+x', ld: o.ld ?? .8 }); }
  };
  const mat1 = (x0, z0, w, d, y, half) => {   // 다다미 한 장 (w,d 는 0.9 단위 칸)
    const x1 = x0 + w * .9, z1 = z0 + d * .9, e = .0015, lx = w > d, fl = r() < .5;
    k.box('tatami', x0 + e, x1 - e, y - .05, y, z0 + e, z1 - e, { bev: .004, skip: '-y', ld: .8, uvTop: p => { let u = lx ? (p[2] - z0) / (z1 - z0) : (p[0] - x0) / (x1 - x0), v = lx ? (p[0] - x0) / (x1 - x0) : (p[2] - z0) / (z1 - z0); if (half) v *= .5; return fl ? [1 - u, 1 - v] : [u, v]; } });
  };
  const grid = (x0, z0, cols, rows, y) => { for (let c = 0; c < cols; c += 2) for (let q = 0; q < rows; q++) { if (c + 1 < cols) mat1(x0 + c * .9, z0 + q * .9, 2, 1, y); else if (q % 2 === 0 && q + 1 < rows) mat1(x0 + c * .9, z0 + q * .9, 1, 2, y); } };
  const lowCeil = (x0, x1, z0, z1, y, axis = 'z', gap = .45) => {   // 널 천장 + 가는 막대
    boards('ceil', axis, x0, x1, z0, z1, y, y + .015, .42, { skip: '+y', bev: 0, ld: .55 });
    const n = Math.round((axis === 'z' ? z1 - z0 : x1 - x0) / gap); for (let i = 1; i < n; i++) { const a = (axis === 'z' ? z0 : x0) + i * (axis === 'z' ? z1 - z0 : x1 - x0) / n; if (axis === 'z') k.box('sao', x0, x1, y - .036, y, a - .016, a + .016, { bev: .003, skip: '+y-x+x', ld: .4 }); else k.box('sao', a - .016, a + .016, y - .036, y, z0, z1, { bev: .003, skip: '+y-z+z', ld: .4 }); }
    for (const [a, b, c, d] of [[x0, x1, z0, z0 + .06], [x0, x1, z1 - .06, z1], [x0, x0 + .06, z0, z1], [x1 - .06, x1, z0, z1]]) k.box('post', a, b, y - .08, y, c, d, { bev: .004, skip: '+y', ld: .6 });
    k.shell(x0 - .12, x1 + .12, y + .02, y + .07, z0 - .12, z1 + .12);
  };
  const coffered = (x0, x1, z0, z1, y, nx, nz) => {   // 격천장: 옻칠 격자 + 그림 판
    const cx = (x1 - x0) / nx, cz = (z1 - z0) / nz, h = .11, w = .055; void cz;
    k.quad('coffer', [[x0, y + h, z0], [x1, y + h, z0], [x1, y + h, z1], [x0, y + h, z1]], [0, -1, 0], [[0, 0], [nx / 4, 0], [nx / 4, nz / 4], [0, nz / 4]], { ld: .8 });
    for (let i = 0; i <= nx; i++) { const x = x0 + cx * i, q = i % nx === 0 ? 1.7 : 1; k.box('lacq', x - w / 2 * q, x + w / 2 * q, y, y + h, z0, z1, { bev: .006, skip: '+y-z+z', ld: .5 }); k.box('brassD', x - w * .2, x + w * .2, y - .002, y, z0, z1, { skip: '+y-z+z', ld: .3 }); }
    for (let j = 0; j <= nz; j++) { const z = z0 + (z1 - z0) * j / nz, q = j % nz === 0 ? 1.7 : 1; k.box('lacq', x0, x1, y + .001, y + h, z - w / 2 * q, z + w / 2 * q, { bev: .006, skip: '+y-x+x', ld: .5 }); k.box('brassD', x0, x1, y - .0015, y, z - w * .2, z + w * .2, { skip: '+y-x+x', ld: .3 }); }
    k.shell(x0 - .15, x1 + .15, y + h + .01, y + h + .08, z0 - .15, z1 + .15);
  };
  const brassNail = (W, s, y, d, sg) => W.disc('brass', s, y, d, sg, .03, .012);
  // 벽 뼈대: 문지방·가모이·나게시·윗벽·기둥
  const frame = (W, s0, s1, y0, top, posts, o = {}) => {
    const H = y0 + HEAD, up = o.up || 'plaster', upo = o.upOut || 'plasterOut', pw = (o.pw || .12) / 2, two = o.two, rn = o.ranma;
    if (o.sill !== 0) W.box('post', s0, s1, y0 - .03, y0 + .004, -.06, .06, { ld: .5, noEnds: 1 });
    W.box('post', s0, s1, H, H + .08, -.06, .06, { bev: .004, ld: .6, noEnds: 1 });
    W.box('post', s0, s1, H + .2, H + .32, .04, .085, { bev: .005, ld: .6, noEnds: 1 }); if (two) W.box('post', s0, s1, H + .2, H + .32, -.085, -.04, { bev: .005, ld: .6, noEnds: 1 });
    W.box(up, s0, s1, H + .08, H + .34, -.04, .04, { in: up, out: upo, skip: '-y+y', noEnds: 1, ld: .5 });
    const b0 = H + .34, b1 = rn ? H + .86 : b0;
    if (rn) { W.box('post', s0, s1, b0 - .02, b0 + .03, -.05, .05, { ld: .4, noEnds: 1 }); W.box('post', s0, s1, b1 - .04, b1 + .02, -.05, .05, { ld: .4, noEnds: 1 }); }
    if (top > b1) W.box(up, s0, s1, b1, top + (o.over || .1), -.04, .04, { in: up, out: upo, skip: '-y+y', noEnds: 1, ld: .6 });
    W.box('post', s0, s1, top - .1, top, .03, .09, { bev: .004, ld: .5, noEnds: 1 });
    for (const s of posts) { W.box('post', s - pw, s + pw, y0 - .03, top, -pw, pw, { bev: .008, skip: '-y+y', ld: .7 }); W.block(s - pw - .02, s + pw + .02, pw + .02); if (o.nail) { brassNail(W, s, H + .26, .085, 1); if (two) brassNail(W, s, H + .26, -.085, -1); } }
    if (rn) for (let i = 0; i < posts.length - 1; i++) { const a = posts[i] + pw, b = posts[i + 1] - pw;
      if (rn === 'paper') { const n = Math.round((b - a) / .22), kb = .0045; for (let j = 1; j < n; j++) { const s = a + (b - a) * j / n; W.box('kumiko', s - kb, s + kb, b0 + .03, b1 - .04, -.008, .008, { skip: '-y+y', ld: .3 }); } for (let j = 1; j < 3; j++) { const y = b0 + .03 + (b1 - b0 - .07) * j / 3; W.box('kumiko', a, b, y - kb, y + kb, -.008, .008, { noEnds: 1, ld: .3 }); } W.paper(a, b, b0 + .03, b1 - .04, -.012); }
      else {   // 금칠한 살 란마: 세로 살 + 물결처럼 높낮이가 다른 가로 띠
        W.box('leafGold', a, b, b0 + .03, b0 + .07, -.02, .02, { noEnds: 1, ld: .4 }); W.box('leafGold', a, b, b1 - .08, b1 - .04, -.02, .02, { noEnds: 1, ld: .4 }); const n = Math.round((b - a) / .06), m = (b0 + b1) / 2;
        for (let j = 1; j < n; j++) { const s = a + (b - a) * j / n; W.box('lacq', s - .007, s + .007, b0 + .07, b1 - .08, -.013, .013, { skip: '-y+y', ld: .3 }); const q = m + .1 * Math.sin((s - s0) * 3.49); W.box('leafGold', s - .03, s + .03, q - .012, q + .012, -.018, .018, { ld: .25 }); } } }
  };
  // 다다미 방 물건
  const cushion = (x, z, y, m = 'indigo', s = .56, rot = 0) => { k.puff(m, x, z, y, s, s, .085, { rot, sag: .02, seed: Math.round(x * 31 + z * 17), wr: .004 }); k.lathe('tassel', [[0, 0], [.012, .002], [.012, .008], [0, .011]], x, y + .058, z, { seg: 8, ld: .3 }); };
  const andon = (x, z, y, on = true, h = .78, w = .28) => {
    const a = w / 2; for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('lacq', x + sx * a - .011, x + sx * a + .011, y, y + h, z + sz * a - .011, z + sz * a + .011, { bev: .002, skip: '-y', ld: .5 });
    for (const q of [.05, .3, h - .03]) for (const [x0, x1, z0, z1] of [[-a, a, -a - .009, -a + .009], [-a, a, a - .009, a + .009], [-a - .009, -a + .009, -a, a], [a - .009, a + .009, -a, a]]) k.box('lacq', x + x0, x + x1, y + q, y + q + .02, z + z0, z + z1, { ld: .4 });
    k.box('lacq', x - a, x + a, y + .06, y + .08, z - a, z + a, { ld: .5 }); k.box('lampOn', x - a + .006, x + a - .006, y + .315, y + h - .035, z - a + .006, z + a - .006, { skip: '-y+y', ld: .3 });
    if (on) k.lamps.push({ p: [x, y + h * .66, z], r: .07, clear: a * 1.5, i: .62, c: [1, .56, .24] }); k.block(x - a - .05, z - a - .05, x + a + .05, z + a + .05);
  };
  const candle = (x, z, y, h = 1.05) => { k.lathe('iron', [[0, 0], [.13, 0], [.13, .012], [.05, .03], [.014, .06], [.011, h * .5], [.02, h * .52], [.011, h * .55], [.011, h - .03], [.07, h - .012], [.075, h], [0, h]], x, y, z, { seg: 18, ld: .6 }); k.lathe('linen', [[.017, h], [.021, h + .12], [.016, h + .15], [0, h + .152]], x, y, z, { seg: 12, ld: .4 }); k.lathe('flame', [[0, h + .155], [.011, h + .175], [.008, h + .2], [0, h + .235]], x, y, z, { seg: 8, ld: .3 }); k.lamps.push({ p: [x, y + h + .19, z], r: .02, clear: .06, i: .34, c: [1, .52, .2] }); k.block(x - .12, z - .12, x + .12, z + .12); };
  const chochin = (x, y, z, on = true) => { const p = []; for (let i = 0; i <= 14; i++) { const t = i / 14; p.push([.055 + .115 * Math.sqrt(Math.sin(Math.PI * (.07 + .86 * t))) - (i % 2 ? .006 : 0), t * .42]); } k.lathe(on ? 'chochinOn' : 'chochin', p, x, y, z, { seg: 24, ld: .5 }); k.lathe('lacq', [[0, -.025], [.08, -.025], [.08, .008], [0, .008]], x, y, z, { seg: 18, ld: .4 }); k.lathe('lacq', [[0, .412], [.08, .412], [.08, .45], [0, .45]], x, y, z, { seg: 18, ld: .4 }); if (on) k.lamps.push({ p: [x, y + .21, z], r: .1, clear: .2, i: .4, c: [1, .4, .2] }); };
  const katana = (cx, z, y, dir = 1) => {   // 칼걸이와 칼 두 자루 (동서로 뉘어 놓음)
    k.box('lacq', cx - .3, cx + .3, y, y + .035, z - .09, z + .09, { bev: .005 }); for (const s of [-1, 1]) { k.box('lacq', cx + s * .2 - .012, cx + s * .2 + .012, y + .035, y + .4, z - .03, z + .03, { bev: .004 }); for (const h of [.2, .34]) k.box('lacq', cx + s * .2 - .012, cx + s * .2 + .012, y + h, y + h + .02, z + dir * .02, z + dir * .1, { bev: .003 }); }
    for (const [h, L] of [[.235, .62], [.375, .92]]) { const f = t => [cx - L / 2 + L * t, y + h + .03 * Math.sin(Math.PI * t), z + dir * .065], P = [0, .17, .34, .5, .67, .72].map(f); k.tube('lacq', P, .014, .015, { seg: 8 }); k.tube('indigo', [.735, .87, 1].map(f), .015, .014, { seg: 8 }); const q = f(.728); k.rod('brass', q, [q[0] + .008, q[1], q[2]], .034, { seg: 16 }); }
    k.block(cx - .32, z - .12, cx + .32, z + .14);
  };
  const vase = (x, z, y, s = 1, m = 'ceramic') => k.lathe(m, [[0, 0], [.06, 0], [.085, .05], [.095, .13], [.08, .2], [.04, .26], [.034, .3], [.045, .33], [.036, .33], [.028, .3], [0, .29]].map(q => [q[0] * s, q[1] * s]), x, y, z, { seg: 32 });
  const pineBranch = (x, z, y, s, sd) => {   // 소나무 꽃꽂이: 굽은 가지 + 솔잎 뭉치
    const q = rng(sd), at = (B, t) => { const n = B.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i, a = B[Math.max(0, i - 1)], b = B[i], c = B[i + 1], d = B[Math.min(n, i + 2)]; return [0, 1, 2].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)); };
    const bough = (B, r0, r1, n) => { const P = []; for (let i = 0; i <= n; i++) P.push(at(B, i / n)); k.tube('bark', P, r0 * s, r1 * s); return P; };
    const tuft = (e, up) => { for (let n = 0; n < 34; n++) { const t = q() * 6.283, u = .15 + q() * 1.15, d = [Math.cos(t) * Math.sin(u) + up[0], Math.cos(u) + up[1], Math.sin(t) * Math.sin(u) + up[2]], l = Math.hypot(...d), L = (.05 + q() * .035) * s / l, w = .0011; k.quad('needle', [e, [e[0] + w, e[1], e[2] + w], [e[0] + d[0] * L + w * .5, e[1] + d[1] * L, e[2] + d[2] * L], [e[0] + d[0] * L, e[1] + d[1] * L, e[2] + d[2] * L]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]], { ld: .02 }); } };
    const M = [[x, y - .06 * s, z], [x + .03 * s, y + .16 * s, z + .02 * s], [x - .09 * s, y + .33 * s, z + .05 * s], [x - .03 * s, y + .5 * s, z + .1 * s], [x + .12 * s, y + .62 * s, z + .1 * s], [x + .16 * s, y + .78 * s, z + .15 * s]]; bough(M, .015, .005, 12); tuft(M[5], [.1, .3, 0]);
    for (const [t, a, l, h] of [[.3, 2.7, .22, .10], [.42, .2, .26, .08], [.55, 3.4, .30, .12], [.68, 1.2, .2, .1], [.8, 5.6, .2, .06], [.9, .4, .16, .1]]) { const b = at(M, t), C = Math.cos(a) * l * s, S = Math.abs(Math.sin(a)) * l * s * .7, e = [b[0] + C, b[1] + h * s, b[2] + S], m = [b[0] + C * .5, b[1] + h * .2 * s, b[2] + S * .6]; bough([b, m, e], .006, .0028, 5); tuft(e, [Math.cos(a) * .35, .25, .1]); tuft([m[0], m[1] + .01, m[2]], [Math.cos(a) * .2, .5, .1]); }
  };
  const screenPanel = (mat, p, q, y0, y1, u0, u1, back = 'gold', both) => {   // 병풍 한 폭 (p→q)
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), n = [-dz / L, 0, dx / L], t = .009, A = (s, y, d) => [p[0] + dx * s + n[0] * d, y, p[1] + dz * s + n[2] * d], f = .022 / L;
    const sd = (m, sg, u) => k.quad(m, [A(f, y0 + .022, sg * t), A(1 - f, y0 + .022, sg * t), A(1 - f, y1 - .022, sg * t), A(f, y1 - .022, sg * t)], n.map(x => x * sg), u); sd(mat, 1, [[u0, .98], [u1, .98], [u1, .02], [u0, .02]]); sd(both ? mat : back, -1, both ? [[u1, .98], [u0, .98], [u0, .02], [u1, .02]] : [[0, 0], [L, 0], [L, y1 - y0], [0, y1 - y0]]);
    const bar = (s0, s1, a, b) => k.prism('lacq', [A(s0, a, -t * 1.3), A(s0, a, t * 1.3), A(s0, b, t * 1.3), A(s0, b, -t * 1.3)], [A(s1, a, -t * 1.3), A(s1, a, t * 1.3), A(s1, b, t * 1.3), A(s1, b, -t * 1.3)], { ld: .4 }); bar(0, f, y0, y1); bar(1 - f, 1, y0, y1); bar(f, 1 - f, y0, y0 + .022); bar(f, 1 - f, y1 - .022, y1);
  };

  // =============== 서재: 폭신한 방석으로 바꿔 놓기 ===============
  k.with({ zone: 'A' }, () => { k.quad('voidB', [[-2.75, FL - .06, -3.05], [2.8, FL - .06, -3.05], [2.8, FL - .06, 2.3], [-2.75, FL - .06, 2.3]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], { ld: .03 }); cushion(.15, -.45, FL, 'indigo'); cushion(.15, .98, FL, 'red'); cushion(-.8, .25, FL, 'indigo', .56, .04); });

  // =============== 복도 (와타리로카): 남쪽 창살로 빛 줄무늬 ===============
  k.with({ zone: 'C' }, () => {
    boards('floor', 'x', -8.9, -2.77, -2.1, -.15, FL - .03, FL - .002, .16); k.under(-8.95, -2.8, -2.15, -.1, FL - .058, [.2, .05, .2, 0]);
    const S = new Wall(k, 'x', -.1, -1, 'C', 'X'), posts = [-8.84, -7.32, -5.8, -4.28, -2.88], y1 = FL + .3;
    frame(S, -8.9, -2.8, FL, 2.75, posts, { sill: 0, up: 'plaster' }); S.block(-8.95, -2.78);
    S.box('post', -8.9, -2.8, FL - .03, y1 - .04, -.025, .025, { ld: .7, noEnds: 1 }); S.box('post', -8.9, -2.8, y1 - .05, y1, -.06, .075, { bev: .005, ld: .7, noEnds: 1 }); S.box('post', -8.9, -2.8, FL - .02, FL + .07, .02, .045, { bev: .003, ld: .5, noEnds: 1 });
    for (let i = 0; i < 4; i++) { const a = posts[i] + .06, b = posts[i + 1] - .06, n = Math.round((b - a) / .105); for (let j = 1; j < n; j++) { const s = a + (b - a) * j / n; S.box('kumiko', s - .012, s + .012, y1, KM, -.02, .016, { bev: .002, skip: '-y+y', ld: .45 }); } for (const y of [y1 + .47, y1 + .98]) S.box('kumiko', a, b, y - .009, y + .009, -.032, -.02, { noEnds: 1, ld: .3 }); }
    // 북쪽: 침소로 열린 쇼지 + 회벽
    const N = new Wall(k, 'x', -2.15, 1, 'C', 'B'); frame(N, -8.9, -2.8, FL, 2.75, [-8.84, -7.64, -6.5, -4.3, -3.16, -2.86], { two: true, up: 'plaster', upOut: 'plaster', over: .3 });
    for (const [a, b] of [[-8.78, -7.7], [-3.1, -2.92]]) N.box('plaster', a, b, FL, KM, -.04, .04, { in: 'plaster', out: 'plaster', skip: '-y+y', noEnds: 1 });
    N.box('post', -8.78, -7.7, FL, FL + .08, .04, .055, { bev: .003, noEnds: 1 }); N.block(-8.95, -6.5); N.block(-4.3, -2.7);
    for (const [a, b] of [[-7.58, -6.56], [-4.24, -3.22]]) { N.shoji(a, b, FL + .004, KM, .02, { side: -1, rows: 7, cols: 4 }); N.shoji(a, b, FL + .004, KM, -.022, { side: -1, rows: 7, cols: 4 }); }
    // 지붕 밑이 그대로 보이는 천장 (남쪽으로 살짝 기움)
    lowCeil(-8.9, -2.8, -2.1, -.15, 2.75, 'z', .325);
    vase(-8.35, -1.92, FL, 1.35, 'clay'); pineBranch(-8.35, -1.92, FL + .4, .75, 5); k.block(-8.5, -2.05, -8.2, -1.78);
  });

  // =============== 대광간 + 상단 ===============
  const Hx0 = -16.2, Hx1 = -9.0, Hz0 = -4.05, Hz1 = 3.15, Ht = 4.05, Jx0 = -20.7, Jt = 4.35;
  k.with({ zone: 'H' }, () => {
    grid(Hx0, Hz0, 8, 8, FL); k.under(Hx0 - .1, Hx1 + .1, Hz0 - .1, Hz1 + .1, FL - .058, [0, 0, .1, .1]); coffered(Hx0 + .02, Hx1, Hz0, Hz1, Ht - .11, 12, 12);
    // 남쪽: 큰 쇼지. 가운데 두 칸은 활짝 열림
    const S = new Wall(k, 'x', 3.2, -1, 'H', 'E'), sp = [-16.2, -14.4, -12.6, -10.8, -9.0]; frame(S, Hx0, Hx1, FL, Ht, sp, { up: 'leafGold', upOut: 'plasterOut', ranma: 'paper', pw: .15, nail: 1, over: .35 });
    for (const [a, b] of [[-16.2, -14.4], [-10.8, -9.0]]) { const m = (a + b) / 2; S.shoji(a + .075, m + .015, FL + .004, KM, .02, { rows: 7, cols: 4 }); S.shoji(m - .015, b - .075, FL + .004, KM, -.02, { rows: 7, cols: 4 }); S.block(a, b); } S.shoji(-14.32, -13.45, FL + .004, KM, .02, { rows: 7, cols: 4 }); S.block(-14.4, -13.42);
    // 북쪽(대기실과 맞닿음): 소나무 금벽화 / 반대쪽은 대나무
    const N = new Wall(k, 'x', -4.1, 1, 'H', 'T'), np = sp; frame(N, Hx0, Hx1, FL, Ht, np, { up: 'leafGold', upOut: 'plaster', two: true, pw: .15, nail: 1, ranma: 'gold' });
    const P1 = PIC('pineLong', -16.2, -9.0), P2 = PIC('bamboo', -16.2, -9.0); for (const [a, b, d] of [[-16.125, -15.29, .018], [-15.31, -14.475, -.018], [-14.325, -13.49, .018], [-13.51, -12.675, -.018], [-10.725, -9.89, .018], [-9.91, -9.075, -.018], [-10.725, -9.89, -.05], [-13.51, -12.675, .05]]) N.fusuma(a, b, FL + .004, KM, d, P1, P2, { h: d > 0 ? 1 : -1 }); N.block(-16.2, -12.6); N.block(-10.8, -9.0);
    // 동쪽: 복도로 열린 문 + 금벽화
    const E = new Wall(k, 'z', -8.95, -1, 'H', 'X'), P3 = PIC('pineLong', 3.15, -4.05); frame(E, Hz0, Hz1, FL, Ht, [-3.98, -2.12, -.13, 1.5, 3.08], { up: 'leafGold', pw: .15, nail: 1, over: .5 });
    E.fusuma(-3.9, -3.05, FL + .004, KM, .018, P3, 'sugi', { h: 1 }); E.fusuma(-3.07, -2.2, FL + .004, KM, -.018, P3, 'sugi', { h: -1 }); E.block(-4.05, -2.12); E.block(-.13, 3.15);
    for (const [a, b] of [[-.055, 1.425], [1.575, 3.0]]) { E.pic('pineLong', a, b, FL + .06, KM, .02, 1, [P3.u(a), P3.u(b), 0, 1]); E.box('plasterOut', a, b, FL - .1, KM, -.05, 0, { out: 'plasterOut', noEnds: 1 }); E.box('lacq', a, b, FL, FL + .06, .0, .035, { bev: .004, noEnds: 1 }); }
    E.box('post', -.05, 3.15, FL - .3, FL + .62, -.075, -.05, { noEnds: 1, ld: .5 }); E.box('plasterOut', -.05, 3.2, FL, KM, -.06, -.04, { skip: '-y+y', ld: .5 });
    // 상단과의 경계: 옻칠 턱 + 위쪽 란마 + 말아 올린 발
    const W = new Wall(k, 'z', -16.2, 1, 'H', 'J'), wp = [-3.98, -2.15, 1.25, 3.08], y = JY + HEAD + .25;
    W.box('lacq', Hz0, Hz1, FL - .02, JY + .004, -.07, .045, { bev: .008, noEnds: 1 }); for (const s of wp) { W.box('lacq', s - .085, s + .085, FL, Jt, -.085, .085, { bev: .012, skip: '-y+y' }); W.block(s - .1, s + .1, .1); for (const q of [y + .08, y + .74]) W.disc('brass', s, q, .085, 1, .05, .014); W.box('brass', s - .089, s + .089, JY + .02, JY + .14, -.089, .089, { bev: .01, skip: '-y+y', ld: .4 }); }
    W.box('lacq', Hz0, Hz1, y, y + .12, -.07, .07, { bev: .008, noEnds: 1 }); W.box('lacq', Hz0, Hz1, y + .68, y + .8, -.07, .07, { bev: .008, noEnds: 1 }); W.box('leafGold', Hz0, Hz1, y + .8, Jt + .1, -.04, .04, { skip: '-y+y', noEnds: 1, ld: .6 });
    for (let i = 0; i < 3; i++) { const a = wp[i] + .085, b = wp[i + 1] - .085, n = Math.round((b - a) / .055); for (let j = 1; j < n; j++) { const s = a + (b - a) * j / n, q = y + .4 + .12 * Math.sin((s - a) / (b - a) * 6.283 * (i === 1 ? 2 : 1)); W.box('lacq', s - .007, s + .007, y + .12, y + .68, -.014, .014, { skip: '-y+y', ld: .3 }); W.box('leafGold', s - .0275, s + .0275, q - .014, q + .014, -.02, .02, { ld: .25 }); W.box('leafGold', s - .0275, s + .0275, q - .15, q - .13, -.018, .018, { ld: .25 }); }
      // 말아 올린 대나무 발(미스)
      const L = b - a - .1, p = W.pt(a + .05, y - .075, .09), e = W.pt(b - .05, y - .075, .09), pr = []; for (let j = 0; j <= 1; j++) pr.push([.055, L * j]); k.rod('misu', p, e, .055, { seg: 20, prof: [[0, 0], ...pr, [0, L]] }); W.box('misu', a + .05, b - .05, y - .03, y + .02, .075, .1, { ld: .5 });
      for (const t of i === 1 ? [.12, .5, .88] : [.2, .8]) { const s = a + .05 + L * t; W.box('tassel', s - .02, s + .02, y - .135, y + .02, .028, .152, { bev: .006, ld: .4 }); const q = W.pt(s, y - .13, .15); k.lathe('tassel', [[0, 0], [.022, 0], [.017, .13], [.008, .15], [.018, .17], [.008, .19], [0, .19]], q[0], q[1] - .2, q[2], { seg: 12, ld: .4 }); } }
    // 신하들 방석 두 줄 + 촛대
    for (let i = 0; i < 4; i++) for (const z of [-2.7, .55]) cushion(-10.6 - i * 1.25, z, FL, 'indigo', .6, (r() - .5) * .08);
    for (const z of [-3.35, 1.9]) candle(-15.6, z, FL, 1.1);
  });
  k.with({ zone: 'J' }, () => {
    grid(Jx0, Hz0, 5, 8, JY); k.under(Jx0 - .1, Hx0, Hz0 - .1, Hz1 + .1, JY - .058, [.1, 0, .1, 0]); coffered(Jx0, Hx0 - .02, Hz0, Hz1, Jt - .11, 10, 16);
    const S = new Wall(k, 'x', 3.2, -1, 'J', 'E'), sp = [-20.7, -19.2, -17.7, -16.2]; frame(S, Jx0, Hx0, JY, Jt, sp, { up: 'leafGold', upOut: 'plasterOut', ranma: 'paper', pw: .15, nail: 1 }); S.box('post', Jx0, Hx0, FL - .02, JY, -.06, .05, { noEnds: 1, ld: .5 });
    for (const [a, b, o] of [[-20.7, -19.2, 0], [-19.2, -17.7, 1], [-17.7, -16.2, 0]]) { const m = (a + b) / 2; S.shoji(a + .075, m + .015, JY + .004, JY + HEAD, .02, { rows: 7, cols: 3 }); S.shoji(o ? a + .1 : m - .015, o ? m + .04 : b - .075, JY + .004, JY + HEAD, -.02, { rows: 7, cols: 3 }); } S.block(-20.7, -16.2);
    // 북쪽: 장막 문 (초다이가마에): 굵은 옻칠 틀 + 그림 문 + 붉은 술
    const N = new Wall(k, 'x', -4.1, 1, 'J', 'G'), P1 = PIC('pine', -20.4, -16.5), yb = JY + .12, yt = JY + 1.92; N.block(-22.6, -16.2);
    N.box('leafGold', Jx0, Hx0, JY, Jt + .1, -.04, .03, { in: 'leafGold', out: 'plaster', skip: '-y+y', noEnds: 1 }); N.box('post', Jx0, Hx0, Jt - .1, Jt, .03, .09, { bev: .004, noEnds: 1 }); N.box('post', Jx0, Hx0, JY + HEAD + .45, JY + HEAD + .57, .03, .075, { bev: .005, noEnds: 1 });
    N.box('lacq', -20.0, -16.9, JY, yb, .03, .16, { bev: .008 }); N.box('lacq', -20.0, -16.9, yt, yt + .12, .03, .16, { bev: .008 }); for (const s of [-19.94, -16.96]) N.box('lacq', s - .06, s + .06, yb, yt, .03, .16, { bev: .008, skip: '-y+y' });
    for (let i = 0; i < 4; i++) { const a = -19.88 + i * .715; N.fusuma(a, a + .73, yb, yt, i % 2 ? .06 : .09, PIC('pineLong', -20.6, -15.3), null, { h: i % 2 ? 1 : -1 }); }
    for (const s of [-19.3, -18.45, -17.6]) { const q = N.pt(s, 0, .15); for (const e of [-.05, .05]) k.lathe('tassel', [[0, 0], [.03, 0], [.022, .2], [.01, .23], [.024, .255], [.01, .28], [.006, .5], [0, .5]], q[0] + e, JY + .62, q[2], { seg: 12, ld: .5 }); }
    for (const s of [-20.7 + .07, -16.27]) N.box('post', s - .07, s + .07, JY, Jt, .0, .1, { bev: .008, skip: '-y+y' });
    // 서쪽: 큰 도코노마(소나무 벽화) + 엇갈린 선반
    const W = new Wall(k, 'z', -20.7, 1, 'J', 'J'), bk = -.9, z0 = -3.35, z1 = .55, z2 = 2.75; W.block(Hz0, Hz1, .1); void P1;
    k.box('lacq', -21.6, -20.7, JY - .05, JY + .16, z0, z1, { bev: .008, skip: '-y-x' }); W.pic('pine', z0, z1, JY + .13, JY + 2.72, bk, 1, [0, 1, 0, 1]);
    W.box('leafGold', z0, z1, JY + 2.72, Jt, bk - .05, bk, { noEnds: 1 }); for (const [s, sg] of [[z0, 1], [z1, -1]]) { const x0 = -21.6, x1 = -20.7; k.quad('leafGold', [[x0, JY + .16, s], [x1, JY + .16, s], [x1, Jt, s], [x0, Jt, s]], [0, 0, sg], [[0, 0], [.9, 0], [.9, 2.5], [0, 2.5]]); }
    W.box('leafGold', Hz0, z0, JY, Jt, -.05, .03, { skip: '-y+y' }); W.box('leafGold', z2, Hz1, JY, Jt, -.05, .03, { skip: '-y+y' });
    for (const s of [z0, z2]) W.box('lacq', s - .07, s + .07, JY, Jt, -.07, .07, { bev: .012, skip: '-y+y' }); k.lathe('post', [[.085, 0], [.085, Jt - JY]], -20.7, JY, z1, { seg: 28, uvm: true, ld: .8 });
    W.box('lacq', z0, z2, JY + 2.35, JY + 2.47, -.05, .05, { bev: .008, noEnds: 1 }); W.box('leafGold', z0, z2, JY + 2.47, Jt, -.035, .035, { noEnds: 1, skip: '-y+y' }); k.box('ceil', -21.6, -20.7, JY + 2.74, JY + 2.76, z0, z2, { skip: '+y' });
    // 선반
    k.quad('leafGold', [[-21.4, JY, z1 + .02], [-21.4, JY, z2], [-21.4, Jt, z2], [-21.4, Jt, z1 + .02]], [1, 0, 0], [[0, 0], [2.2, 0], [2.2, 3.6], [0, 3.6]]); for (const [s, sg] of [[z1 + .001, 1], [z2, -1]]) k.quad('leafGold', [[-21.4, JY, s], [-20.7, JY, s], [-20.7, Jt, s], [-21.4, Jt, s]], [0, 0, sg], [[0, 0], [.7, 0], [.7, 3.6], [0, 3.6]]);
    k.box('lacq', -21.4, -20.72, JY - .05, JY + .1, z1, z2, { bev: .005 }); k.box('lacq', -21.4, -20.85, JY + .1, JY + .55, z1 + .02, z2, { bev: .005 }); k.box('lacq', -21.4, -20.85, JY + 1.95, JY + 2.35, z1 + .02, z2, { bev: .005 });
    const C = new Wall(k, 'z', -20.85, 1, 'J'), zm = (z1 + z2) / 2, PC = PIC('bamboo', -.4, 5.2); for (const [y0, y1] of [[JY + .12, JY + .53], [JY + 1.97, JY + 2.33]]) for (const [a, b] of [[z1 + .08, zm + .01], [zm - .01, z2 - .06]]) C.fusuma(a, b, y0, y1, .012, { ...PC, v: [.5, .8] }, null, { h: a < zm - .1 ? 1 : -1 });
    k.box('lacq', -21.4, -20.92, JY + 1.0, JY + 1.03, z1, zm + .25, { bev: .004 }); k.box('lacq', -21.4, -20.92, JY + 1.28, JY + 1.31, zm - .15, z2, { bev: .004 }); k.box('lacq', -21.05, -21.01, JY + 1.03, JY + 1.28, zm + .06, zm + .1, {}); k.box('lacq', -20.94, -20.91, JY + 1.31, JY + 1.36, z2 - .35, z2, { bev: .006 });
    vase(-21.15, z1 + .5, JY + 1.03, .6, 'clay'); k.lathe('brass', [[0, 0], [.05, 0], [.04, .02], [.085, .06], [.09, .11], [.06, .14], [.02, .15], [.016, .17], [0, .175]], -21.15, JY + 1.31, z2 - .6, { seg: 28 }); k.box('lacq', -21.25, -21.0, JY + 1.31, JY + 1.43, zm + .15, zm + .42, { bev: .006 });
    // 도코노마 장식: 소나무 꽃꽂이, 향로, 칼
    k.box('lacq', -21.25, -20.95, JY + .16, JY + .22, -.65, -.1, { bev: .006 }); vase(-21.1, -.38, JY + .22, 1.15); pineBranch(-21.1, -.38, JY + .56, .95, 9);
    k.lathe('brass', [[0, .05], [.05, .05], [.09, .09], [.1, .15], [.075, .2], [.08, .22], [.03, .25], [.02, .28], [0, .285]], -21.12, JY + .16, -2.1, { seg: 32 }); for (const a of [.5, 2.6, 4.7]) k.rod('brass', [-21.12 + .07 * Math.cos(a), JY + .16, -2.1 + .07 * Math.sin(a)], [-21.12 + .055 * Math.cos(a), JY + .25, -2.1 + .055 * Math.sin(a)], .012, { seg: 8 });
    // 주인 자리: 두꺼운 다다미 위 붉은 방석, 팔걸이, 칼, 촛대
    const cx = -19.2, cz = -.95; k.box('tatami', cx - .62, cx + .62, JY, JY + .09, cz - .62, cz + .62, { bev: .008, skip: '-y', uvTop: p => [(p[2] - cz + .62) / 1.24, (p[0] - cx + .62) / 1.24] }); cushion(cx, cz, JY + .09, 'red', .82); k.block(cx - .62, cz - .62, cx + .62, cz + .62);
    { const x = cx + .1, z = cz + .72; k.puff('indigo', x, z, JY + .26, .5, .2, .12, { p: 5, wr: .002 }); k.box('lacq', x - .25, x + .25, JY, JY + .02, z - .1, z + .1, { bev: .004 }); for (const s of [-.2, .2]) k.box('lacq', x + s - .012, x + s + .012, JY + .02, JY + .27, z - .05, z + .05, { bev: .004 }); k.block(x - .28, z - .12, x + .28, z + .12); }
    katana(cx - .75, cz - 1.25, JY, 1); candle(-19.9, cz - 1.75, JY, 1.0); candle(-19.9, cz + 1.75, JY, 1.0);
  });
  // 큰 툇마루와 처마
  k.with({ zone: 'E' }, () => {
    boards('floor', 'x', -21.0, -8.6, 3.27, 5.05, FL - .035, FL - .006, .2); k.box('post', -21.0, -8.6, FL - .16, FL - .035, 4.95, 5.05, { bev: .005 }); k.under(-21, -8.6, 3.2, 5.0, FL - .058, [0, 0, .1, 0]);
    const y0 = 4.38, z0 = 3.2, y1 = 3.4, z1 = 6.2, sl = z => y0 + (y1 - y0) * (z - z0) / (z1 - z0);
    for (const x of [-20.9, -18.0, -14.4, -10.8, -8.7]) { k.box('post', x - .075, x + .075, .12, sl(5) - .2, 4.9, 5.05, { bev: .01, skip: '-y+y' }); k.box('stone', x - .2, x + .2, -.05, .14, 4.78, 5.18, { bev: .03, skip: '-y' }); k.block(x - .09, 4.88, x + .09, 5.07); }
    k.box('post', -22.1, -8.4, sl(5) - .3, sl(5) - .1, 4.9, 5.05, { bev: .008, ld: .6 });
    for (let i = 0; i <= 31; i++) { const x = -22.05 + i * .44; k.prism('post', [[x - .032, sl(z0) - .09, z0], [x + .032, sl(z0) - .09, z0], [x + .032, sl(z0), z0], [x - .032, sl(z0), z0]], [[x - .032, sl(z1) - .09, z1], [x + .032, sl(z1) - .09, z1], [x + .032, sl(z1), z1], [x - .032, sl(z1), z1]], { skip: [2], ld: .3 }); }
    k.quad('eave', [[-22.3, sl(z0), z0], [-8.3, sl(z0), z0], [-8.3, sl(z1), z1], [-22.3, sl(z1), z1]], [0, -1, 0], [[0, 0], [14, 0], [14, 3.1], [0, 3.1]], { ld: .5 });
    k.box('stone', -13.2, -12.0, 0, .24, 5.15, 5.75, { bev: .05, skip: '-y' }); k.block(-23, 5.0, -8, 5.4); k.block(-21.4, 3, -20.95, 5.4); k.block(-8.7, 3, -8.2, 5.4); k.box('post', -21.0, -20.9, FL, FL + .6, 3.27, 5.0, { bev: .006 }); k.box('post', -8.7, -8.6, FL, FL + .6, 3.27, 5.0, { bev: .006 });
  });

  // =============== 대기실: 대나무 금벽화, 북쪽 은은한 빛 ===============
  k.with({ zone: 'T' }, () => {
    grid(-16.2, -9.55, 8, 6, FL); k.under(-16.3, -8.9, -9.65, -4.05, FL - .058); lowCeil(-16.2, -9.0, -9.55, -4.15, 3.35, 'z', .45);
    const N = new Wall(k, 'x', -9.6, 1, 'T', 'X'), sp = [-16.2, -14.4, -12.6, -10.8, -9.0]; frame(N, -16.2, -9.0, FL, 3.35, sp, { ranma: 'paper', pw: .13, nail: 1 }); N.block(-16.3, -8.9);
    for (let i = 0; i < 4; i++) { const a = sp[i], m = a + .9; N.shoji(a + .065, m + .015, FL + .004, KM, .02, { rows: 7, cols: 4 }); N.shoji(m - .015, a + 1.735, FL + .004, KM, -.02, { rows: 7, cols: 4 }); }
    const E = new Wall(k, 'z', -8.95, -1, 'T', 'X'), P2 = PIC('bamboo', -10.6, -3.4); frame(E, -9.55, -4.15, FL, 3.35, [-9.49, -7.75, -5.95, -4.21], { pw: .13, nail: 1 }); E.block(-9.6, -4.1);
    for (const [a, b] of [[-9.425, -7.815], [-7.685, -6.015], [-5.885, -4.275]]) { const m = (a + b) / 2; E.fusuma(a, m + .012, FL + .004, KM, .018, P2, 'plasterOut', { h: 1 }); E.fusuma(m - .012, b, FL + .004, KM, -.018, P2, 'plasterOut', { h: -1 }); }
    const W = new Wall(k, 'z', -16.25, 1, 'T', 'G'), P4 = PIC('bamboo', -3.6, -10.8); frame(W, -9.55, -4.15, FL, 3.35, [-9.49, -7.75, -5.95, -4.21], { two: true, pw: .13, nail: 1, upOut: 'plaster' }); W.block(-9.6, -7.72); W.block(-5.98, -4.1);
    for (const [a, b] of [[-9.425, -7.815], [-5.885, -4.275]]) { const m = (a + b) / 2; W.fusuma(a, m + .012, FL + .004, KM, .018, P4, 'sugi', { h: 1 }); W.fusuma(m - .012, b, FL + .004, KM, -.018, P4, 'sugi', { h: -1 }); }
    andon(-15.6, -4.7, FL, true, .82, .3); andon(-9.55, -9.0, FL, true, .82, .3); for (const x of [-14.9, -13.9]) cushion(x, -8.2, FL, 'indigo', .56); for (const x of [-11.2, -10.2]) cushion(x, -8.2, FL, 'indigo', .56);
    // 낮은 상 + 다기
    k.box('lacq', -13.2, -11.9, FL + .27, FL + .3, -8.5, -7.9, { bev: .006 }); for (const x of [-13.1, -12.0]) for (const z of [-8.42, -7.98]) k.box('lacq', x - .022, x + .022, FL, FL + .27, z - .022, z + .022, { bev: .004, skip: '-y' }); k.block(-13.2, -8.5, -11.9, -7.9); vase(-12.55, -8.2, FL + .3, .55); for (const [x, z] of [[-12.95, -8.1], [-12.15, -8.3]]) k.lathe('ceramic', [[0, 0], [.024, 0], [.036, .05], [.038, .065], [.033, .065], [.03, .02], [0, .012]], x, FL + .3, z, { seg: 20, ld: .5 });
  });

  // =============== 현관: 흙바닥 → 디딤판 → 마루 ===============
  k.with({ zone: 'G' }, () => {
    boards('floor', 'z', -19.3, -16.3, -9.55, -4.15, FL - .035, FL - .002, .2); boards('floor', 'z', -19.95, -19.3, -9.55, -4.15, .2, .25, .325, { skip: '-y' }); k.box('post', -19.33, -19.26, .02, FL - .002, -9.55, -4.15, { bev: .008, skip: '-y' }); k.box('post', -19.98, -19.93, .02, .235, -9.55, -4.15, { skip: '-y' }); k.under(-19.3, -16.2, -9.65, -4.05, FL - .058, [0, .2, .2, .05]); k.quad('voidB', [[-23.5, -.03, -9.6], [-19.2, -.03, -9.6], [-19.2, -.03, -4.1], [-23.5, -.03, -4.1]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], { ld: .03 });
    for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) { const x = -23.5 + i * .6, z = -9.55 + j * .6; k.box('doma', x + .004, x + .596, -.05, .03 + (r() - .5) * .006, z + .004, z + .596, { bev: .008, skip: '-y', ld: .7 }); } k.box('stone', -20.75, -20.1, .0, .15, -7.6, -6.1, { bev: .035, skip: '-y' });
    lowCeil(-22.5, -16.3, -9.55, -4.15, 3.35, 'x', .52); for (const x of [-20.9, -18.6]) k.box('post', x - .09, x + .09, 3.02, 3.3, -9.55, -4.15, { bev: .012, skip: '+y-z+z' });
    const side = (W) => { W.box('sugi', -22.5, -16.3, 0, FL + .95, .03, .045, { ld: .7, noEnds: 1 }); W.box('post', -22.5, -16.3, FL + .95, FL + 1.03, .02, .07, { bev: .005, noEnds: 1 }); W.box('post', -22.5, -16.3, FL + 2.0, FL + 2.12, .02, .08, { bev: .005, noEnds: 1 }); for (const s of [-22.43, -20.4, -18.35, -16.37]) W.box('post', s - .07, s + .07, 0, 3.35, -.02, .09, { bev: .008, skip: '-y+y' }); };
    const N = new Wall(k, 'x', -9.6, 1, 'G', 'X'); N.box('plaster', -22.5, -16.3, 0, 3.45, -.05, .03, { skip: '-y+y', out: 'plasterOut' }); side(N); N.block(-22.6, -16.2);
    const S = new Wall(k, 'x', -4.1, -1, 'G', 'J'); S.box('plaster', -22.5, -21.55, 0, 3.45, -.05, .0, { skip: '-y+y', out: 'plasterOut' }); S.box('plaster', -22.5, -16.3, 0, 3.45, .031, .032, { skip: '-y+y', noEnds: 1 }); side(S);
    // 서쪽 큰 문 (활짝 열림)
    const W = new Wall(k, 'z', -22.55, 1, 'G', 'X'), h = 2.45; W.box('post', -9.55, -4.15, h, h + .16, -.08, .08, { bev: .008, noEnds: 1 }); W.box('plaster', -9.55, -4.15, h + .16, 3.45, -.045, .045, { skip: '-y+y', out: 'plasterOut', noEnds: 1 }); for (const s of [-9.46, -8.3, -5.4, -4.24]) W.box('post', s - .09, s + .09, 0, h, -.09, .09, { bev: .012, skip: '-y+y' }); W.block(-9.7, -8.25); W.block(-5.45, -4.0);
    for (const [a, b] of [[-9.38, -8.38], [-5.32, -4.32]]) { W.box('plaster', a, b, 0, h, -.045, .02, { skip: '-y+y', noEnds: 1, out: 'plasterOut' }); for (const d of [.045, .075]) { for (const [s0, s1, y0, y1] of [[a, a + .05, .03, h], [b - .05, b, .03, h], [a, b, .03, .12], [a, b, h - .08, h], [a, b, 1.0, 1.06]]) W.box('sugi', s0, s1, y0, y1, d - .014, d + .014, { ld: .4 }); if (d < .06) { W.box('sugi', a, b, .1, 1.0, d - .006, d + .006, { ld: .6 }); for (let j = 1; j < 12; j++) { const s = a + (b - a) * j / 12; W.box('kumiko', s - .01, s + .01, 1.06, h - .08, d - .01, d + .01, { skip: '-y+y', ld: .3 }); } } } }
    // 들어오면 마주 보이는 가리개(쓰이타테): 소나무
    { const x = -17.35, z = -6.85, w = 1.7; screenPanel('pine', [x, z + w / 2], [x, z - w / 2], FL + .1, FL + 1.24, 0, 1, 'sugi', true); for (const s of [-1, 1]) { k.box('lacq', x - .2, x + .2, FL, FL + .07, z + s * (w / 2 - .14) - .04, z + s * (w / 2 - .14) + .04, { bev: .01 }); k.box('lacq', x - .035, x + .035, FL + .07, FL + .42, z + s * (w / 2 + .03) - .03, z + s * (w / 2 + .03) + .03, { bev: .01 }); } k.block(x - .12, z - w / 2 - .06, x + .12, z + w / 2 + .06); }
    chochin(-20.9, 2.3, -8.75); chochin(-20.9, 2.3, -4.95); for (const z of [-8.75, -4.95]) k.rod('lacq', [-20.9, 2.75, z], [-20.9, 3.05, z], .006, { seg: 6 }); andon(-16.75, -9.1, FL, true, .82, .3); andon(-16.75, -4.6, FL, true, .82, .3);
    // 창 걸이: 긴 창 다섯 자루
    { const z = -9.42; for (const y of [FL + .55, FL + 1.55]) k.box('lacq', -19.1, -17.6, y, y + .05, z - .02, z + .07, { bev: .005 }); for (let i = 0; i < 5; i++) { const x = -18.95 + i * .3; k.rod('lacq', [x, FL, z + .09], [x, FL + 2.0, z + .05], .014, { seg: 10 }); k.lathe('iron', [[.012, 0], [.02, .05], [.013, .12], [0, .26]], x, FL + 2.0, z + .05, { seg: 6 }); k.lathe('tassel', [[.015, 0], [.035, .02], [.02, .1], [.014, .11]], x, FL + 1.88, z + .05, { seg: 12 }); } k.block(-19.15, -9.6, -17.55, -9.25); }
    k.block(-23.6, -9.8, -23.3, -4); k.block(-23.6, -8.6, -22.5, -8.35); k.block(-23.6, -5.35, -22.5, -5.1);
    // 문 위 작은 차양
    k.with({ zone: 'X' }, () => { k.prism('post', [[-22.6, 2.86, -9.0], [-22.6, 2.86, -4.7], [-22.6, 2.92, -4.7], [-22.6, 2.92, -9.0]], [[-23.9, 2.5, -9.0], [-23.9, 2.5, -4.7], [-23.9, 2.56, -4.7], [-23.9, 2.56, -9.0]], { ld: .6 }); for (const z of [-8.6, -5.1]) k.box('post', -23.55, -23.42, .02, 2.56, z - .065, z + .065, { bev: .01, skip: '-y' }); });
  });

  // =============== 침소 ===============
  k.with({ zone: 'B' }, () => {
    for (let q = 0; q < 4; q++) for (let c = 0; c < 2; c++) mat1(-7.65 + c * 1.8, -5.8 + q * .9, 2, 1, FL); mat1(-4.05, -5.8, 1, 2, FL); mat1(-4.05, -4.0, 1, 2, FL); k.under(-7.75, -3.05, -5.9, -2.1, FL - .058); lowCeil(-7.65, -3.15, -5.8, -2.2, 2.95, 'x', .45);
    const N = new Wall(k, 'x', -5.85, 1, 'B', 'X'); frame(N, -7.65, -3.15, FL, 2.95, [-7.59, -5.4, -3.21], {}); N.block(-7.75, -3.05); for (const [a, b] of [[-7.53, -5.46], [-5.34, -3.27]]) { const m = (a + b) / 2; N.fusuma(a, m + .012, FL + .004, KM, .018, 'gold', 'plasterOut', { h: 1 }); N.fusuma(m - .012, b, FL + .004, KM, -.018, 'gold', 'plasterOut', { h: -1 }); }
    const W = new Wall(k, 'z', -7.7, 1, 'B', 'X'); frame(W, -5.8, -2.2, FL, 2.95, [-5.74, -4.0, -2.26], {}); W.block(-5.9, -2.1); for (const [a, b] of [[-5.68, -4.06], [-3.94, -2.32]]) { W.box('plaster', a, b, FL, KM, -.04, .03, { skip: '-y+y', noEnds: 1, out: 'plasterOut' }); W.box('post', a, b, FL, FL + .06, .03, .045, { bev: .003, noEnds: 1 }); }
    const E = new Wall(k, 'z', -3.1, -1, 'B', 'K'); frame(E, -5.8, -2.2, FL, 2.95, [-5.74, -5.06, -4.24, -2.26], { sill: 0 }); E.box('post', -5.06, -4.24, FL - .02, FL + .003, -.05, .05, { ld: .4 }); E.block(-5.9, -5.0); E.block(-4.3, -2.1); for (const [a, b] of [[-5.68, -5.12], [-4.18, -2.32]]) E.box('plaster', a, b, FL, KM, -.045, .03, { skip: '-y+y', noEnds: 1, out: 'earth' }); E.box('post', -4.18, -2.32, FL, FL + .06, .03, .045, { bev: .003, noEnds: 1 });
    // 이부자리: 두꺼운 요 두 장 + 이불 + 베개
    const fx = -5.55, fz = -4.35; k.puff('linen', fx, fz, FL, 1.12, 2.05, .13, { p: 8, wr: .008, seed: 3 }); k.puff('linen', fx + .015, fz, FL + .085, 1.08, 2.0, .11, { p: 8, wr: .01, seed: 4 }); k.puff('red', fx, fz + .42, FL + .15, 1.32, 1.35, .17, { p: 7, wr: .02, seed: 6, n: 26 }); k.puff('linen', fx, fz - .3, FL + .2, 1.28, .3, .1, { p: 5, wr: .012, seed: 8 }); k.puff('indigo', fx, fz - .78, FL + .16, .42, .2, .13, { p: 3, wr: .003 }); k.block(fx - .6, fz - 1.05, fx + .62, fz + 1.05);
    // 가을 풀 병풍 (여섯 폭, 지그재그)
    { let p = [-7.05, -5.35]; const n = 6; for (let i = 0; i < n; i++) { const q = [p[0] + .49, -5.35 - (i % 2 ? 0 : .16) + .0], a = [p[0], i % 2 ? -5.51 : -5.35]; screenPanel('autumn', a, [q[0], i % 2 ? -5.35 : -5.51], FL, FL + 1.38, i / n, (i + 1) / n, 'gold'); p = q; } k.block(-7.1, -5.55, -4.05, -5.3); }
    andon(-6.65, -4.75, FL, true, .78, .28); katana(-4.1, -4.95, FL, 1);
    // 서랍장 + 거울
    { const x0 = -7.64, x1 = -7.2, z0 = -3.75, z1 = -2.65, h = .86; k.box('post', x0, x1, FL, FL + h, z0, z1, { bev: .008, skip: '-y-x' }); for (const [a, b] of [[.05, .3], [.33, .56], [.59, .81]]) for (const [c, d] of [[z0 + .04, (z0 + z1) / 2 - .01], [(z0 + z1) / 2 + .01, z1 - .04]]) { k.box('post', x1, x1 + .014, FL + a, FL + b, c, d, { bev: .004, skip: '-x' }); const m = (c + d) / 2, y = FL + (a + b) / 2; k.box('iron', x1 + .014, x1 + .018, y - .03, y + .03, m - .07, m + .07, { bev: .001, skip: '-x' }); k.tube('iron', [[x1 + .018, y + .008, m - .045], [x1 + .04, y - .012, m - .04], [x1 + .04, y - .012, m + .04], [x1 + .018, y + .008, m + .045]], .005, .005); } for (const z of [z0, z1]) k.box('iron', x1 - .05, x1 + .003, FL + h - .06, FL + h + .003, z - .018, z + .018, { bev: .002 }); k.block(x0, z0 - .03, x1 + .05, z1 + .03); vase(-7.42, -3.45, FL + h, .8, 'clay'); k.lathe('brass', [[0, 0], [.13, 0], [.135, .008], [.13, .016], [0, .016]], -7.38, FL + h + .2, -2.95, { seg: 36, axes: [[0, 0, 1], [.94, .34, 0], [-.34, .94, 0]] }); k.box('lacq', -7.5, -7.3, FL + h, FL + h + .08, -3.1, -2.8, { bev: .006 }); }
  });

  // =============== 다실: 4첩 반, 어둑한 흙벽과 화로 ===============
  k.with({ zone: 'K' }, () => {
    const x0 = -3.05, z0 = -6.25; mat1(x0, z0, 2, 1, FL); mat1(x0 + 1.8, z0, 1, 2, FL); mat1(x0 + .9, z0 + 1.8, 2, 1, FL); mat1(x0, z0 + .9, 1, 2, FL); k.under(x0 - .1, -.25, z0 - .1, -3.45, FL - .058);
    // 가운데 반 장: 화로 자리만 비움
    { const a = x0 + .9, b = a + .9, c = z0 + .9, d = c + .9, h = .21, m = (a + b) / 2, n = (c + d) / 2, uv = p => [(p[0] - a) / .9, (p[2] - c) / 1.8 + .05]; k.box('tatami', a, b, FL - .05, FL, c, n - h, { skip: '-y', uvTop: uv }); k.box('tatami', a, b, FL - .05, FL, n + h, d, { skip: '-y', uvTop: uv }); k.box('tatami', a, m - h, FL - .05, FL, n - h, n + h, { skip: '-y', uvTop: uv }); k.box('tatami', m + h, b, FL - .05, FL, n - h, n + h, { skip: '-y', uvTop: uv });
      for (const [p, q, s, t] of [[m - h, m + h, n - h, n - h + .035], [m - h, m + h, n + h - .035, n + h], [m - h, m - h + .035, n - h, n + h], [m + h - .035, m + h, n - h, n + h]]) k.box('lacq', p, q, FL - .12, FL + .004, s, t, { bev: .003, skip: '-y' }); k.quad('ash', [[m - h, FL - .07, n - h], [m + h, FL - .07, n - h], [m + h, FL - .07, n + h], [m - h, FL - .07, n + h]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      k.lathe('iron', [[0, 0], [.08, 0], [.12, .04], [.135, .1], [.125, .16], [.08, .2], [.05, .205], [.05, .215], [.062, .22], [.02, .235], [.014, .25], [.018, .262], [0, .27]], m, FL - .035, n, { seg: 36 }); for (const s of [-1, 1]) k.tube('iron', [[m + s * .1, FL + .13, n], [m + s * .15, FL + .17, n], [m + s * .13, FL + .21, n], [m + s * .1, FL + .165, n]], .006, .006); for (let i = 0; i < 9; i++) { const t = i * .7, q = .1 + .05 * (i % 3); k.lump('ember', m + Math.cos(t) * q, FL - .06, n + Math.sin(t) * q, .022, .016, .022, { n: 8, seed: i }); }
      k.lamps.push({ p: [m, FL - .02, n + .13], r: .05, clear: .03, i: .1, c: [1, .32, .08] }); k.block(m - .23, n - .23, m + .23, n + .23); }
    lowCeil(x0, -.35, z0, -3.55, 2.45, 'x', .3);
    const N = new Wall(k, 'x', -6.3, 1, 'K', 'X'), S = new Wall(k, 'x', -3.5, -1, 'K', 'X'), E = new Wall(k, 'z', -.3, -1, 'K', 'X'), W = new Wall(k, 'z', -3.1, 1, 'K', 'X');
    const win = (Q, s0, s1, a, b, y0, y1) => { Q.box('earth', s0, a, FL, 2.55, -.05, .04, { skip: '-y+y', noEnds: 1 }); Q.box('earth', b, s1, FL, 2.55, -.05, .04, { skip: '-y+y', noEnds: 1 }); Q.box('earth', a, b, FL, y0, -.05, .04, { noEnds: 1 }); Q.box('earth', a, b, y1, 2.55, -.05, .04, { noEnds: 1 }); for (const s of [a, b]) Q.box('earth', s - .001, s + .001, y0, y1, -.05, .04, { skip: '-y+y' });
      const n = Math.round((b - a) / .08); for (let i = 1; i < n; i++) { const s = a + (b - a) * i / n; Q.k.rod('bambooS', Q.pt(s, y0, .0), Q.pt(s, y1, .0), .007, { seg: 7, ld: .4 }); } for (let i = 1; i < 5; i++) { const y = y0 + (y1 - y0) * i / 5; Q.k.rod('bambooS', Q.pt(a, y, .012), Q.pt(b, y, .012), .006, { seg: 7, ld: .4 }); } Q.paper(a, b, y0, y1, -.03); Q.block(s0, s1); };
    // 북쪽: 작은 도코노마(족자·꽃) + 창, 동쪽: 창 + 무릎걸음 문
    win(N, -3.05, -.35, -1.15, -.55, FL + .55, FL + 1.2); win(E, -6.25, -3.55, -5.1, -4.15, FL + .8, FL + 1.45); S.box('earth', -3.05, -.35, FL, 2.55, -.04, .04, { skip: '-y+y' }); S.block(-3.05, -.35); W.box('earth', -6.25, -5.85, FL, 2.55, -.04, .045, { skip: '-y+y' }); W.block(-6.25, -5.7);
    for (const [s, m] of [[-6.2, N], [-3.6, S]]) for (const x of [-3.0, -.4]) k.lathe('post', [[.05, 0], [.047, 2.0]], x, FL, s, { seg: 14, uvm: true, ld: .5 }), void m;
    E.box('sugi', -4.05, -3.66, FL + .004, FL + .68, .04, .06, { bev: .004 }); E.box('post', -4.1, -3.6, FL + .68, FL + .73, .035, .075, { bev: .003 });
    N.box('post', -2.75, -1.45, FL, FL + .09, .04, .42, { bev: .006 }); k.lathe('bark', [[.05, 0], [.044, 2.0]], -1.42, FL, -5.86, { seg: 12, uvm: true, ld: .6 }); N.box('scrollB', -2.38, -1.82, FL + .52, FL + 1.72, .041, .046, { ld: .6 }); N.pic('autumn', -2.32, -1.88, FL + .7, FL + 1.52, .0465, 1, [.60, .785, .05, .95]); for (const y of [FL + .51, FL + 1.72]) k.rod('lacq', N.pt(-2.42, y, .055), N.pt(-1.78, y, .055), .012, { seg: 10 }); vase(-1.7, -5.98, FL + .09, .7, 'clay'); k.tube('bark', [[-1.7, FL + .3, -5.98], [-1.66, FL + .45, -5.95], [-1.74, FL + .6, -5.93]], .005, .003); for (const [a, b, c] of [[-1.74, .6, -5.93], [-1.67, .5, -5.94]]) k.lump('bloom', a, FL + b, c, .026, .02, .026, { n: 8, seed: 5 }); k.block(-2.8, -6.3, -1.38, -5.82);
    // 찻그릇, 물항아리, 차선 자리
    k.lathe('clay', [[0, 0], [.045, 0], [.05, .012], [.07, .04], [.075, .08], [.068, .08], [.06, .035], [0, .02]], -1.2, FL, -4.1, { seg: 28 }); k.lathe('ceramic', [[0, 0], [.09, 0], [.1, .05], [.095, .15], [.085, .17], [.09, .18], [.02, .195], [.015, .21], [0, .215]], -.85, FL, -4.45, { seg: 28 }); k.block(-1.0, -4.6, -.7, -4.3); cushion(-2.3, -4.2, FL, 'red', .5); andon(-.65, -5.85, FL, true, .6, .22);
  });

  // =============== 바깥: 지붕, 기단, 넓힌 마당 바닥과 담 (정원은 다음에) ===============
  k.with({ zone: 'X', group: 'X' }, () => {
    const roof = (x0, x1, zs, ys, zr, yr, zn, yn, o = {}) => {   // 맞배지붕: 남쪽 처마(zs,ys) → 용마루(zr,yr) → 북쪽 처마(zn,yn). 아래로 살짝 휜 곡선
      const n = 6, sag = o.sag ?? .22, curve = (za, ya, i) => { const t = i / n; return [ya + (yr - ya) * t - sag * Math.sin(Math.PI * t) * (1 - .3 * t), za + (zr - za) * t]; };
      for (const [za, ya, sg] of [[zs, ys, 1], [zn, yn, -1]]) { let L = 0; const ch = []; for (let i = 0; i < n; i++) { const [y0, z0] = curve(za, ya, i), [y1, z1] = curve(za, ya, i + 1), l = Math.hypot(y1 - y0, z1 - z0); ch[i] = k.quad('roof', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, .4 * sg], [[0, L / 1.2], [(x1 - x0) / 1.2, L / 1.2], [(x1 - x0) / 1.2, (L + l) / 1.2], [0, (L + l) / 1.2]]); L += l; }
        for (let i = 0; i < n; i++) { const [y0, z0] = curve(za, ya, i), [y1, z1] = curve(za, ya, i + 1); k.with({ nobake: true }, () => k.quad('voidB', [[x0, y0 - .03, z0], [x1, y0 - .03, z0], [x1, y1 - .03, z1], [x0, y1 - .03, z1]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], { chart: ch[i] })); }   // 지붕 안쪽 (아래에서 하늘이 비치지 않게)
        if (sg < 0 && !o.north) continue;
        k.with({ nobake: true }, () => { const m = Math.round((x1 - x0) / .27); for (let j = 0; j <= m; j++) { const x = x0 + (x1 - x0) * j / m; for (let i = 0; i < n; i++) { const [y0, z0] = curve(za, ya, i), [y1, z1] = curve(za, ya, i + 1), R = .055, sec = (y, z) => [[x - R, y, z], [x - R * .62, y + R * .72, z], [x + R * .62, y + R * .72, z], [x + R, y, z]], A = sec(y0, z0), B = sec(y1, z1); const f = Math.min(1, Math.max(0, j / m)), st = [[f, 0], [f, 0], [f, 1], [f, 1]], O = { chart: ch[i], st }; for (let q = 0; q < 3; q++) k.quad('roof', [A[q], A[q + 1], B[q + 1], B[q]], [q - 1, 1, 0], [[0, 0], [.08, 0], [.08, .8], [0, .8]], O); if (!i) k.quad('roof', [[x - R * 1.1, y0 - R * .5, z0 + .01 * sg], [x + R * 1.1, y0 - R * .5, z0 + .01 * sg], [x + R * .8, y0 + R, z0 + .01 * sg], [x - R * .8, y0 + R, z0 + .01 * sg]], [0, 0, sg], [[0, 0], [.1, 0], [.1, .1], [0, .1]], { chart: ch[0], st: [[f, 0], [f, 0], [f, .1], [f, .1]] }); } } });
        k.box('roof', x0, x1, ya - .14, ya + .005, za - .03 * sg, za, { bev: .01 }); }
      k.box('roof', x0 - .05, x1 + .05, yr - .05, yr + .22, zr - .14, zr + .14, { bev: .03 }); k.box('roof', x0 - .1, x1 + .1, yr + .22, yr + .31, zr - .1, zr + .1, { bev: .04 }); for (const x of [x0 - .08, x1 + .08]) k.box('roof', x - .06, x + .06, yr - .15, yr + .52, zr - .2, zr + .2, { bev: .05 });
      if (o.gable) { const [x, za, zb, y0] = o.gable, sg = x > (x0 + x1) / 2 ? 1 : -1;   // 옆 삼각 벽: 벽 선(za..zb) 안에서만, 지붕 곡선을 따라
        const yAt = z => { const [ze, ye] = z > zr ? [zs, ys] : [zn, yn], t = (z - ze) / (zr - ze); return ye + (yr - ye) * t - sag * Math.sin(Math.PI * t) * (1 - .3 * t) - .04; }, N = 10;
        for (let q = 0; q < 2; q++) for (let i = 0; i < N; i++) { const a = q ? zr + (zb - zr) * i / N : za + (zr - za) * i / N, b = q ? zr + (zb - zr) * (i + 1) / N : za + (zr - za) * (i + 1) / N, f = z => [z, -yAt(z)]; k.quad('plasterOut', [[x, y0, a], [x, y0, b], [x, yAt(b), b], [x, yAt(a), a]], [sg, 0, 0], [[a, -y0], [b, -y0], f(b), f(a)]); }
        k.box('post', x + sg * .001, x + sg * .06, y0 - .02, y0 + .12, zb, za, { bev: .008 }); k.box('post', x + sg * .001, x + sg * .05, y0 + .12, yAt(zr) - .02, zr - .08, zr + .08, { bev: .008, skip: '-y' }); }
    };
    roof(-22.45, -8.25, 6.28, 3.52, -.45, 7.5, -4.7, 5.35, { gable: [-8.86, 3.24, -4.1, 4.1] }); roof(-23.3, -8.35, -3.7, 5.2, -6.9, 6.5, -10.4, 3.6, { sag: .15 });
    roof(-8.9, -3.45, .85, 2.86, -3.4, 5.0, -6.9, 3.25, { sag: .15 }); roof(-3.6, 3.6, 4.86, 3.06, -.5, 5.75, -4.2, 3.9, { gable: [-2.84, 2.3, -3.1, 3.02] });
    k.quad('eave', [[-8.9, 2.98, -.06], [-3.45, 2.98, -.06], [-3.45, 2.7, .82], [-8.9, 2.7, .82]], [0, -1, 0], [[0, 0], [5.5, 0], [5.5, .9], [0, .9]]); for (let i = 0; i < 13; i++) { const x = -8.7 + i * .42; k.prism('post', [[x - .025, 2.9, -.06], [x + .025, 2.9, -.06], [x + .025, 2.98, -.06], [x - .025, 2.98, -.06]], [[x - .025, 2.62, .82], [x + .025, 2.62, .82], [x + .025, 2.7, .82], [x - .025, 2.7, .82]], { skip: [2] }); }
    { const f = z => 3.3 - .52 * (z - 2.25) / 2.5 + .003; k.quad('eave', [[-3.4, f(2.25), 2.25], [3.4, f(2.25), 2.25], [3.4, f(4.74), 4.74], [-3.4, f(4.74), 4.74]], [0, -1, 0], [[0, 0], [6.8, 0], [6.8, 2.5], [0, 2.5]]); }
    k.shell(-3.4, 0, 2.6, 3.0, -6.6, -3.3); k.shell(-8.9, -3.0, 3.05, 3.12, -6.2, -.02);
    // 서재 서쪽·복도 아래, 대광간 아래 벽
    k.box('plasterOut', -8.9, -2.85, .0, FL - .03, -.1, -.06, { skip: '-y-z' }); k.box('plasterOut', -2.86, -2.76, 0, FL, -.05, 2.3, { skip: '-y+x' }); k.box('plasterOut', -21.0, -8.6, .0, FL - .16, 4.7, 4.74, { skip: '-y-z' }); k.box('plasterOut', -8.98, -8.9, 0, FL + .1, -.1, 3.3, { skip: '-y-x' });
    k.box('plasterOut', -21.75, -21.65, 0, 5.2, -4.05, 3.2, { skip: '-y' }); k.box('plasterOut', -21.7, -20.7, 0, 4.6, 3.16, 3.24, { skip: '-y' });
    // 땅·담
    k.box('gravel', -34, -14, -.1, 0, 3.6, 13, { skip: '-y', ld: .5 }); k.box('gravel', -34, -22.6, -.1, -.005, -26, 3.6, { skip: '-y', ld: .5 }); k.box('moss', -34, -14, -.1, -.01, 13, 24, { skip: '-y', ld: .3 });
    k.box('plasterOut', -30.4, -14, 0, 1.6, 10, 10.4, { skip: '-y+x' }); k.box('roof', -30.6, -14.12, 1.6, 1.8, 9.75, 10.65, { bev: .05 }); k.box('plasterOut', -30.4, -30, 0, 1.6, -26, 10, { skip: '-y' }); k.box('roof', -30.65, -29.75, 1.6, 1.8, -26, 10.65, { bev: .05 });
    // 임시 나무·바위 (정원 단계에서 제대로)
    const tree = (x, z, h, sd) => { const q = rng(sd); k.tube('bark', [[x, 0, z], [x + .12, h * .35, z], [x - .1, h * .65, z + .1], [x + .05, h, z]], .12, .05); for (let i = 0; i < 5; i++) { const a = q() * 6.28, d = i ? .5 + q() * .7 : 0; k.lump('leaves', x + Math.cos(a) * d, h * (1 - .1 * i), z + Math.sin(a) * d, .75 + q() * .5, .3 + q() * .12, .7 + q() * .45, { amp: .25, seed: sd + i, n: 20 }); } };
    tree(-17.6, 8.2, 3.0, 3); tree(-10.6, 8.6, 3.4, 13); tree(-24.8, 6.8, 3.2, 23); tree(-27.4, -9.6, 3.4, 33); tree(-27.8, -2.6, 3.0, 43); for (const [x, z, s] of [[-15.4, 8.3, .7], [-14.6, 8.7, .42], [-20.4, 8.6, .5], [-26.6, -4.6, .5], [-26.9, -9.0, .4]]) k.lump('stone', x, .05, z, s, s * .75, s * .8, { amp: .28, seed: Math.round(-x * 10), floor: -.05 });
    for (let i = 0; i < 4; i++) k.lump('stone', -24.3 - i * .95, -.02, -6.9 + (i % 2 ? .2 : -.15), .4, .07, .34, { amp: .12, seed: 90 + i, floor: -.05 });
  });
  void noise3;
  k.pack(LM); return k;
}
