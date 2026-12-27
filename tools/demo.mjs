/* 自动录演示视频：无头 Edge + CDP 定时截图（真的在操作页面），画面里带一个"手指落点"圆圈。
 * 用法：$env:FFMPEG="<...>\\ffmpeg.exe"; node tools/demo.mjs
 * 产物：提交材料/演示视频_自动录制.mp4 + .tmp/demo/frames/（临时）
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const work = path.join(root, '.tmp', 'demo');
const frames = path.join(work, 'frames');
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(frames, { recursive: true });

const FFMPEG = process.env.FFMPEG || '';
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const port = 9337;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'http://127.0.0.1:8080/';

const child = spawn(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
  '--user-data-dir=' + path.join(work, 'edge-prof'), '--remote-debugging-port=' + String(port), '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });

let target = null;
for (let i = 0; i < 60 && !target; i++) {
  try { const l = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); target = l.find((t) => t.type === 'page') || null; } catch (e) {}
  if (!target) await sleep(200);
}
if (!target) throw new Error('Edge 没起来');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pend = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); const p = m.id && pend.get(m.id); if (p) { pend.delete(m.id); p(m); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send('Page.navigate', { url: BASE });
await sleep(1500);
await js("localStorage.setItem('shiguang.save.v1', JSON.stringify({version:1,unlocked:50,cleared:['1-1','1-2'],cards:[],best:{}}))");
await send('Page.reload');
await sleep(1500);

await js(`(function(){
  const d=document.createElement('div'); d.id='__dot';
  d.style.cssText='position:fixed;left:0;top:0;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;'+
    'background:rgba(200,167,106,.26);border:2px solid rgba(232,224,208,.9);pointer-events:none;z-index:99999;'+
    'transition:width .08s,height .08s,margin .08s,background .08s;will-change:transform';
  document.body.appendChild(d);
  window.__dotMove=(x,y)=>{d.style.transform='translate('+x+'px,'+y+'px)'};
  window.__dotDown=()=>{d.style.background='rgba(224,185,106,.55)';d.style.width='32px';d.style.height='32px';d.style.margin='-16px 0 0 -16px'};
  window.__dotUp=()=>{d.style.background='rgba(200,167,106,.26)';d.style.width='40px';d.style.height='40px';d.style.margin='-20px 0 0 -20px'};
  window.__cur={x:195,y:760};
})()`);

const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });

async function moveTo(x, y, steps = 7, ms = 18) {
  const cur = (await js('window.__cur')) || { x: 195, y: 760 };
  for (let i = 1; i <= steps; i++) {
    const nx = cur.x + ((x - cur.x) * i) / steps;
    const ny = cur.y + ((y - cur.y) * i) / steps;
    await js('window.__cur={x:' + nx + ',y:' + ny + '};window.__dotMove(' + nx + ',' + ny + ')');
    await mouse('mouseMoved', nx, ny);
    await sleep(ms);
  }
  await js('window.__cur={x:' + x + ',y:' + y + '}');
}

const rectCenter = (predicate) => `(function(){
  const el = ${predicate};
  if (!el) return null;
  if (el.scrollIntoView) el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`;

/** 点元素：圆点先移过去，再真按一下（pointer 事件 + click 都由合成的 mousePressed/Released 触发） */
async function tap(sel, holdMs = 90) {
  const c = await js(rectCenter(`document.querySelector(${JSON.stringify(sel)})`));
  if (!c) throw new Error('找不到 ' + sel);
  await moveTo(c.x, c.y);
  await js('window.__dotDown()');
  await mouse('mousePressed', c.x, c.y, 1);
  await sleep(holdMs);
  await mouse('mouseReleased', c.x, c.y, 0);
  await js('window.__dotUp()');
  await sleep(150);
  return c;
}

async function tapText(label, scope = 'document') {
  const c = await js(rectCenter(`Array.from((${scope}).querySelectorAll('button')).find((b) => b.textContent.trim() === ${JSON.stringify(label)})`));
  if (!c) throw new Error('找不到按钮「' + label + '」');
  await moveTo(c.x, c.y);
  await js('window.__dotDown()');
  await mouse('mousePressed', c.x, c.y, 1);
  await sleep(90);
  await mouse('mouseReleased', c.x, c.y, 0);
  await js('window.__dotUp()');
  await sleep(200);
}

async function tapCell(id) {
  const c = await js(rectCenter(`Array.from(document.querySelectorAll('.level-cell')).find((b) => { const k = b.querySelector('.cell-id'); return k && k.textContent.trim() === ${JSON.stringify(id)}; })`));
  if (!c) throw new Error('找不到关卡格 ' + id);
  await moveTo(c.x, c.y);
  await js('window.__dotDown()');
  await mouse('mousePressed', c.x, c.y, 1);
  await sleep(90);
  await mouse('mouseReleased', c.x, c.y, 0);
  await js('window.__dotUp()');
  await sleep(400);
}

/** 真拖：按住 → 分步移动 → 松手（装箱关靠指针落点吸附） */
async function dragTo(fromSel, toPoint, holdMs = 60) {
  const c = await js(rectCenter(`document.querySelector(${JSON.stringify(fromSel)})`));
  if (!c) throw new Error('找不到 ' + fromSel);
  await moveTo(c.x, c.y);
  await js('window.__dotDown()');
  await mouse('mousePressed', c.x, c.y, 1);
  await sleep(holdMs);
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const nx = c.x + ((toPoint.x - c.x) * i) / steps;
    const ny = c.y + ((toPoint.y - c.y) * i) / steps;
    await js('window.__dotMove(' + nx + ',' + ny + ')');
    await mouse('mouseMoved', nx, ny, 1);
    await sleep(26);
  }
  await mouse('mouseReleased', toPoint.x, toPoint.y, 0);
  await js('window.__dotUp()');
  await sleep(220);
}

const screenNow = () => js('(function(){const s=document.querySelector(".screen");return s?s.className:"?"})()');
async function waitFor(sel, timeoutMs = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { if (await js('!!document.querySelector(' + JSON.stringify(sel) + ')')) return true; await sleep(120); }
  return false;
}
const scene = async (name, ms) => { console.log('· ' + name + '  [' + (await screenNow()) + ']'); await sleep(ms); };

// ---------- 录制 ----------
let recording = true;
let frameIdx = 0;
const framesAt = [];
const tStart0 = Date.now();
(async function captureLoop(lane) {
  while (recording) {
    const t0 = Date.now();
    try {
      const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      if (s.result?.data) {
        frameIdx++;
        const name = 'f' + String(t0 - tStart0).padStart(6, '0') + '-' + lane + '.jpg';
        fs.writeFileSync(path.join(frames, name), Buffer.from(s.result.data, 'base64'));
        framesAt.push({ t: t0, name });
      }
    } catch (e) { /* 切页瞬间会失败，跳一帧 */ }
    await sleep(Math.max(4, 40 - (Date.now() - t0)));
  }
})(1);
(async function captureLoop2(lane) {
  await sleep(12);
  while (recording) {
    const t0 = Date.now();
    try {
      const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      if (s.result?.data) {
        frameIdx++;
        const name = 'f' + String(t0 - tStart0).padStart(6, '0') + '-' + lane + '.jpg';
        fs.writeFileSync(path.join(frames, name), Buffer.from(s.result.data, 'base64'));
        framesAt.push({ t: t0, name });
      }
    } catch (e) { /* 跳帧 */ }
    await sleep(Math.max(4, 40 - (Date.now() - t0)));
  }
})(2);
const tStart = tStart0;
await sleep(600);

await scene('主界面：夜班经理今晚入职', 2400);

await tapText('选关');
await scene('选关：5 章 × 10 关，每章一句前情', 3200);

await tapCell('1-1');
await scene('1-1 装箱：单指拖 + 旋转', 1800);
const board = await js('(function(){const e=document.querySelector(".pack-board");const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()');
if (board) { try { await dragTo('.tray .chip', { x: board.x - 30, y: board.y }, 90); } catch (e) { console.log('（拖拽这段没走通，跳过）'); } }
await scene('装好了就下班：物件落进柜台', 2200);

// 回选关（关卡页头部按钮）
await js('(function(){const b=Array.from(document.querySelectorAll("button")).find((x)=>/选关/.test(x.textContent));if(b)b.click();})()');
await sleep(900);
await tapCell('1-3');
await scene('1-3 顺序：规矩卡常驻，不解释，只说做什么', 2600);

const firstToken = await js('(function(){const r=document.querySelector(".seq-rule");if(!r)return null;const t=r.textContent.replace(/^规矩：/,"").replace(/（.*?）/g,"").split("→")[0].trim();return t.slice(0,2)})()');
const wrongIdx = await js(`(function(){
  const list = Array.from(document.querySelectorAll('.step'));
  const t = ${JSON.stringify(firstToken)};
  return list.findIndex((b) => !b.textContent.includes(t));
})()`);
if (wrongIdx >= 0) {
  await js(rectCenter(`document.querySelectorAll('.step')[${wrongIdx}]`));
  const c = await js(rectCenter(`document.querySelectorAll('.step')[${wrongIdx}]`));
  await moveTo(c.x, c.y);
  await js('window.__dotDown()');
  await mouse('mousePressed', c.x, c.y, 1);
  await sleep(90);
  await mouse('mouseReleased', c.x, c.y, 0);
  await js('window.__dotUp()');
  await scene('点错：规矩卡闪一下，提示「先后反了」', 2400);
}

for (let k = 0; k < 5; k++) {
  const idx = await js(`(function(){
    const rule = document.querySelector('.seq-rule');
    if (!rule) return -1;
    const tokens = rule.textContent.replace(/^规矩：/, '').replace(/（.*?）/g, '').split('→').map((s) => s.trim()).filter(Boolean);
    const all = Array.from(document.querySelectorAll('.step'));
    for (const tk of tokens) { const hit = all.find((b) => b.textContent.includes(tk) && !b.classList.contains('done') && !b.disabled); if (hit) return all.indexOf(hit); }
    const left = all.findIndex((b) => !b.classList.contains('done') && !b.disabled);
    return left;
  })()`);
  if (idx < 0) break;
  const c = await js(rectCenter(`document.querySelectorAll('.step')[${idx}]`));
  if (!c) break;
  await moveTo(c.x, c.y);
  await js('window.__dotDown()');
  await mouse('mousePressed', c.x, c.y, 1);
  await sleep(90);
  await mouse('mouseReleased', c.x, c.y, 0);
  await js('window.__dotUp()');
  await sleep(480);
  if (await js('!!document.querySelector(".result-screen")')) break;
}
await scene('通关：一句结算，不评分', 2600);

await js('(function(){const r=document.querySelector(".result-screen");const b=r&&Array.from(r.querySelectorAll("button")).find((x)=>/选关/.test(x.textContent));if(b)b.click();})()');
await sleep(900);
await tapCell('1-3');
await sleep(700);
await tapText('前情').catch(async () => { await js('(function(){const b=Array.from(document.querySelectorAll("button")).find((x)=>x.textContent.trim()==="前情");if(b)b.click();})()'); });
await scene('前情：隔几天回来，也知道昨晚走到哪', 3800);
await tap('.recap-mask').catch(() => {});
await sleep(500);

await js('(function(){const b=Array.from(document.querySelectorAll("button")).find((x)=>/选关/.test(x.textContent));if(b)b.click();})()');
await sleep(800);
await js('(function(){const b=Array.from(document.querySelectorAll("button")).find((x)=>/主界面/.test(x.textContent));if(b)b.click();})()');
await scene('主界面：已通关 N / 50', 2800);

await sleep(300);
recording = false;
ws.close();
child.kill();
await sleep(800);

const wallDur = (Date.now() - tStart) / 1000;
console.log('帧数：' + frameIdx + '，墙钟 ' + wallDur.toFixed(1) + 's，约 ' + (frameIdx / wallDur).toFixed(1) + 'fps');

if (FFMPEG && fs.existsSync(FFMPEG) && frameIdx > 5) {
  framesAt.sort((a, b) => a.t - b.t);
  const list = [];
  for (let i = 0; i < framesAt.length; i++) {
    const next = framesAt[i + 1] ? framesAt[i + 1].t : framesAt[i].t + 40;
    const dur = Math.min(0.4, Math.max(0.02, (next - framesAt[i].t) / 1000));
    list.push("file '" + framesAt[i].name + "'");
    list.push('duration ' + dur.toFixed(3));
  }
  list.push("file '" + framesAt[framesAt.length - 1].name + "'");
  fs.writeFileSync(path.join(frames, 'list.txt'), list.join('\n'), 'utf8');
  const out = path.join(root, '提交材料', '演示视频_自动录制.mp4');
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(frames, 'list.txt'),
    '-vf', 'fps=25,scale=720:-2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '23', out], { stdio: 'inherit' });
  // 片头/片尾字幕（标题 + 一句卖点），字体用系统微软雅黑
  const font = 'C\\:/Windows/Fonts/msyh.ttc';
  const dur = framesAt.length ? (framesAt[framesAt.length - 1].t - framesAt[0].t) / 1000 : 0;
  const vf = [
    "drawtext=fontfile='" + font + "':text='拾光旅馆':fontcolor=0xE8E0D0:fontsize=44:x=(w-text_w)/2:y=h*0.30:alpha='if(lt(t,3.6),min(1,t/0.6),0)'",
    "drawtext=fontfile='" + font + "':text='夜班经理的五个夜晚':fontcolor=0xA89678:fontsize=24:x=(w-text_w)/2:y=h*0.30+62:alpha='if(lt(t,3.6),min(1,max(0,(t-0.4)/0.6)),0)'",
    "drawtext=fontfile='" + font + "':text='5 章 x 10 关 · 50 段住客故事':fontcolor=0xE8E0D0:fontsize=26:x=(w-text_w)/2:y=h*0.82:alpha='if(gt(t," + (dur - 3.4).toFixed(2) + "),min(1,(t-" + (dur - 3.4).toFixed(2) + ")/0.6),0)'",
  ].join(',');
  const out2 = path.join(root, '提交材料', '演示视频_自动录制_字幕版.mp4');
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', out, '-vf', vf, '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', out2], { stdio: 'inherit' });
  console.log('OK  视频 → ' + out2 + '  ' + Math.round(fs.statSync(out2).size / 1024) + ' KB');
} else {
  console.log('没有 ffmpeg，只留帧：' + frames);
}
