/* 模拟玩家打分：读 game/data/<章>.js（不读 tools/prototype/levels.js）
 * 用固定种子：装箱随机落点玩家 ×200 + 贪心玩家 ×1；顺序盲试 ×20000；时机误差 N(0,100ms) ×500。
 * 用法：node tools/gen/score.mjs ch2
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mulberry32 } from './util.mjs';

const chapter = process.argv[2] || 'ch2';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataFile = path.join(ROOT, 'game', 'data', `${chapter}.js`);
await import(pathToFileURL(dataFile).href);
const SG = globalThis.SG;
const sgKey = 'CH' + String(chapter).replace(/^ch/i, '');
const DATA = SG[sgKey];
if (!DATA || !Array.isArray(DATA.levels)) {
  console.error(`无法读取 ${chapter} 关卡数据（期望 SG.${sgKey}.levels）`);
  process.exit(1);
}

/* ---------------- 可复现随机数 ---------------- */
const rng = mulberry32(20261225);

/* ---------------- 常量（照 tools/prototype/simplay.js） ---------------- */
const PACK_RUNS = 200;
const SEQ_RUNS = 20000;
const TIMING_RUNS = 500;
const SIGMA_MS = 100;
const PATIENCE = 10;
const PACK_BASE_S = 4, PACK_CLICK_S = 0.35;
const SEQ_BASE_S = 4, SEQ_CLICK_S = 2.0;
const TIMING_BASE_S = 2;

/* ---------------- 几何工具 ---------------- */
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
      for (const [x, y] of ctx.anchors[idx][oi]) {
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
    if (!hasAnyMove(ctx, occ, unplaced)) return { win: false, attempts, rejects, clicks };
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
      for (const [x, y] of ctx.anchors[idx][oi]) {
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
function packBranch(st) {
  const ctx = makePackCtx(st);
  const empty = new Set();
  let n = 0;
  for (let idx = 0; idx < ctx.items.length; idx++) {
    const ors = ctx.orientations[idx];
    for (let oi = 0; oi < ors.length; oi++) {
      for (const [x, y] of ctx.anchors[idx][oi]) {
        if (canPlace(ctx, empty, ors[oi], x, y)) n++;
      }
    }
  }
  return n;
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
    branch: packBranch(st),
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
    branch: keys.length,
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
    branch: 1,
  };
  stats.difficulty = 100 * (1 - stats.zeroMissRate);
  stats.duration = TIMING_BASE_S + stats.avgTime;
  stats.scale = `${st.hits}中·窗${st.windowPct}%·速${st.speed}`;
  stats.label = '时机';
  return stats;
}

/* ---------------- 汇总 ---------------- */
function simStage(st) {
  if (st.type === 'pack') return simPackStage(st);
  if (st.type === 'seq') return simSeqStage(st);
  if (st.type === 'timing') return simTimingStage(st);
  throw new Error('unknown stage type ' + st.type);
}
const results = [];
for (const lv of DATA.levels) {
  const isCombo = lv.mech.type === 'combo';
  const stages = isCombo ? lv.mech.stages : [lv.mech];
  const statsList = stages.map(simStage);
  let winRate = 1, avgClicks = 0, duration = 0, survive = 1, branch = 0;
  for (const s of statsList) {
    winRate *= s.winRate;
    avgClicks += s.avgClicks;
    duration += s.duration;
    survive *= (1 - s.difficulty / 100);
    branch += s.branch;
  }
  if (isCombo) duration += 2;
  let difficulty = 100 * (1 - survive);
  if (isCombo) difficulty += 3;
  difficulty = Math.max(0, Math.min(100, difficulty));
  const mechLabel = isCombo
    ? '组合(' + stages.map((s) => ({ pack: '装箱', seq: '顺序', timing: '时机' }[s.type])).join('+') + ')'
    : ({ pack: '装箱', seq: '顺序', timing: '时机' }[lv.mech.type]);
  results.push({
    id: lv.id, name: lv.name, mech: mechLabel, isCombo, statsList,
    winRate, avgClicks, duration, difficulty, branch,
  });
}

function pct(x, digits = 1) { return (x * 100).toFixed(digits) + '%'; }
function f(x, digits = 1) { return Number(x).toFixed(digits); }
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

console.log(`=== ${chapter} 模拟打分（数据来自 game/data/${chapter}.js） ===`);
console.log(`装箱：${PACK_RUNS} 次随机玩家 + 1 次贪心 | 顺序：${SEQ_RUNS} 次盲试 | 时机：${TIMING_RUNS} 次，误差 N(0,${SIGMA_MS}ms)`);
console.log('');
console.log('=== 关号 / 机制 / 难度分 / 通关率 / 平均点击或时长 / 首步分支度 ===');
const headers = ['关号', '机制', '难度分', '通关率', '平均点击/时长', '首步分支度'];
const widths = [6, 18, 7, 8, 16, 10];
console.log(headers.map((h, i) => (i >= 2 && i <= 5 ? padLeft(h, widths[i]) : padRight(h, widths[i]))).join(' | '));
console.log(widths.map((w) => '-'.repeat(w)).join('-+-'));
for (const r of results) {
  const clickDur = `${f(r.avgClicks)} 击 / ${f(r.duration)}s`;
  console.log([
    padRight(r.id, widths[0]),
    padRight(r.mech, widths[1]),
    padLeft(f(r.difficulty), widths[2]),
    padLeft(pct(r.winRate), widths[3]),
    padLeft(clickDur, widths[4]),
    padLeft(String(r.branch), widths[5]),
  ].join(' | '));
}
console.log('');
console.log('=== 分段明细 ===');
for (const r of results) {
  console.log(`${r.id} ${r.name}（${r.mech}）难度 ${f(r.difficulty)}，通关率 ${pct(r.winRate)}，分支度 ${r.branch}`);
  r.statsList.forEach((s, i) => {
    if (s.type === 'pack') {
      console.log(`  └ 段${i + 1} 装箱 ${s.scale}：随机通关 ${pct(s.winRate)} | 贪心 ${s.greedyWinRate ? '100%' : '0%'} | 平均点击 ${f(s.avgClicks)} | 被拒 ${f(s.avgRejects)} | 分支度 ${s.branch} | 段难度 ${f(s.difficulty)}`);
    } else if (s.type === 'seq') {
      console.log(`  └ 段${i + 1} 顺序 ${s.scale}：平均失误 ${f(s.avgMistakes, 2)} | 平均点击 ${f(s.avgClicks)} | 一次不错 ${pct(s.noMistakeRate, 2)} | <${PATIENCE}错完成 ${pct(s.winRate)} | 分支度 ${s.branch} | 段难度 ${f(s.difficulty)}`);
    } else {
      console.log(`  └ 段${i + 1} 时机 ${s.scale}：通关 ${pct(s.winRate)} | 平均按键 ${f(s.avgPresses, 2)} | 平均点空 ${f(s.avgMisses, 3)} | 零失误 ${pct(s.zeroMissRate)} | 平均用时 ${f(s.avgTime, 2)}s | 段难度 ${f(s.difficulty)}`);
    }
  });
}
console.log('');
const diffs = results.map((r) => r.difficulty);
const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
const peak = Math.max(...diffs);
const peakIds = results.filter((r) => r.difficulty === peak).map((r) => r.id);
const last = results[results.length - 1];
const needPeak = peak - 15;
const bufferOk = last.difficulty <= needPeak && last.difficulty <= mean;
const sorted = results.slice().sort((a, b) => b.difficulty - a.difficulty);
console.log('难度排序（高 → 低）:', sorted.map((r) => `${r.id}(${f(r.difficulty)})`).join(' > '));
console.log(`本章均值 ${f(mean)} | 峰值 ${f(peak)}（${peakIds.join(', ')}）| 末关 ${last.id}=${f(last.difficulty)} | 缓冲判据（≤峰值−15=${f(needPeak)} 且 ≤均值=${f(mean)}）：${bufferOk ? 'PASS' : 'FAIL'}`);
