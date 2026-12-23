// paint7.html 의 그림을 크롬으로 그려서 tex/v7 에 저장. 실행: node src/paint7.mjs [이름 ...]
import { execFileSync } from 'child_process'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../tex/v7'); fs.mkdirSync(out, { recursive: true });
const all = ['pine', 'pineLong', 'bamboo', 'autumn', 'coffer', 'leafGold'], names = process.argv.length > 2 ? process.argv.slice(2) : all;
for (const n of names) {
  const dom = execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--virtual-time-budget=60000', '--dump-dom', 'file://' + path.join(here, 'paint7.html') + '?p=' + n], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  for (const [id, suf] of [['a', ''], ['b', '_mr']]) { const m = new RegExp('<pre id="' + id + '">data:image/jpeg;base64,([^<]+)<').exec(dom); if (!m) throw new Error('그림 없음 ' + n); const f = path.join(out, n + suf + '.jpg'); fs.writeFileSync(f, Buffer.from(m[1], 'base64')); console.log(n + suf, fs.statSync(f).size >> 10, 'KB'); }
}
