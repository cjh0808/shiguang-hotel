/* 体验审计（零依赖，Edge headless + CDP）：把 50 关逐关在真视口里挂起来量尺寸。
 * 只量"玩家看得见/点得到"的东西：文案是否被截断、提示是否还在、关键控件是否在视口内、页面是否要滚。
 * 用法：先 node tools/serve.mjs，再 node tools/ux-audit.mjs [--json]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = path.resolve(here, '..', '.tmp');
fs.mkdirSync(tmp, { recursive: true });
const profile = path.join(tmp, 'edge-audit');
const port = 9338;
const url = 'http://127.0.0.1:8080/';
const asJson = process.argv.includes('--json');

const edgePaths = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const edge = edgePaths.find((p) => fs.existsSync(p));
if (!edge) { console.error('找不到 Edge'); process.exit(1); }

const child = spawn(edge, [
  '--headless=new', '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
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
  if (r.result?.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
}
await send('Runtime.enable');
await send('Page.enable');

const VIEWPORTS = [
  { name: '390x844', w: 390, h: 844 },
  { name: '375x667', w: 375, h: 667 },
  { name: '360x640', w: 360, h: 640 },
];

const INSPECT = `(function(){
  const vw = window.innerWidth, vh = window.innerHeight;
  const n = (v) => Math.round(v * 10) / 10;
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: n(r.left), y: n(r.top), w: n(r.width), h: n(r.height), r: n(r.right), b: n(r.bottom) }; };
  const out = { vw, vh, screen: (document.querySelector('.screen') || {}).className || '', scrollH: document.documentElement.scrollHeight, appScrollH: document.getElementById('app').scrollHeight };
  const p = document.querySelector('.prompt');
  if (p) {
    const cs = getComputedStyle(p);
    out.prompt = { text: p.textContent, len: p.textContent.length, h: p.clientHeight, sh: p.scrollHeight, clipped: p.scrollHeight > p.clientHeight + 1, opacity: n(parseFloat(cs.opacity)), shown: p.classList.contains('show'), cls: p.className, font: cs.fontSize, rect: rect(p) };
  }
  const name = document.querySelector('.level-name');
  if (name) out.nameClipped = name.scrollWidth > name.clientWidth + 1;
  const head = document.querySelector('.level-head');
  if (head) {
    out.headBtns = Array.from(head.querySelectorAll('button')).map((b) => ({ t: b.textContent.trim(), ...rect(b), clipped: b.scrollWidth > b.clientWidth + 1 }));
    const lvl = head.querySelector('.level-title'); if (lvl) out.title = rect(lvl);
  }
  out.hint = rect(document.querySelector('.hint'));
  out.footer = rect(document.querySelector('.footer'));
  const rot = document.querySelector('.rotate-btn'); if (rot) out.rotate = rot.hidden ? null : rect(rot);
  const board = document.querySelector('.pack-board'); if (board) out.board = rect(board);
  const tray = document.querySelector('.tray'); if (tray) out.tray = rect(tray);
  const chips = Array.from(document.querySelectorAll('.tray .chip'));
  if (chips.length) out.chips = chips.map((c) => ({ ...rect(c), lbl: (c.querySelector('.lbl') || {}).textContent || '', clipped: c.scrollWidth > c.clientWidth + 1 }));
  const steps = Array.from(document.querySelectorAll('.step'));
  if (steps.length) {
    out.steps = steps.map((b) => ({ ...rect(b), clipped: b.scrollWidth > b.clientWidth + 1, txt: b.textContent.slice(0, 16) }));
    const host = document.querySelector('.steps'); out.stepsScroll = host ? { ch: host.clientHeight, sh: host.scrollHeight } : null;
  }
  const rule = document.querySelector('.seq-rule'); if (rule) out.rule = { ...rect(rule), clipped: rule.scrollHeight > rule.clientHeight + 1, len: rule.textContent.length };
  const cap = document.querySelector('.timing-cap'); if (cap) out.timingCap = { ...rect(cap), clipped: cap.scrollHeight > cap.clientHeight + 1 };
  const tap = document.querySelector('.tap'); if (tap) out.tap = rect(tap);
  const track = document.querySelector('.track'); if (track) out.track = rect(track);
  const count = document.querySelector('.timing-count'); if (count) out.timingCount = rect(count);
  const tiny = [];
  document.querySelectorAll('#app *').forEach((e) => { if (e.children.length === 0 && e.textContent.trim() && e.offsetParent !== null) { const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 12) tiny.push(e.className + ':' + fs); } });
  out.tinyFonts = tiny.slice(0, 6);
  return out;
})()`;

  // headless 空闲不产帧；隔 60ms 发一个极小表达式驱动渲染帧。
  const frame = async () => { for (let i = 0; i < 16; i++) { await sleep(60); await evalJs("getComputedStyle(document.querySelector('.prompt')||document.body).opacity"); } };
  // headless 下 CSS 过渡的起跑时间不稳定（同一份代码有的视口 opacity=1、有的还停在 0）。
  // 量"最终是否可见"时先把进行中的过渡推到终点再读计算样式；若提示真被收起（.show 被摘掉），终点就是 0，照样会被抓出来。
  const SETTLE = "(function(){const p=document.querySelector('.prompt');if(!p)return null;p.getAnimations().forEach(function(a){try{a.finish()}catch(e){}});return {shown:p.classList.contains('show'),opacity:Math.round(parseFloat(getComputedStyle(p).opacity)*100)/100,text:p.textContent}})()";
  const results = {};
for (const vp of VIEWPORTS) {
  await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url });
  await sleep(1200);
  await evalJs("localStorage.setItem('shiguang.save.v1', JSON.stringify({version:1,unlocked:50,cleared:[],cards:[],best:{}}))");
  await send('Page.reload');
  await sleep(1200);
  results[vp.name] = {};
  // 主界面 / 选关
  results[vp.name].main = await evalJs(INSPECT);
  await evalJs("Array.from(document.querySelectorAll('.main-screen button')).find(b=>b.textContent==='选关').click()");
  await sleep(350);
  results[vp.name].select = await evalJs(INSPECT);
  const ids = await evalJs("Array.from(document.querySelectorAll('.level-cell')).map(b=>b.querySelector('.cell-id').textContent)");
  for (const id of ids) {
    await evalJs(`Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id').textContent===${JSON.stringify(id)}).click()`);
    await frame();
    await evalJs(SETTLE);
    const m = await evalJs(INSPECT);
    m.promptLater = m.prompt ? { opacity: m.prompt.opacity, shown: m.prompt.shown } : null;
    results[vp.name][id] = m;
    // 提示 3.3 秒后是否还在：抽 1-1 / 1-4 / 1-8（常驻提示 .show 不应摘掉；若被摘掉，SETTLE 后的 opacity 会是 0）
    if (vp.name === '390x844' && ['1-1', '1-4', '1-8'].includes(id)) {
      await sleep(3300);
      results[vp.name][id].promptAfter4s = await evalJs(SETTLE);
    }
    await evalJs("Array.from(document.querySelectorAll('.level-head button')).find(b=>/选关/.test(b.textContent)).click()");
    await sleep(250);
  }
}

ws.close();
child.kill();
await sleep(800);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); } catch (e) { /* ignore */ }

if (asJson) {
  fs.writeFileSync(path.join(tmp, 'ux-audit.json'), JSON.stringify({ results, errors }, null, 1));
  console.log('JSON → .tmp/ux-audit.json; errors=' + errors.length);
  process.exit(0);
}

// ---- 汇总 ----
const issues = [];
for (const vp of VIEWPORTS) {
  const R = results[vp.name];
  for (const id of Object.keys(R)) {
    const m = R[id];
    if (!m.screen) continue;
    const where = vp.name + ' ' + id;
    // 只审关卡页：选关页是 5 章 50 格的目录，本来就该整页滚动，不算版面问题
    if (/^\d-\d+$/.test(id) && m.scrollH > m.vh + 1) issues.push(['SCROLL', where, `docScrollH=${m.scrollH} > vh=${m.vh}`]);
    if (m.prompt) {
      if (m.prompt.clipped) issues.push(['PROMPT_CLIP', where, `${m.prompt.sh}>${m.prompt.h} 「${m.prompt.text.slice(0, 26)}…」 len=${m.prompt.len}`]);
      if (m.prompt.opacity < 0.5) issues.push(['PROMPT_DIM', where, `opacity=${m.prompt.opacity}`]);
      if (m.promptAfter4s && (m.promptAfter4s.opacity < 0.5 || !m.promptAfter4s.shown)) issues.push(['PROMPT_GONE_4S', where, `opacity=${m.promptAfter4s.opacity} shown=${m.promptAfter4s.shown}`]);
    }
    if (m.nameClipped) issues.push(['NAME_CLIP', where, '']);
    const need = [];
    if (m.rotate) need.push(['rotate', m.rotate]);
    if (m.tap) need.push(['tap', m.tap]);
    if (m.steps) m.steps.forEach((s, i) => { if (!(s.b > 0 && s.y < m.vh)) need.push(['step' + i, s]); });
    if (m.chips) m.chips.forEach((c, i) => { if (!c.clipped && c.b > m.vh + 1) need.push(['chip' + i, c]); });
    if (m.board && m.board.b > m.vh + 1) need.push(['board', m.board]);
    for (const [k, r] of need) if (r && r.y < m.vh - 2 && r.b > m.vh) issues.push(['PARTIAL_BELOW_FOLD', where, `${k} y=${r.y} b=${r.b} vh=${m.vh}`]);
    for (const [k, r] of need) if (r && r.y >= m.vh) issues.push(['BELOW_FOLD', where, `${k} y=${r.y} vh=${m.vh}`]);
    if (m.chips) m.chips.forEach((c) => { if (c.clipped) issues.push(['CHIP_LABEL_CLIP', where, c.lbl]); });
    if (m.steps) m.steps.forEach((s, i) => { if (s.clipped) issues.push(['STEP_CLIP', where, s.txt]); if (s.h < 44) issues.push(['STEP_SMALL', where, s.h]); });
    if (m.rule && m.rule.clipped) issues.push(['RULE_CLIP', where, '']);
    if (m.timingCap && m.timingCap.clipped) issues.push(['TIMINGCAP_CLIP', where, '']);
  }
}
const groups = {};
for (const [k, w, d] of issues) { (groups[k] = groups[k] || []).push(w + (d ? ' :: ' + d : '')); }
console.log('=== 审计问题汇总（' + issues.length + ' 条）===');
for (const k of Object.keys(groups)) { console.log('\n[' + k + '] ×' + groups[k].length); groups[k].slice(0, 60).forEach((s) => console.log('  ' + s)); }
if (errors.length) { console.log('\n[JS ERRORS]'); errors.slice(0, 10).forEach((e) => console.log('  ' + e)); }
console.log('\n=== 各视口版面速览 ===');
for (const vp of VIEWPORTS) {
  const R = results[vp.name];
  const ids = Object.keys(R).filter((k) => /^\d-\d+$/.test(k));
  const over = ids.filter((id) => R[id].scrollH > R[id].vh + 1);
  const clipped = ids.filter((id) => R[id].prompt && R[id].prompt.clipped);
  console.log(`${vp.name}: levels=${ids.length} 页面需滚动=${over.join(',') || '无'} prompt截断=${clipped.join(',') || '无'}`);
}
