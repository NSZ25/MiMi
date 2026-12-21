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
const GROUPS = ['Near', 'Paper', 'Far', 'Shell'], names = [], tris = [];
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
    // 족자 앞 검은 세로 막대는 페이지에서 빼므로 굽기에서도 뺌 (그림자가 남지 않게)
    if (o.material.name === 'black') { const cx = (vs[0][0] + vs[1][0] + vs[2][0]) / 3, cz = (vs[0][2] + vs[1][2] + vs[2][2]) / 3, cy = (vs[0][1] + vs[1][1] + vs[2][1]) / 3;
      if (Math.abs(cx + 1.8) < 0.03 && cz > -2.99 && cz < -2.93 && cy > 0.6 && cy < 1.3) continue; }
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
box('post', X0 - 0.7, X0 - 0.25, FL - 0.3, CEIL + 0.3, Z0 - 1.0, Z0 - 0.3);
// ---- 쓰기 ----
const B = Buffer.alloc(4 + tris.length * (8 + 3 * 40)); let o = 0;
B.writeInt32LE(tris.length, o); o += 4;
for (const [g, m, vs] of tris) { B.writeInt32LE(g, o); B.writeInt32LE(m, o + 4); o += 8; for (const v of vs) for (const x of v) { B.writeFloatLE(x, o); o += 4; } }
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'geo.bin'), B); fs.writeFileSync(path.join(out, 'names.json'), JSON.stringify(names));
const cnt = [0, 0, 0, 0]; for (const t of tris) cnt[t[0]]++;
console.log('tris', tris.length, GROUPS.map((g, i) => g + ' ' + cnt[i]).join(', '), 'mats', names.length);
