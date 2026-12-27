/* 一页图：评委 10 秒看懂「3 种机制 × 5 章 × 50 关」。
 * 用本机截图拼版，Edge 无头渲染后直接截 1600×1200 的图，不依赖设计软件。
 * 用法：node tools/onepager.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const tmp = path.join(root, '.tmp');
fs.mkdirSync(tmp, { recursive: true });
const shots = path.join(root, '提交材料', '截图');
const pick = (n) => pathToFileURL(path.join(shots, n)).href;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 1600px; height: 1200px; background: #0d0d12; color: #e8e0d0;
         font-family: "Source Han Serif SC", "Songti SC", "SimSun", serif; padding: 56px 64px; }
  .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid #3a332a; padding-bottom: 22px; }
  h1 { font-size: 64px; letter-spacing: 10px; font-weight: 600; }
  .sub { font-size: 22px; color: #a89678; letter-spacing: 2px; text-align: right; line-height: 1.7; }
  .lead { margin: 30px 0 34px; font-size: 30px; line-height: 1.6; color: #d8cdb6; }
  .lead b { color: #e0b96a; font-weight: 600; }
  .cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 30px; }
  .col { background: #14141b; border: 1px solid #2b2a36; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
  .col img { width: 100%; height: 430px; object-fit: cover; object-position: top center; display: block; }
  .body { padding: 22px 24px 26px; }
  .k { font-size: 15px; letter-spacing: 3px; color: #8f7a52; }
  .t { font-size: 32px; margin: 8px 0 10px; letter-spacing: 2px; }
  .d { font-size: 19px; line-height: 1.65; color: #b8ab93; }
  .foot { margin-top: 40px; display: flex; gap: 18px; }
  .chip { border: 1px solid #3a332a; border-radius: 999px; padding: 12px 26px; font-size: 20px; color: #cfc2a8; letter-spacing: 1px; }
  .chip b { color: #e0b96a; font-weight: 600; }
</style></head>
<body>
  <div class="top">
    <h1>拾光旅馆</h1>
    <div class="sub">夜班经理 · 5 段住客故事 · 手机竖屏<br>乐信圣文 AI Native 休闲游戏创作大赛</div>
  </div>
  <p class="lead">一间老旅馆，五个夜晚。每关 <b>15~50 秒</b>，三种机制轮着来——<b>装得下、做得对、按得准</b>。</p>
  <div class="cols">
    <div class="col">
      <img src="${pick('05_装箱关_拖拽.png')}">
      <div class="body"><div class="k">机制 一</div><div class="t">装箱 · 装得下</div>
      <div class="d">单指拖拽 + 旋转，把物件塞进窄柜。第 4 章开始用「件数」加压：五件板，先摆哪件是唯一的。</div></div>
    </div>
    <div class="col">
      <img src="${pick('03_顺序关_规矩卡.png')}">
      <div class="body"><div class="k">机制 二</div><div class="t">顺序 · 做得对</div>
      <div class="d">照着规矩一步步做，点错会提醒「先后反了」。没有一行台词在解释规则——规矩本身就在讲故事。</div></div>
    </div>
    <div class="col">
      <img src="${pick('06_时机关_轨道.png')}">
      <div class="body"><div class="k">机制 三</div><div class="t">时机 · 按得准</div>
      <div class="d">指针扫进亮区那一下按下去。第 5 章三段式：先摆稳、再按准、最后交代一句。</div></div>
    </div>
  </div>
  <div class="foot">
    <div class="chip"><b>5 章 × 10 关 = 50 关</b></div>
    <div class="chip">每关 <b>30 秒</b>左右</div>
    <div class="chip">自动存档 · 隔天回来点「前情」就接上</div>
    <div class="chip">真机内测 <b>3 轮</b>，改动都记在迭代文档里</div>
  </div>
</body></html>`;

const page = path.join(tmp, 'onepager.html');
fs.writeFileSync(page, html, 'utf8');

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
if (!edge) { console.error('找不到 Edge'); process.exit(1); }

const profile = path.join(tmp, 'edge-onepager');
const port = 9336;
const child = spawn(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  '--user-data-dir=' + profile, '--remote-debugging-port=' + String(port), '--window-size=1600,1200', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 40; i++) {
  try { const l = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch (e) {}
  await sleep(250);
}
if (!target) { console.error('Edge 没起来'); process.exit(1); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pend = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });

await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
await send('Page.enable');
await send('Page.navigate', { url: pathToFileURL(page).href });
await sleep(1200);
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
const out = path.join(root, '提交材料', '一页图_玩法一览.png');
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('OK  一页图 →', out, Math.round(fs.statSync(out).size / 1024) + ' KB');
ws.close(); child.kill();
await sleep(800);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); } catch (e) {}
