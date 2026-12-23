// room.glb 에서 굽기용 모양(geo.bin)을 꺼냄 — 블렌더 없이 다시 구울 수 있게
// Shell(빛만 막는 덩어리: 마루 밑, 다락, 지붕 속)은 glb 에 없어서 build.py 와 같은 상자를 여기서 다시 만듦
// 실행: node baker/glb_geo.mjs <room.glb> <출력 폴더> <three 폴더>
// 출력: geo.bin (baker.cpp 형식), names.json (재질 이름 순서) → 그다음 python baker/geo_mats.py 로 geo.json
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const [glbPath, out, threeDir] = process.argv.slice(2);
const THREE = await import(pathToFileURL(path.join(threeDir, 'build/three.module.js')));
const { GLTFLoader } = await import(pathToFileURL(path.join(threeDir, 'examples/jsm/loaders/GLTFLoader.js')));
const { MeshoptDecoder } = await import(pathToFileURL(path.join(threeDir, 'examples/jsm/libs/meshopt_decoder.module.js')));
const buf = fs.readFileSync(glbPath); const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
const gltf = await new Promise((res, rej) => l.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
gltf.scene.updateMatrixWorld(true);
const { buildMansion, editRoom } = await import(pathToFileURL(path.join(path.dirname(new URL(import.meta.url).pathname), '../mansion/mansion.js')));
editRoom(gltf.scene);
const GROUPS = ['Near', 'Paper', 'Far', 'Shell', 'M', 'MP', 'X'], names = [], tris = [];
const mid = n => { let i = names.indexOf(n); if (i < 0) { names.push(n); i = names.length - 1; } return i; };
gltf.scene.traverse(o => {
  if (!o.isMesh) return;
  let g = -1; for (let p = o; p; p = p.parent) { const i = GROUPS.indexOf(p.name); if (i >= 0) { g = i; break; } }
  if (g < 0) return;
  const m = mid(o.material.name), G = o.geometry, P = G.attributes.position, N = G.attributes.normal, L = G.attributes.uv1, I = G.index;
  const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), v = new THREE.Vector3(), n = new THREE.Vector3();
  const cnt = I ? I.count : P.count;
  for (let t = 0; t < cnt; t += 3) {
    const vs = [];
    for (let k = 0; k < 3; k++) { const i = I ? I.getX(t + k) : t + k;
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      vs.push([v.x, v.y, v.z, n.x, n.y, n.z, L ? L.getX(i) : 0, L ? 1 - L.getY(i) : 0, 0, 0]); }   // 라이트맵 v 는 블렌더 기준(위아래 반대)
    tris.push([g, m, vs]);
  }
});
// ---- Shell (build.py 와 같은 치수) ----
const FL = 0.45, KM = FL + 1.8, CEIL = FL + 2.6, X0 = -2.7, X1 = 2.7, Z0 = -2.25, Z1 = 2.25, D = -3.0;
const EAVE_Z = Z1 + 2.5, EAVE_Y = 2.78, y_wall = CEIL + 0.25, slope = z => y_wall + (EAVE_Y - y_wall) * (z - Z1) / (EAVE_Z - Z1);
function quad(m, pts) {   // 양면처럼 다룸(굽기는 뒷면도 맞음)
  const a = new THREE.Vector3(...pts[0]), b = new THREE.Vector3(...pts[1]), c = new THREE.Vector3(...pts[2]);
  const nn = b.clone().sub(a).cross(c.clone().sub(a)).normalize().toArray();
  const V = p => [...p, ...nn, 0, 0, 0, 0];
  tris.push([3, mid(m), [V(pts[0]), V(pts[1]), V(pts[2])]]); tris.push([3, mid(m), [V(pts[0]), V(pts[2]), V(pts[3])]]);
}
function box(m, x0, x1, y0, y1, z0, z1, skip = []) {
  const F = { '-x': [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], '+x': [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
    '-y': [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], '+y': [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]],
    '-z': [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], '+z': [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] };
  for (const [k, q] of Object.entries(F)) if (!skip.includes(k)) quad(m, q);
}
box('post', X0 - 0.1, X1 + 0.1, FL - 0.3, FL - 0.05, Z0 - 0.85, Z1 + 0.05, ['-y']);
box('post', X0 - 0.2, X1 + 0.2, CEIL + 0.015, CEIL + 0.06, Z0 - 0.9, Z1 + 0.1);
box('post', X0 - 0.1, 1.0, CEIL + 0.01, CEIL + 0.04, D - 0.1, Z0);
quad('roof', [[X0 - 0.7, slope(Z1) + 0.25, Z1], [X1 + 0.7, slope(Z1) + 0.25, Z1], [X1 + 0.7, slope(EAVE_Z) + 0.25, EAVE_Z], [X0 - 0.7, slope(EAVE_Z) + 0.25, EAVE_Z]]);
box('roof', X0 - 0.7, X1 + 0.7, CEIL + 0.06, CEIL + 1.2, Z0 - 1.0, Z1 + 0.05, ['-y']);
// ---- 7판: 저택 (mansion/mansion.js 가 지은 모양 그대로) ----
const K = buildMansion();
for (const q of K.meshes.values()) {
  if (q.nobake) continue; const g = { M: 4, MP: 5, X: 6, S: 3 }[q.group], m = mid(q.mat);
  for (let t = 0; t < q.idx.length; t += 3) tris.push([g, m, [0, 1, 2].map(k => { const i = q.idx[t + k]; return [q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2], q.nrm[i * 3], q.nrm[i * 3 + 1], q.nrm[i * 3 + 2], q.uv1[i * 2], 1 - q.uv1[i * 2 + 1], 0, 0]; })]);
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'lamps.txt'), K.lamps.map(l => [...l.p, l.r, l.clear, l.i, ...l.c].join(' ')).join('\n') + '\n');
console.log('빛 그림 자리 %', K.use, '조각', K.charts.length, 'hash', K.hash);
// ---- 쓰기 ----
const B = Buffer.alloc(4 + tris.length * (8 + 3 * 40)); let o = 0;
B.writeInt32LE(tris.length, o); o += 4;
for (const [g, m, vs] of tris) { B.writeInt32LE(g, o); B.writeInt32LE(m, o + 4); o += 8; for (const v of vs) for (const x of v) { B.writeFloatLE(x, o); o += 4; } }
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'geo.bin'), B); fs.writeFileSync(path.join(out, 'names.json'), JSON.stringify(names));
const cnt = [0, 0, 0, 0, 0, 0, 0]; for (const t of tris) cnt[t[0]]++;
console.log('tris', tris.length, GROUPS.map((g, i) => g + ' ' + cnt[i]).join(', '), 'mats', names.length);
