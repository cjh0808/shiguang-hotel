/* 第 1 章原型 · headless 模拟试玩
 *
 * 用法：node simplay.js
 * 不依赖任何 npm 包，直接 require('./levels.js')。
 *
 * ===== 模拟模型（与 index.html 的真实规则对齐）=====
 * 1) 装箱 pack（N=200 次随机玩家 + 1 次确定性贪心玩家）
 *    - 随机玩家：每次从“未放置”物件里随机挑一件，随机挑一个旋转朝向，
 *      再随机点网格里的一个格子（格子坐标=物件包围盒左上角）。
 *      能放就放；放不下计一次“被拒绝”。已放置的不回收。
 *      若当前局面下任何未放物件都无处可放 → 判定卡死（失败）。
 *    - 点击成本：每次尝试 = 选物件 1 击 + 旋转 oi 击 + 点格子 1 击（oi 为朝向序号）。
 *    - 贪心玩家：按面积从大到小放；每件在所有合法(朝向,位置)里选“离最近板角最近”的，
 *      不回溯；某件无处可放即失败。
 * 2) 顺序 seq（N=20000 次盲试）
 *    - 盲试玩家：每次从“尚可点击”的按钮里等概率点一个（点对的按钮像真机一样禁用；
 *      点错的按钮不消失，和 index.html 一致）。点错只作废这一击，不重置进度。
 *    - 通关率定义：失误 < 10 次内完成（给盲试玩家 10 次耐心的预算；真机无失败态）。
 *    - “最坏点击次数”取 N 次模拟里观测到的最大值；理论上可无限大（陷阱按钮可反复点）。
 * 3) 时机 timing（N=500 次，人类反应误差模型）
 *    - 玩家在光点下一次经过中心 50 的时刻按下，实际按下时刻带 N(0, σ²) 抖动。
 *    - σ=100ms：含“看到位置→拇指落下”的端到端误差，参考范围 60~120ms，取偏休闲的 100ms。
 *    - 命中后窗口 ×0.75（下限6）、速度 ×1.15、160ms 输入锁，与 index.html 一致。
 *    - 点空不重置，只记一次失误；失误累计到 10 次判玩家放弃（失败）。
 *    - 通关率 = 10 次失误预算内完成的比例；另统计平均按键次数、零失误率。
 * 4) combo：各段独立模拟后按概率相乘（通关率）、点击/时长相加；
 *    难度分按 1 - Π(1 - 段落难度) 合成（两段都要过，压力叠加），再加 3 分切换成本。
 *
 * ===== 难度分公式（0~100）=====
 * 每一项先算 0~100 的段落难度 d，再合成：
 *   d_pack   = 100 * [ 0.65*(1 - 随机通关率)
 *                    + 0.20*min(1, 平均被拒绝次数 / 15)
 *                    + 0.15*(1 - 贪心通关率) ]
 *              → 随机玩家过不了、老被拒、贪心也过不了，才算难。
 *   d_seq    = 100 * [ 1 - exp(-平均失误次数 / 8) ]
 *              → 盲试平均要错 8 次时约 63 分，越错越逼近 100。
 *   d_timing = 100 * (1 - 零失误通关率)
 *              → 时机关没有失败态（点空可重试），难度看“能否一次不点空”；
 *                1-4 零失误 100% 故 0 分，1-9 时机段零失误 77.4% 故约 22.6 分。
 *   d_combo  = min(100, 100*(1 - Π(1 - d_i/100)) + 3)
 *              → 1-8 = 顺序(1-6 同款 82.7 分) + 装箱(65.2 分)，两段压力相乘再叠
 *                3 分切换成本 ≈ 97，故最高；1-9 的装箱段虽更难，但时机段只贡献
 *                22.6 分，合成后 ≈ 96，略低于 1-8。
 *                1-1 只有 2 件/3x3，随机 72% 通关、贪心也能过，故 35 分最低档。
 *
 * 预估单关时长(秒)（模拟值 × 人操作耗时假设，常量见下）：
 *   pack  = 4 + 平均点击数 * 0.35（盲试点击当快速反馈；人类不会像盲试这样狂点）
 *   seq   = 4 + 平均点击数 * 2.0
 *   timing= 2 + 模拟实际用时(秒)
 *   combo = 各段之和 + 2（阶段切换）
 */
'use strict';

const LEVELS = require('./levels.js');

/* ---------------- 可复现随机数 ---------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261225);

/* ---------------- 常量 ---------------- */
const PACK_RUNS = 200;
const SEQ_RUNS = 20000;
const TIMING_RUNS = 500;
const SIGMA_MS = 100;
const PATIENCE = 10;          // seq / timing 的失误耐心预算
const PACK_BASE_S = 4, PACK_CLICK_S = 0.35;
const SEQ_BASE_S = 4, SEQ_CLICK_S = 2.0;
const TIMING_BASE_S = 2;

/* ---------------- 几何工具（与 check.js / index.html 一致） ---------------- */
function norm(shape) {
  const mx = Math.min(...shape.map((p) => p[0]));
  const my = Math.min(...shape.map((p) => p[1]));
  return shape.map(([x, y]) => [x - mx, y - my]);
}
function rot(shape) { return shape.map(([x, y]) => [y, -x]); }
function sig(shape) {
  return JSON.stringify([...shape].sort((a, b) => a[1] - b[1] || a[0] - b[0]));
}
function rots(shape) {
  const out = [];
  let cur = norm(shape);
  for (let i = 0; i < 4; i++) {
    if (!out.some((o) => sig(o) === sig(cur))) out.push(cur);
    cur = norm(rot(cur));
  }
  return out;
}
function bbox(shape) {
  return {
    w: Math.max(...shape.map((p) => p[0])) + 1,
    h: Math.max(...shape.map((p) => p[1])) + 1,
  };
}

/* ---------------- 装箱模拟 ---------------- */
function makePackCtx(st) {
  const cols = st.cols, rows = st.rows;
  const blocked = new Set((st.blocked || []).map(([x, y]) => x + ',' + y));
  const items = st.items;
  const orientations = items.map((it) => rots(it.shape));
  const anchors = orientations.map((ors) => ors.map((shape) => {
    const bb = bbox(shape);
    const list = [];
    for (let y = 0; y + bb.h <= rows; y++) {
      for (let x = 0; x + bb.w <= cols; x++) list.push([x, y]);
    }
    return list;
  }));
  return { cols, rows, blocked, items, orientations, anchors };
}
const K = (x, y) => x + ',' + y;

function canPlace(ctx, occ, shape, x, y) {
  for (const [dx, dy] of shape) {
    const cx = x + dx, cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= ctx.cols || cy >= ctx.rows) return false;
    if (ctx.blocked.has(K(cx, cy)) || occ.has(K(cx, cy))) return false;
  }
  return true;
}
function place(ctx, occ, shape, x, y) {
  for (const [dx, dy] of shape) occ.add(K(x + dx, y + dy));
}
function hasAnyMove(ctx, occ, unplaced) {
  for (const idx of unplaced) {
    const ors = ctx.orientations[idx];
    for (let oi = 0; oi < ors.length; oi++) {
      const shape = ors[oi];
      const list = ctx.anchors[idx][oi];
      for (const [x, y] of list) {
        if (canPlace(ctx, occ, shape, x, y)) return true;
      }
    }
  }
  return false;
}

function runPackRandom(ctx) {
  const occ = new Set();
  const unplaced = ctx.items.map((_, i) => i);
  let attempts = 0, rejects = 0, clicks = 0;
  while (unplaced.length) {
    if (!hasAnyMove(ctx, occ, unplaced)) {
      return { win: false, attempts, rejects, clicks };
    }
    const ui = Math.floor(rng() * unplaced.length);
    const idx = unplaced[ui];
    const ors = ctx.orientations[idx];
    const oi = Math.floor(rng() * ors.length);
    const shape = ors[oi];
    const x = Math.floor(rng() * ctx.cols);
    const y = Math.floor(rng() * ctx.rows);
    attempts++;
    clicks += 2 + oi;
    if (canPlace(ctx, occ, shape, x, y)) {
      place(ctx, occ, shape, x, y);
      unplaced.splice(ui, 1);
    } else {
      rejects++;
    }
  }
  return { win: true, attempts, rejects, clicks };
}

function cornerScore(x, y, w, h, cols, rows) {
  return Math.min(
    x + y,
    (cols - w - x) + y,
    x + (rows - h - y),
    (cols - w - x) + (rows - h - y)
  );
}

function runPackGreedy(ctx) {
  const occ = new Set();
  const order = ctx.items.map((_, i) => i)
    .sort((a, b) => ctx.items[b].shape.length - ctx.items[a].shape.length || a - b);
  let clicks = 0, placements = 0;
  for (const idx of order) {
    let best = null;
    const ors = ctx.orientations[idx];
    for (let oi = 0; oi < ors.length; oi++) {
      const shape = ors[oi];
      const bb = bbox(shape);
      const list = ctx.anchors[idx][oi];
      for (const [x, y] of list) {
        if (!canPlace(ctx, occ, shape, x, y)) continue;
        const sc = cornerScore(x, y, bb.w, bb.h, ctx.cols, ctx.rows);
        if (!best || sc < best.sc || (sc === best.sc && (oi < best.oi || (oi === best.oi && (y < best.y || (y === best.y && x < best.x)))))) {
          best = { sc, oi, x, y, shape };
        }
      }
    }
    if (!best) return { win: false, clicks, placements };
    place(ctx, occ, best.shape, best.x, best.y);
    clicks += 2 + best.oi;
    placements++;
  }
  return { win: true, clicks, placements };
}

function simPackStage(st) {
  const ctx = makePackCtx(st);
  const runs = [];
  for (let r = 0; r < PACK_RUNS; r++) runs.push(runPackRandom(ctx));
  let wins = 0, sumAtt = 0, sumClicks = 0, sumRej = 0;
  for (const r of runs) {
    if (r.win) wins++;
    sumAtt += r.attempts;
    sumClicks += r.clicks;
    sumRej += r.rejects;
  }
  const greedy = runPackGreedy(ctx);
  const used = st.items.reduce((s, it) => s + it.shape.length, 0);
  const free = st.cols * st.rows - (st.blocked || []).length - used;
  const stats = {
    type: 'pack',
    cols: st.cols, rows: st.rows, itemCount: st.items.length,
    blocked: (st.blocked || []).length, free,
    winRate: wins / PACK_RUNS,
    avgAttempts: sumAtt / PACK_RUNS,
    avgClicks: sumClicks / PACK_RUNS,
    avgRejects: sumRej / PACK_RUNS,
    rejectRate: sumAtt ? sumRej / sumAtt : 0,
    greedyWinRate: greedy.win ? 1 : 0,
    greedyClicks: greedy.clicks,
    greedyPlacements: greedy.placements,
  };
  stats.difficulty = 100 * (
    0.65 * (1 - stats.winRate) +
    0.20 * Math.min(1, stats.avgRejects / 15) +
    0.15 * (1 - stats.greedyWinRate)
  );
  stats.duration = PACK_BASE_S + stats.avgClicks * PACK_CLICK_S;
  stats.scale = `${st.cols}x${st.rows}·${st.items.length}件·${(st.blocked || []).length}死格·余${free}`;
  stats.label = '装箱';
  return stats;
}

/* ---------------- 顺序模拟 ---------------- */
function simSeqStage(st) {
  const keys = st.steps.map((s) => s.k);
  const m = st.correct.length;
  let sumMist = 0, sumClicks = 0, maxClicks = 0, noMist = 0, noHint = 0, pass = 0;
  for (let r = 0; r < SEQ_RUNS; r++) {
    const active = keys.slice();
    let idx = 0, mist = 0, clicks = 0;
    while (idx < m) {
      const j = Math.floor(rng() * active.length);
      const k = active[j];
      clicks++;
      if (k === st.correct[idx]) {
        idx++;
        active.splice(j, 1);
      } else {
        mist++;
      }
    }
    sumMist += mist;
    sumClicks += clicks;
    if (clicks > maxClicks) maxClicks = clicks;
    if (mist === 0) noMist++;
    if (mist <= 2) noHint++;
    if (mist < PATIENCE) pass++;
  }
  const traps = keys.length - m;
  const stats = {
    type: 'seq',
    steps: keys.length, correct: m, traps,
    avgMistakes: sumMist / SEQ_RUNS,
    avgClicks: sumClicks / SEQ_RUNS,
    maxClicks,
    noMistakeRate: noMist / SEQ_RUNS,
    noHintRate: noHint / SEQ_RUNS,
    winRate: pass / SEQ_RUNS,
    exactNoMistake: 1 / (function () {
      let p = 1;
      for (let i = 0; i < m; i++) p *= (keys.length - i);
      return p;
    })(),
  };
  stats.difficulty = 100 * (1 - Math.exp(-stats.avgMistakes / 8));
  stats.duration = SEQ_BASE_S + stats.avgClicks * SEQ_CLICK_S;
  stats.scale = `${keys.length}步·${m}对·${traps}陷阱`;
  stats.label = '顺序';
  return stats;
}

/* ---------------- 时机模拟 ---------------- */
function gauss(mean, sd) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return mean + sd * z;
}
function advancePos(pos, dir, dist) {
  let guard = 0;
  while (dist > 0 && guard++ < 10000) {
    const limit = dir > 0 ? 100 - pos : pos;
    if (dist <= limit) { pos += dir * dist; dist = 0; }
    else { dist -= limit; pos = dir > 0 ? 100 : 0; dir = -dir; }
  }
  return { pos, dir };
}
function timeToNextCenter(pos, dir, speed) {
  if (dir > 0) {
    if (pos < 50) return (50 - pos) / speed;
    return (100 - pos) / speed + 50 / speed;
  }
  if (pos > 50) return (pos - 50) / speed;
  return pos / speed + 50 / speed;
}

function runTimingOnce(st) {
  let t = 0, pos = 0, dir = 1;
  let win = st.windowPct, speed = st.speed, hits = 0;
  let lockUntil = 0, presses = 0, misses = 0;
  while (hits < st.hits && misses < PATIENCE) {
    let aimT = t + timeToNextCenter(pos, dir, speed);
    // 命中后的输入锁期间不按键（真实玩家也会等下一次经过中心）
    while (aimT < lockUntil + 0.001) {
      const dt = 200 / speed;
      aimT += dt;
    }
    const pressT = Math.max(t, aimT + gauss(0, SIGMA_MS) / 1000);
    const mv = advancePos(pos, dir, speed * (pressT - t));
    pos = mv.pos; dir = mv.dir; t = pressT;
    presses++;
    if (Math.abs(pos - 50) <= win / 2) {
      hits++;
      lockUntil = t + 0.16;
      if (hits >= st.hits) break;
      win = Math.max(6, win * 0.75);
      speed = speed * 1.15;
    } else {
      misses++;
      // v1.1 规则：点空有代价——这一盏灯从第一下重来（与 index.html 一致）
      if (hits > 0) { hits = 0; win = st.windowPct; speed = st.speed; }
    }
  }
  return { win: hits >= st.hits, presses, misses, time: t };
}

function simTimingStage(st) {
  let wins = 0, sumPress = 0, sumMiss = 0, sumTime = 0, zeroMiss = 0;
  for (let r = 0; r < TIMING_RUNS; r++) {
    const res = runTimingOnce(st);
    if (res.win) wins++;
    sumPress += res.presses;
    sumMiss += res.misses;
    sumTime += res.time;
    if (res.win && res.misses === 0) zeroMiss++;
  }
  const stats = {
    type: 'timing',
    hits: st.hits, windowPct: st.windowPct, speed: st.speed,
    winRate: wins / TIMING_RUNS,
    avgPresses: sumPress / TIMING_RUNS,
    avgClicks: sumPress / TIMING_RUNS,
    avgMisses: sumMiss / TIMING_RUNS,
    zeroMissRate: zeroMiss / TIMING_RUNS,
    avgTime: sumTime / TIMING_RUNS,
  };
  stats.difficulty = 100 * (1 - stats.zeroMissRate);
  stats.duration = TIMING_BASE_S + stats.avgTime;
  stats.scale = `${st.hits}中·窗${st.windowPct}%·速${st.speed}`;
  stats.label = '时机';
  return stats;
}

/* ---------------- 汇总每一关 ---------------- */
function simStage(st) {
  if (st.type === 'pack') return simPackStage(st);
  if (st.type === 'seq') return simSeqStage(st);
  if (st.type === 'timing') return simTimingStage(st);
  throw new Error('unknown stage type ' + st.type);
}

const results = [];
for (const lv of LEVELS) {
  const isCombo = lv.mech.type === 'combo';
  const stages = isCombo ? lv.mech.stages : [lv.mech];
  const statsList = stages.map(simStage);
  let winRate = 1, avgClicks = 0, duration = 0, survive = 1;
  for (const s of statsList) {
    winRate *= s.winRate;
    avgClicks += s.avgClicks;
    duration += s.duration;
    survive *= (1 - s.difficulty / 100);
  }
  if (isCombo) duration += 2;
  let difficulty = 100 * (1 - survive);
  if (isCombo) difficulty += 3;
  difficulty = Math.max(0, Math.min(100, difficulty));
  results.push({
    id: lv.id, name: lv.name,
    mech: isCombo ? 'combo' : lv.mech.type,
    isCombo, statsList,
    winRate, avgClicks, duration, difficulty,
    scale: statsList.map((s) => s.scale).join(' + '),
  });
}

/* ---------------- 打印 ---------------- */
function pct(x, digits = 1) { return (x * 100).toFixed(digits) + '%'; }
function f(x, digits = 1) { return x.toFixed(digits); }

console.log('=== 模拟配置 ===');
console.log(`装箱：${PACK_RUNS} 次随机玩家 + 1 次确定性贪心；每次尝试=选件1击+旋转oi击+点格1击`);
console.log(`顺序：${SEQ_RUNS} 次盲试；耐心预算 <${PATIENCE} 次失误；理论零失误率与仿真对照`);
console.log(`时机：${TIMING_RUNS} 次；人类按下误差 N(0, ${SIGMA_MS}ms)；失误达到 ${PATIENCE} 次判放弃`);
console.log('');

console.log('=== 机制明细 ===');
for (const r of results) {
  const tag = `${r.id} ${r.name}`;
  if (r.mech !== 'combo') {
    const s = r.statsList[0];
    if (s.type === 'pack') {
      console.log(`${tag} [装箱 ${s.scale}] 随机通关 ${pct(s.winRate)} | 贪心通关 ${s.greedyWinRate ? '100.0%' : '0.0%'} | 平均尝试 ${f(s.avgAttempts, 1)} | 平均点击 ${f(s.avgClicks, 1)} | 被拒 ${f(s.avgRejects, 1)} 次(占尝试 ${pct(s.rejectRate)})`);
    } else if (s.type === 'seq') {
      console.log(`${tag} [顺序 ${s.scale}] 平均失误 ${f(s.avgMistakes, 2)} | 平均点击 ${f(s.avgClicks, 1)} | 最坏点击 ${s.maxClicks} | 一次不错 ${pct(s.noMistakeRate, 2)}(理论 ${pct(s.exactNoMistake, 2)}) | 不触发3错提示 ${pct(s.noHintRate)} | <${PATIENCE}错完成 ${pct(s.winRate)}`);
    } else {
      console.log(`${tag} [时机 ${s.scale}] 通关 ${pct(s.winRate)} | 平均按键 ${f(s.avgPresses, 2)} | 平均点空 ${f(s.avgMisses, 3)} | 零失误 ${pct(s.zeroMissRate)} | 平均用时 ${f(s.avgTime, 2)}s`);
    }
  } else {
    console.log(`${tag} [组合 ${r.scale}] 组合通关 ${pct(r.winRate)} | 合计点击 ${f(r.avgClicks, 1)} | 子项：`);
    r.statsList.forEach((s, i) => {
      if (s.type === 'pack') {
        console.log(`   └ 第${i + 1}段 装箱 ${s.scale}：随机通关 ${pct(s.winRate)} | 贪心 ${s.greedyWinRate ? '100.0%' : '0.0%'} | 平均尝试 ${f(s.avgAttempts, 1)} | 平均点击 ${f(s.avgClicks, 1)} | 被拒 ${pct(s.rejectRate)} | 难度 ${f(s.difficulty, 1)}`);
      } else if (s.type === 'seq') {
        console.log(`   └ 第${i + 1}段 顺序 ${s.scale}：平均失误 ${f(s.avgMistakes, 2)} | 最坏点击 ${s.maxClicks} | 一次不错 ${pct(s.noMistakeRate, 2)} | <${PATIENCE}错完成 ${pct(s.winRate)} | 难度 ${f(s.difficulty, 1)}`);
      } else {
        console.log(`   └ 第${i + 1}段 时机 ${s.scale}：通关 ${pct(s.winRate)} | 平均按键 ${f(s.avgPresses, 2)} | 平均点空 ${f(s.avgMisses, 3)} | 零失误 ${pct(s.zeroMissRate)} | 平均用时 ${f(s.avgTime, 2)}s | 难度 ${f(s.difficulty, 1)}`);
      }
    });
  }
}
console.log('');

/* 主表 */
const rows = results.map((r) => ({
  id: r.id,
  mech: r.isCombo ? '组合' : ({ pack: '装箱', seq: '顺序', timing: '时机' }[r.mech]),
  scale: r.scale,
  win: pct(r.winRate),
  clicks: f(r.avgClicks, 1),
  dur: f(r.duration, 1),
  diff: f(r.difficulty, 1),
}));
const headers = ['关卡', '机制', '关卡规模', '模拟通关率', '平均点击数/按键数', '预估单关时长(秒)', '难度分'];
const widths = [5, 4, 34, 10, 17, 16, 6];
function padRight(s, w) {
  let len = 0;
  for (const ch of String(s)) len += ch.charCodeAt(0) > 127 ? 2 : 1;
  return String(s) + ' '.repeat(Math.max(0, w - len));
}
function padLeft(s, w) {
  let len = 0;
  for (const ch of String(s)) len += ch.charCodeAt(0) > 127 ? 2 : 1;
  return ' '.repeat(Math.max(0, w - len)) + String(s);
}
console.log('=== 10 关难度指标表 ===');
console.log(headers.map((h, i) => (i >= 3 && i <= 5 ? padLeft(h, widths[i]) : padRight(h, widths[i]))).join(' | '));
console.log(widths.map((w) => '-'.repeat(w)).join('-+-'));
for (const row of rows) {
  console.log([
    padRight(row.id, widths[0]),
    padRight(row.mech, widths[1]),
    padRight(row.scale, widths[2]),
    padLeft(row.win, widths[3]),
    padLeft(row.clicks, widths[4]),
    padLeft(row.dur, widths[5]),
    padLeft(row.diff, widths[6]),
  ].join(' | '));
}
console.log('');

const sorted = results.slice().sort((a, b) => b.difficulty - a.difficulty);
console.log('=== 难度排序（高 → 低） ===');
console.log(sorted.map((r) => `${r.id}(${f(r.difficulty, 1)})`).join(' > '));
const diffs = results.map((r) => r.difficulty);
const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
const sd = Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / diffs.length);
console.log(`难度分均值 ${f(mean, 1)}，标准差 ${f(sd, 1)}，极差 ${f(Math.max(...diffs) - Math.min(...diffs), 1)}`);
