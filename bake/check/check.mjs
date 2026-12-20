// bake/index.html 을 브라우저 없이 노드 + headless-gl(WebGL1) + three r162 로 그려서 시험 장면마다 PNG 로 저장
// 실행: xvfb-run -a node check.mjs <bake 폴더> <출력 폴더> [가로] [세로] [장면 JSON]
// 블룸, 아이폰 속도는 여기서 알 수 없어 (소프트웨어 그래픽이라서)
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const createGL = require('gl'); const { PNG } = require('pngjs');
const BAKE = process.argv[2]; const OUTDIR = process.argv[3]; const W = +process.argv[4] || 540, Hh = +process.argv[5] || 960;
const POSES = process.argv[6] ? JSON.parse(process.argv[6]) : JSON.parse(fs.readFileSync(new URL('./scenes.json', import.meta.url), 'utf8'));
const PNGDIR = '/tmp/harness_png';
const gl = createGL(W, Hh, { preserveDrawingBuffer: true, antialias: false });
const el = () => ({ style: {}, dataset: {}, textContent: '', firstElementChild: { style: {} }, prepend() {}, addEventListener() {}, setPointerCapture() {}, getContext() { return null; } });
const els = {};
const canvas = { width: W, height: Hh, style: {}, addEventListener() {}, removeEventListener() {}, setPointerCapture() {}, getContext: () => gl, clientWidth: W, clientHeight: Hh };
globalThis.window = globalThis; globalThis.self = globalThis;
globalThis.document = { getElementById: id => els[id] || (els[id] = el()), querySelector: () => el(), createElement: t => t === 'canvas' ? el() : el(), addEventListener() {}, createElementNS: () => el() };
globalThis.matchMedia = () => ({ matches: false }); globalThis.devicePixelRatio = 1; globalThis.innerWidth = W; globalThis.innerHeight = Hh;
globalThis.addEventListener = () => {}; globalThis.requestAnimationFrame = () => {}; globalThis.visualViewport = null;
const HERE = path.dirname(new URL(import.meta.url).pathname);
const THREE = await import(HERE + '/node_modules/three/build/three.module.js');
const { GLTFLoader } = await import(HERE + '/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import(HERE + '/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
const clean = u => u.split('?')[0];
globalThis.__BK_HARNESS = {
  canvas, gl, w: W, h: Hh,
  async loadJSON(u) { return JSON.parse(fs.readFileSync(path.join(BAKE, clean(u)), 'utf8')); },
  async loadTex(u) {
    const f = path.join(PNGDIR, clean(u).replace(/[\/]/g, '__') + '.png');
    const png = PNG.sync.read(fs.readFileSync(f));
    const t = new THREE.DataTexture(new Uint8Array(png.data), png.width, png.height, THREE.RGBAFormat);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  },
  async loadGLB(u) {
    const buf = fs.readFileSync(path.join(BAKE, clean(u)));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); await MeshoptDecoder.ready;
    return await new Promise((res, rej) => l.parse(ab, '', res, rej));
  }
};
// 페이지의 모듈 스크립트를 꺼내서 실행
const html = fs.readFileSync(path.join(BAKE, 'index.html'), 'utf8');
let code = html.split('<script type="module">')[1].split('</script>')[0];
code = code.replace(/^import .*$/gm, '')
  .replace('main().catch(fail);', 'await main();');
const pre = `const THREE = globalThis.__T; const GLTFLoader = globalThis.__G; const MeshoptDecoder = globalThis.__M; const EffectComposer=null, RenderPass=null, UnrealBloomPass=null, OutputPass=null, FXAAPass=null;\n`;
globalThis.__T = THREE; globalThis.__G = GLTFLoader; globalThis.__M = MeshoptDecoder;
const tmp = '/tmp/bk_page.mjs'; fs.writeFileSync(tmp, pre + code);
const origErr = console.error; console.error = (...a) => { origErr(...a); };
await import(tmp + '?t=' + Date.now());
const bk = globalThis.__bk;
console.log(JSON.stringify(bk.stats()));
for (const [name, [x, z, yaw, pitch]] of Object.entries(POSES)) {
  bk.pose(x, z, yaw, pitch); if (bk.settle) bk.settle(); bk.render();
  const px = new Uint8Array(W * Hh * 4); gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const png = new PNG({ width: W, height: Hh });
  for (let y = 0; y < Hh; y++) for (let x2 = 0; x2 < W * 4; x2++) png.data[y * W * 4 + x2] = px[(Hh - 1 - y) * W * 4 + x2];
  fs.writeFileSync(path.join(OUTDIR, `three_${name}.png`), PNG.sync.write(png));
  console.log('wrote', name);
}
fs.writeFileSync(path.join(OUTDIR, 'stats.json'), JSON.stringify(bk.stats()));
process.exit(0);
