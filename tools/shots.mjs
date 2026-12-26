/* 截图机：用 Edge headless 按 390×844（iPhone 竖屏逻辑尺寸）截 6 张图，
 * 存到 提交材料/截图/。用途：平台展示、文档插图、README。
 * 用法：先 node tools/serve.mjs，再 node tools/shots.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const tmp = path.join(root, '.tmp');
const outDir = path.join(root, '提交材料', '截图');
fs.mkdirSync(outDir, { recursive: true });
const profile = path.join(tmp, 'edge-shots');

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
if (!edge) { console.error('找不到 Edge'); process.exit(1); }

const child = spawn(edge, [
  '--headless=new', '--no-first-run', '--disable-gpu', '--hide-scrollbars',
  '--user-data-dir=' + profile, '--remote-debugging-port=9336',
  '--window-size=390,844', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 40 && !page; i++) {
  try { page = (await (await fetch('http://127.0.0.1:9336/json/list')).json()).find((t) => t.type === 'page'); } catch (e) { /* 未起 */ }
  if (!page) await sleep(250);
}
if (!page) { console.error('Edge 没起来'); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true })).result?.result?.value;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: 'http://127.0.0.1:8080/' });
await sleep(1200);
await ev("localStorage.setItem('shiguang.save.v1', JSON.stringify({version:1,unlocked:50,cleared:['1-1','1-2','1-3'],cards:['ch1-memory'],best:{}}))");
await send('Page.reload');
await sleep(1400);

async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(outDir, name + '.png');
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  console.log('shot  ' + file);
}

await shot('01_主界面_继续');

await ev("Array.from(document.querySelectorAll('.main-screen button')).find(b=>b.textContent==='选关').click()");
await sleep(500);
await shot('02_选关_五章前情');

await ev("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-3').click()");
await sleep(600);
await shot('03_顺序关_规矩卡');

await ev("Array.from(document.querySelectorAll('.level-head button')).find(b=>b.textContent==='前情').click()");
await sleep(400);
await shot('04_前情面板');
await ev("document.querySelector('.recap-mask').click()");
await sleep(300);

// 装箱关 1-2
await ev("Array.from(document.querySelectorAll('.level-head button')).find(b=>b.textContent==='‹ 选关').click()");
await sleep(400);
await ev("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-2').click()");
await sleep(600);
await shot('05_装箱关_拖拽');

// 时机关 1-4
await ev("Array.from(document.querySelectorAll('.level-head button')).find(b=>b.textContent==='‹ 选关').click()");
await sleep(400);
await ev("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-4').click()");
await sleep(600);
await shot('06_时机关_轨道');

ws.close();
child.kill();
await sleep(800);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); } catch (e) { /* Edge 偶占目录 */ }
console.log('\nSHOTS OK');
