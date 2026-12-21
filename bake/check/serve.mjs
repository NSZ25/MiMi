import http from 'http'; import fs from 'fs'; import path from 'path';
// 확인용 작은 서버: bake 폴더를 보여 주고, three.js 는 내려받아 둔 폴더에서 (CDN 주소를 바꿔 끼움)
// 실행: node check/serve.mjs <bake 폴더> <포트> <three 폴더>
const root=process.argv[2], three=process.argv[4]||'/home/claude/ext/three';
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary','.wasm':'application/wasm','.bin':'application/octet-stream'};
http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);let f=u.startsWith('/three/')?path.join(three,u.slice(7)):path.join(root,u.endsWith('/')?u+'index.html':u);
fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);r.end();return;}
 if(f.endsWith('.html')) d=Buffer.from(d.toString().replaceAll('https://cdn.jsdelivr.net/npm/three@0.187.0/','/three/'));
 r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});r.end(d);});}).listen(+process.argv[3]||8123);
