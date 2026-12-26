/* UI 回归（零依赖）：用 Edge headless + CDP 真的点一遍页面。
 * 只验"页面能不能挂起来、按钮点得动、面板出得来"——机制逻辑归 smoke.mjs / independent_check.mjs。
 * 用法：先 node tools/serve.mjs，再 node tools/ui-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = path.resolve(here, '..', '.tmp');
fs.mkdirSync(tmp, { recursive: true });
const profile = path.join(tmp, 'edge-prof');
const port = 9334;
const url = 'http://127.0.0.1:8080/';

const edgePaths = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const edge = edgePaths.find((p) => fs.existsSync(p));
if (!edge) { console.error('找不到 Edge'); process.exit(1); }

const child = spawn(edge, [
  '--headless=new', '--no-first-run', '--disable-gpu', '--hide-scrollbars',
  '--user-data-dir=' + profile, '--remote-debugging-port=' + String(port),
  '--window-size=390,844', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch (e) { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('Edge 没起来');
}

const page = await targets();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let seq = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
  }
};
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((res) => { pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
}
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
}
const fails = [];
function check(name, ok, extra = '') {
  console.log((ok ? 'OK  ' : 'FAIL') + '  ' + name + (extra ? ' | ' + extra : ''));
  if (!ok) fails.push(name);
}

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1500);
// 先种一份"玩到第 2 章"的存档，才能进 1-3、看到最近三关的前情句
await evalJs("localStorage.setItem('shiguang.save.v1', JSON.stringify({version:1,unlocked:50,cleared:['1-1','1-2'],cards:[],best:{}}))");
await send('Page.reload');
await sleep(1500);

const booted = await evalJs("!!document.querySelector('.main-screen')");
check('主界面挂载', booted === true);

check('主界面无启动报错', errors.length === 0, errors.slice(0, 2).join(' / '));

// 进选关
await evalJs("Array.from(document.querySelectorAll('.main-screen button')).find(b=>b.textContent==='选关').click()");
await sleep(400);
check('选关页', (await evalJs("!!document.querySelector('.select-screen')")) === true);
const recapCount = await evalJs("document.querySelectorAll('.chapter-recap').length");
const headCount = await evalJs("document.querySelectorAll('.chapter-head').length");
const regCount = await evalJs("SG.Chapters.list.length");
check('五章前情都在', recapCount === 5, 'recap=' + recapCount + ' head=' + headCount + ' reg=' + regCount);

// 进 1-3（顺序关）
await evalJs("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-3').click()");
await sleep(500);
check('关卡页', (await evalJs("!!document.querySelector('.level-screen')")) === true);
const ruleText = await evalJs("(document.querySelector('.seq-rule')||{}).textContent || ''");
check('规矩卡常驻', ruleText.startsWith('规矩：'), ruleText.slice(0, 30));

// 前情面板
await evalJs("Array.from(document.querySelectorAll('.level-head button')).find(b=>b.textContent==='前情').click()");
await sleep(300);
check('前情面板打开', (await evalJs("!!document.querySelector('.recap-sheet')")) === true);
check('前情面板有正文', ((await evalJs("(document.querySelector('.recap-text')||{}).textContent || ''")).length) > 10);
await evalJs("document.querySelector('.recap-mask').click()");
await sleep(200);
check('前情面板可关', (await evalJs("!document.querySelector('.recap-mask')")) === true);

// 点错一次 → 规矩卡闪 + 提示改口径
const ruleText2 = await evalJs("(document.querySelector('.seq-rule')||{}).textContent || ''");
const tokens2 = ruleText2.replace(/^规矩：/, '').replace(/（.*?）/g, '').split('→').map((t) => t.trim()).filter(Boolean);
await evalJs('(function(){const k=' + JSON.stringify(tokens2[0] || '') + ';const b=Array.from(document.querySelectorAll(".step:not(:disabled):not(.done)")).find(x=>!x.textContent.includes(k));if(b)b.click();return !!b})()');
await sleep(200);
const hint = await evalJs("(document.querySelector('.hint')||{}).textContent || ''");
check('错点提示指向"先后"', /先后/.test(hint), hint.slice(0, 40));

// 按规矩走完 → 通关页
// 按规矩卡的顺序点：招牌 → 前台 → 大堂（避开陷阱那盏走廊壁灯）
const ruleNow = await evalJs("(document.querySelector('.seq-rule')||{}).textContent || ''");
const tokens = ruleNow.replace(/^规矩：/, '').replace(/（.*?）/g, '').split('→').map((t) => t.trim()).filter(Boolean);
for (const tk of tokens) {
  await evalJs('(function(){const k=' + JSON.stringify(tk) + ';const b=Array.from(document.querySelectorAll(".step:not(.done):not(:disabled)")).find(x=>x.textContent.includes(k));if(b)b.click();return !!b})()');
  await sleep(400);
}
await sleep(800);
check('通关页', (await evalJs("!!document.querySelector('.result-screen')")) === true);

check('全程无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' / '));

// 装箱关：物件、棋盘、旋转键都在；时机关：说明 + 轨道在
// 通关页 → 选关（结果页与关卡页的返回键文案不同）
await evalJs("(function(){const r=document.querySelector('.result-screen');const btns=Array.from((r||document).querySelectorAll('button'));const b=btns.find(x=>/选关/.test(x.textContent));if(b)b.click();return !!b})()");
await sleep(400);
await evalJs("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-2').click()");
await sleep(500);
check('装箱关棋盘与待放物件', (await evalJs("document.querySelectorAll('.pack-board .board-cells > *, .tray .chip').length")) >= 2,
  'board+chips=' + (await evalJs("document.querySelectorAll('.pack-board .board-cells > *, .tray .chip').length")));
check('装箱关旋转键可见', (await evalJs("(function(){const b=Array.from(document.querySelectorAll('button')).find(x=>/旋转/.test(x.textContent));return !!b && !b.hidden})()")) === true);

await evalJs("Array.from(document.querySelectorAll('.level-head button')).find(b=>b.textContent==='‹ 选关').click()");
await sleep(400);
await evalJs("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-4').click()");
await sleep(500);
check('时机关渲染', (await evalJs("!!document.querySelector('.track')")) === true);
check('时机关说明在', /亮区/.test(await evalJs("(document.querySelector('.timing-cap')||{}).textContent || ''")));

check('全程仍无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' / '));

ws.close();
child.kill();
await sleep(900);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); } catch (e) { /* Edge 偶尔还占着目录，下次启动前会重试 */ }

if (fails.length) { console.log('\nUI CHECK FAILED: ' + fails.join(', ')); process.exit(1); }
console.log('\nUI CHECK OK');
