// 크롬을 한 번만 띄워서 여러 자리를 연달아 찍음 (먼저 check/serve.mjs 를 띄워 둘 것)
// 실행: node check/shots.mjs <출력 폴더> "이름:x,z,방향,위아래" ... [--q=주소뒤] [--port=8123] [--size=1280x590] [--eval=자바스크립트]
import { spawn } from 'child_process'; import fs from 'fs';
const A = process.argv.slice(2), opt = k => (A.find(a => a.startsWith('--' + k + '=')) || '').split('=').slice(1).join('='), out = A[0], poses = A.slice(1).filter(a => !a.startsWith('--'));
const [W, H] = (opt('size') || '1280x590').split('x').map(Number), port = 9333 + (process.pid % 500);
const ch = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--remote-debugging-port=' + port, '--user-data-dir=/tmp/chr' + port, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = t => new Promise(r => setTimeout(r, t)); let ws, id = 0; const wait = new Map(), logs = [];
for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), p = l.find(x => x.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch { } await sleep(250); }
await new Promise(r => ws.onopen = r);
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.args.map(a => a.value || a.description).join(' ').slice(0, 900)); else if (m.method === 'Runtime.exceptionThrown') logs.push('예외: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 700)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) logs.push('eval: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result.result && r.result.result.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const t0 = Date.now(); await send('Page.navigate', { url: `http://localhost:${opt('port') || 8123}/?still&${opt('q')}` });
let ok = false; for (let i = 0; i < 480 && !ok; i++) { await sleep(500); ok = await ev('!!window.__bk'); if (await ev("document.getElementById('msg')&&document.getElementById('msg').dataset.err")) { logs.push(await ev("document.getElementById('msg').textContent")); break; } }
console.log('준비', ok, ((Date.now() - t0) / 1000).toFixed(1) + 's');
if (ok) { for (const p of poses) { const [n, v] = p.split(':'); const [x, z, yaw, pitch] = v.split(',').map(Number); await ev(`__bk.pose(${x},${z},${yaw},${pitch});__bk.settle();__bk.render();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log(n); } if (opt('eval')) console.log(JSON.stringify(await ev(opt('eval')))); console.log(JSON.stringify(await ev('__bk.stats()'))); }
if (logs.length) console.log('로그:\n' + [...new Set(logs)].slice(0, 12).join('\n')); ws.close(); ch.kill(); process.exit(0);
