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
await evalJs("localStorage.setItem('shiguang.save.v1', JSON.stringify({version:1,unlocked:50,cleared:['1-1','1-2'],cards:[],best:{}}));localStorage.removeItem('shiguang.settings.v1')");
await send('Page.reload');
await sleep(1500);

const booted = await evalJs("!!document.querySelector('.main-screen')");
check('主界面挂载', booted === true);

check('主界面无启动报错', errors.length === 0, errors.slice(0, 2).join(' / '));

// 第 13 轮：主界面不再恒说"第 1 章"——副标题跟进度走，继续键报出下一关
const sub0 = await evalJs("(document.querySelector('.game-sub')||{}).textContent||''");
check('主界面副标题跟着进度（玩到第 5 章就显示第 5 章）', sub0 === '第 5 章 · 交班', sub0);
const cont0 = await evalJs("(document.querySelector('.main-screen .primary.big')||{}).textContent||''");
check('继续键报出下一关编号与关名', cont0 === '继续 · 5-10 天亮了', cont0);

// 第 13 轮：音效开关（以前静音只在内存里、刷新就丢，而且没有声音可静）
const sndState = () => evalJs("(function(){const row=Array.from(document.querySelectorAll('.setting-row')).find(r=>/音效/.test(r.textContent));const b=row&&row.querySelector('.toggle');return b?{label:row.querySelector('.setting-label').textContent,text:b.textContent,pressed:b.getAttribute('aria-pressed'),muted:SG.Sound.isMuted(),stored:localStorage.getItem('shiguang.settings.v1')}:null})()");
await evalJs("Array.from(document.querySelectorAll('.main-screen button')).find(b=>b.textContent==='设置').click()");
await sleep(300);
const s0 = await sndState();
check('设置页有"音效与触感"开关，默认开', !!s0 && s0.label === '音效与触感' && s0.text === '开' && s0.pressed === 'true' && s0.muted === false, JSON.stringify(s0));
await evalJs("Array.from(document.querySelectorAll('.setting-row .toggle'))[0].click()");
await sleep(200);
const s1 = await sndState();
check('关掉音效：状态、按钮、本地设置三处同步', !!s1 && s1.text === '关' && s1.pressed === 'false' && s1.muted === true && s1.stored === '{"muted":true}', JSON.stringify(s1));
await send('Page.reload');
await sleep(1500);
const s2 = await evalJs("SG.Sound.isMuted()");
check('刷新后静音设置还在', s2 === true);
await evalJs("Array.from(document.querySelectorAll('.main-screen button')).find(b=>b.textContent==='设置').click()");
await sleep(300);
const s3 = await sndState();
check('刷新后设置页仍显示关', !!s3 && s3.text === '关' && s3.muted === true, JSON.stringify(s3));
await evalJs("Array.from(document.querySelectorAll('.setting-row .toggle'))[0].click()");
await sleep(200);
const s4 = await sndState();
check('再点一次恢复音效并写回本地', !!s4 && s4.text === '开' && s4.muted === false && s4.stored === '{"muted":false}', JSON.stringify(s4));
await evalJs("Array.from(document.querySelectorAll('.settings-screen button, .screen button')).find(b=>/主界面/.test(b.textContent)).click()");
await sleep(300);
check('从设置返回主界面', (await evalJs("!!document.querySelector('.main-screen')")) === true);

// 进选关
await evalJs("Array.from(document.querySelectorAll('.main-screen button')).find(b=>b.textContent==='选关').click()");
await sleep(400);
check('选关页', (await evalJs("!!document.querySelector('.select-screen')")) === true);
const recapCount = await evalJs("document.querySelectorAll('.chapter-recap').length");
const headCount = await evalJs("document.querySelectorAll('.chapter-head').length");
const regCount = await evalJs("SG.Chapters.list.length");
check('五章前情都在', recapCount === 5, 'recap=' + recapCount + ' head=' + headCount + ' reg=' + regCount);
// 第 13 轮：50 格目录里高亮"下一关"并滚到视野内；每章标题右侧标出通关进度
const selInfo = await evalJs("(function(){const c=document.querySelector('.level-cell.current');const counts=Array.from(document.querySelectorAll('.chapter-count')).map(x=>x.textContent);const titles=document.querySelectorAll('.chapter-title').length;if(!c)return {counts,titles};const r=c.getBoundingClientRect();return {id:(c.querySelector('.cell-id')||{}).textContent,top:Math.round(r.top),bottom:Math.round(r.bottom),vh:innerHeight,counts,titles}})()");
check('选关高亮"下一关"并滚进视野', selInfo.id === '5-10' && selInfo.top >= 0 && selInfo.bottom <= selInfo.vh, JSON.stringify(selInfo));
check('每章标题标出通关进度', selInfo.titles === 5 && selInfo.counts.join('|') === '2 / 10|0 / 10|0 / 10|0 / 10|0 / 10', selInfo.counts.join('|'));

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
// 第 13 轮：结果页显示用时；非章末关不发回忆卡（回忆卡挪到每章最后一关）
const resInfo = await evalJs("(function(){const r=document.querySelector('.result-screen');if(!r)return null;const btns=Array.from(r.querySelectorAll('button'));const sv=JSON.parse(localStorage.getItem('shiguang.save.v1')||'{}');return {title:(r.querySelector('h2')||{}).textContent||'',meta:(r.querySelector('.result-meta')||{}).textContent||'',next:(btns.find(b=>b.classList.contains('primary'))||{}).textContent||'',cards:r.querySelectorAll('.memory-card').length,saved:sv.cards||[]}})()");
check('结果页显示用时', !!resInfo && /^用时 \d+ 秒$/.test(resInfo.meta), resInfo && resInfo.meta);
check('非章末关不发回忆卡，按钮仍是"下一关"', !!resInfo && resInfo.cards === 0 && resInfo.saved.length === 0 && resInfo.next === '下一关', JSON.stringify(resInfo));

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

/* ---------- 第 13 轮：章末回忆卡真机路径（1-10 是第 1 章最后一关，装箱：印章托盘 + 登记簿） ----------
 * 不直接调内部函数：用页面里的指针事件把两件物品"点选 → 旋转 → 拖到棋盘"走完，看结果页与存档。
 * 解由 engine-pack 的 rotateShape/nearestPlacement 同语义推出：印章托盘 rot1 @(0,0)，登记簿 rot1 @(2,0)。 */
async function tapChip(label) {
  return evalJs(`(function(){const chip=Array.from(document.querySelectorAll('.tray .chip')).find(c=>c.textContent.includes(${JSON.stringify(label)}));if(!chip)return false;const r=chip.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;chip.dispatchEvent(new PointerEvent('pointerdown',{pointerId:21,clientX:x,clientY:y,button:0,bubbles:true}));window.dispatchEvent(new PointerEvent('pointerup',{pointerId:21,clientX:x,clientY:y,button:0}));return !!document.querySelector('.tray .chip.sel')})()`);
}
async function dragChip(label, xCell, yCell, w, h) {
  return evalJs(`(function(){const chip=Array.from(document.querySelectorAll('.tray .chip')).find(c=>c.textContent.includes(${JSON.stringify(label)}));if(!chip)return {err:'no-chip'};const r=chip.getBoundingClientRect();const b=document.querySelector('.pack-board').getBoundingClientRect();const cell=b.width/3;const sx=r.left+r.width/2, sy=r.top+r.height/2;const tx=b.left+(${xCell}+${w}/2)*cell;const ty=b.top+(${yCell}+${h}/2)*cell+40;chip.dispatchEvent(new PointerEvent('pointerdown',{pointerId:22,clientX:sx,clientY:sy,button:0,bubbles:true}));window.dispatchEvent(new PointerEvent('pointermove',{pointerId:22,clientX:sx+8,clientY:sy,button:0}));window.dispatchEvent(new PointerEvent('pointermove',{pointerId:22,clientX:tx,clientY:ty,button:0}));const ghost=!!document.querySelector('.pack-ghost');const preview=document.querySelectorAll('.preview-cell').length;window.dispatchEvent(new PointerEvent('pointerup',{pointerId:22,clientX:tx,clientY:ty,button:0}));return {ghost,preview,placed:document.querySelectorAll('.board-items .pack-item').length,hint:(document.querySelector('.hint')||{}).textContent||''};})()`);
}

await evalJs("Array.from(document.querySelectorAll('.level-head button')).find(b=>/选关/.test(b.textContent)).click()");
await sleep(400);
await evalJs("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-10').click()");
await sleep(500);
check('章末关 1-10 打开（装箱）', (await evalJs("!!document.querySelector('.pack-board')")) === true);

check('点选「印章托盘」', (await tapChip('印章托盘')) === true);
await evalJs("document.querySelector('.rotate-btn').click()");
await sleep(150);
const d0 = await dragChip('印章托盘', 0, 0, 2, 3);
check('拖动出影子并落下第一件', !!d0 && !d0.err && d0.ghost === true && d0.preview >= 4 && d0.placed === 1, JSON.stringify(d0));

check('点选「登记簿」', (await tapChip('登记簿')) === true);
await evalJs("document.querySelector('.rotate-btn').click()");
await sleep(150);
await dragChip('登记簿', 2, 0, 1, 3);
await sleep(800);

const endRes = await evalJs("(function(){const r=document.querySelector('.result-screen');if(!r)return null;const btns=Array.from(r.querySelectorAll('button'));const mc=r.querySelector('.memory-card');const sv=JSON.parse(localStorage.getItem('shiguang.save.v1')||'{}');return {title:(r.querySelector('h2')||{}).textContent||'',meta:(r.querySelector('.result-meta')||{}).textContent||'',next:(btns.find(b=>b.classList.contains('primary'))||{}).textContent||'',back:(btns.find(b=>/选关/.test(b.textContent))||{}).textContent||'',mc:mc?{kicker:(mc.querySelector('.memory-kicker')||{}).textContent||'',title:(mc.querySelector('.memory-title')||{}).textContent||'',text:(mc.querySelector('.memory-text')||{}).textContent||'',cls:mc.className}:null,cards:sv.cards||[],cleared:sv.cleared||[]}})()");
check('章末关通关页标题改为章名', !!endRes && endRes.title === '第 1 章 · 完成', endRes && endRes.title);
check('章末关当场亮出回忆卡', !!endRes && !!endRes.mc && /reveal/.test(endRes.mc.cls) && endRes.mc.kicker === '回忆卡 · 已收集' && endRes.mc.title === '回忆卡 · 撕掉的那一页' && endRes.mc.text.startsWith('第 1 章通关纪念'), JSON.stringify(endRes && endRes.mc));
check('回忆卡写入存档（只此一张）', !!endRes && endRes.cards.length === 1 && endRes.cards[0] === 'ch1-memory' && endRes.cleared.includes('1-10'), JSON.stringify(endRes && endRes.cards));
check('章末主按钮改成"进入第 2 章"', !!endRes && endRes.next === '进入第 2 章', endRes && endRes.next);
check('章末结果页有时间/重来信息', !!endRes && /^用时 \d+ 秒( · 重来 \d+ 次)?$/.test(endRes.meta), endRes && endRes.meta);

/* ---------- 第 13 轮互审补：中途「重来」计数 + 重刷已收卡章末关不重复揭晓 ----------
 * 互审指出「重来 N 次」从未被真实走过；顺手在这里把「已收的卡再打一次」也走一遍。 */
await evalJs("Array.from(document.querySelectorAll('.result-screen button')).find(b=>/返回选关/.test(b.textContent)).click()");
await sleep(400);
await evalJs("Array.from(document.querySelectorAll('.level-cell')).find(b=>b.querySelector('.cell-id')?.textContent==='1-10').click()");
await sleep(500);
check('已通关的 1-10 可从选关重进', (await evalJs("!!document.querySelector('.pack-board')")) === true);
await evalJs("Array.from(document.querySelectorAll('.level-head button')).find(b=>/重来/.test(b.textContent)).click()");
await sleep(350);
const afterRetry = await evalJs("({placed:document.querySelectorAll('.board-items .pack-item').length,chips:document.querySelectorAll('.tray .chip').length})");
check('点「重来」后棋盘清空、物品回到托盘', afterRetry.placed === 0 && afterRetry.chips >= 2, JSON.stringify(afterRetry));
check('重来后点选「印章托盘」', (await tapChip('印章托盘')) === true);
await evalJs("document.querySelector('.rotate-btn').click()");
await sleep(150);
await dragChip('印章托盘', 0, 0, 2, 3);
check('重来后点选「登记簿」', (await tapChip('登记簿')) === true);
await evalJs("document.querySelector('.rotate-btn').click()");
await sleep(150);
await dragChip('登记簿', 2, 0, 1, 3);
await sleep(900);
const replay = await evalJs("(function(){const r=document.querySelector('.result-screen');if(!r)return null;const mc=r.querySelector('.memory-card');const sv=JSON.parse(localStorage.getItem('shiguang.save.v1')||'{}');return {title:(r.querySelector('h2')||{}).textContent||'',meta:(r.querySelector('.result-meta')||{}).textContent||'',mc:mc?{cls:mc.className,title:(mc.querySelector('.memory-title')||{}).textContent||''}:null,next:(Array.from(r.querySelectorAll('button')).find(b=>b.classList.contains('primary'))||{}).textContent||'',cards:sv.cards||[],cleared:sv.cleared||[]}})()");
check('中途重来后通关：结果页报出「重来 1 次」', !!replay && /^用时 \d+ 秒 · 重来 1 次$/.test(replay.meta), replay && replay.meta);
check('重刷已收卡的章末关：不再当成新奖励揭晓，存档里仍只有一张', !!replay && replay.title === '第 1 章 · 完成' && replay.mc === null && replay.next === '进入第 2 章' && replay.cards.length === 1 && replay.cards[0] === 'ch1-memory' && replay.cleared.filter((id) => id === '1-10').length === 1, JSON.stringify(replay));
check('重刷章末关无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' / '));

await evalJs("Array.from(document.querySelectorAll('.result-screen button')).find(b=>/进入第 2 章/.test(b.textContent)).click()");
await sleep(500);
// 关卡页标题显示的是全作序号（第 11 关 / 50）+ 关名，不显示 2-1 这种编号
const nextLv = await evalJs("(function(){const l=document.querySelector('.level-screen');if(!l)return null;return {num:(l.querySelector('.level-num')||{}).textContent||'',name:(l.querySelector('.level-name')||{}).textContent||'',want:SG.Chapters.all()[10].level.name}})()");
check('"进入第 2 章"真的进了全作第 11 关（2-1）', !!nextLv && nextLv.num === '第 11 关 / 50' && nextLv.name === nextLv.want, JSON.stringify(nextLv));

check('章末全流程无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' / '));

ws.close();
child.kill();
await sleep(900);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); } catch (e) { /* Edge 偶尔还占着目录，下次启动前会重试 */ }

if (fails.length) { console.log('\nUI CHECK FAILED: ' + fails.join(', ')); process.exit(1); }
console.log('\nUI CHECK OK');
