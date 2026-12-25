/* 装箱板生成器：按规格搜候选，硬校验
 *  - 允许旋转有解；只许初始朝向无解（真跑回溯搜索）
 *  - 可用空格 = cols*rows - dead - Σ占格 ∈ [1,2]（与规格 free 一致）
 *  - 所有解里用到非初始朝向的件数 ≥ mustRotate
 *  - deadStyle center：至少一个非边界死格；corner：死格全贴边
 *  - 形状只用 I/L/T/S/square 族（3~5 格），同一板不出现完全同形的两件（原始朝向不同）
 */
import {
  mulberry32,
  norm,
  rotateCW,
  sig,
  canonicalKey,
  bbox,
  key,
  orientationsWithRot,
  isCli,
} from './util.mjs';

const BASE_SHAPES = [
  { family: 'I', cells: [[0, 0], [1, 0], [2, 0]] },
  { family: 'L', cells: [[0, 0], [0, 1], [1, 1]] },
  { family: 'I', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { family: 'L', cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  { family: 'L', cells: [[1, 0], [1, 1], [1, 2], [0, 2]] },
  { family: 'T', cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  { family: 'S', cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  { family: 'S', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  { family: 'square', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { family: 'L', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]] },
  { family: 'L', cells: [[1, 0], [1, 1], [1, 2], [1, 3], [0, 3]] },
  { family: 'T', cells: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]] },
  { family: 'S', cells: [[0, 1], [1, 1], [1, 0], [2, 0], [3, 0]] },
];

const RAW_SHAPES = (() => {
  const out = [];
  const seen = new Set();
  for (const base of BASE_SHAPES) {
    let cur = norm(base.cells);
    for (let r = 0; r < 4; r++) {
      const s = sig(cur);
      if (!seen.has(s)) {
        seen.add(s);
        out.push({
          family: base.family,
          cells: cur,
          area: cur.length,
          sig: s,
          canon: canonicalKey(cur),
        });
      }
      cur = rotateCW(cur);
    }
  }
  return out;
})();

function shuffleCopy(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function namesFor(cols, rows, count) {
  const table = {
    '3x3': ['杯子', '托盘', '水壶', '布草袋', '抹布', '枕套'],
    '4x3': ['水壶', '杯子', '托盘', '杯垫', '茶包盒', '毛巾'],
    '4x4': ['床单', '枕套', '抹布', '布草袋', '水壶', '杯子', '托盘', '推车'],
    '5x4': ['椅垫', '窗台布', '桌面布', '托盘', '布草袋', '推车', '枕套', '床单'],
  };
  const pool = table[cols + 'x' + rows] || ['床单', '枕套', '抹布', '布草袋', '水壶', '杯子', '托盘', '推车'];
  return Array.from({ length: count }, (_, i) => pool[i % pool.length]);
}

function pickBlocked(rng, cols, rows, dead, style) {
  const interior = [];
  const boundary = [];
  const corners = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const onBoundary = x === 0 || x === cols - 1 || y === 0 || y === rows - 1;
      if (onBoundary) boundary.push([x, y]);
      else interior.push([x, y]);
      if ((x === 0 || x === cols - 1) && (y === 0 || y === rows - 1)) corners.push([x, y]);
    }
  }
  let picked = null;
  if (style === 'center') {
    if (!interior.length) return null;
    if (interior.length >= dead) picked = shuffleCopy(interior, rng).slice(0, dead);
    else picked = shuffleCopy(interior, rng).slice(0, 1).concat(shuffleCopy(boundary, rng).slice(0, dead - 1));
  } else if (style === 'corner') {
    const pool = corners.length >= dead ? corners : boundary;
    picked = shuffleCopy(pool, rng).slice(0, dead);
  } else {
    return null;
  }
  return picked.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

function compositions(target, count) {
  const out = [];
  (function rec(left, parts, acc) {
    if (parts === 1) {
      if (left >= 3 && left <= 5) out.push([...acc, left]);
      return;
    }
    for (let a = 3; a <= 5; a++) {
      const rem = left - a;
      if (rem < 3 * (parts - 1) || rem > 5 * (parts - 1)) continue;
      rec(rem, parts - 1, [...acc, a]);
    }
  })(target, count, []);
  return out;
}

function uniqueCanonPossible(comp) {
  const need = {};
  for (const a of comp) need[a] = (need[a] || 0) + 1;
  for (const a of Object.keys(need)) {
    const have = new Set(RAW_SHAPES.filter((s) => s.area === Number(a)).map((s) => s.canon)).size;
    if (have < need[a]) return false;
  }
  return true;
}

function pickShapes(rng, count, targetArea) {
  const comps = compositions(targetArea, count);
  if (!comps.length) return null;
  const modes = [true, false];
  for (const uniqueCanon of modes) {
    for (const comp of comps) {
      if (uniqueCanon && !uniqueCanonPossible(comp)) continue;
      for (let attempt = 0; attempt < 80; attempt++) {
        const chosen = [];
        const rawSigs = new Set();
        const canonKeys = new Set();
        let ok = true;
        for (const area of comp) {
          const pool = shuffleCopy(RAW_SHAPES.filter((s) => s.area === area), rng);
          const pick = pool.find((s) => !rawSigs.has(s.sig) && (!uniqueCanon || !canonKeys.has(s.canon)));
          if (!pick) {
            ok = false;
            break;
          }
          chosen.push(pick);
          rawSigs.add(pick.sig);
          canonKeys.add(pick.canon);
        }
        if (ok) return chosen;
      }
    }
  }
  return null;
}

function hasCanonicalSolution(pack) {
  const { cols, rows, items } = pack;
  const occ = new Set((pack.blocked || []).map(([x, y]) => key(x, y)));
  const order = items.map((_, i) => i).sort((a, b) => items[b].shape.length - items[a].shape.length);
  const initial = items.map((it) => norms(it.shape));
  function dfs(k) {
    if (k === order.length) return true;
    const idx = order[k];
    const shape = initial[idx];
    const bb = bbox(shape);
    for (let y = 0; y + bb.h <= rows; y++) {
      for (let x = 0; x + bb.w <= cols; x++) {
        let ok = true;
        for (const [dx, dy] of shape) {
          if (occ.has(key(x + dx, y + dy))) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        for (const [dx, dy] of shape) occ.add(key(x + dx, y + dy));
        if (dfs(k + 1)) return true;
        for (const [dx, dy] of shape) occ.delete(key(x + dx, y + dy));
      }
    }
    return false;
  }
  return dfs(0);
}

function norms(shape) {
  return norm(shape);
}

/* 枚举全部解（紧凑板解数很少）：找到解且任何解都不少于 mustRotate 件被转过才合格 */
function analyzeAllowed(pack, mustRotate) {
  const { cols, rows, items } = pack;
  const orsList = items.map((it) => orientationsWithRot(it.shape));
  const occ = new Set((pack.blocked || []).map(([x, y]) => key(x, y)));
  const order = items.map((_, i) => i).sort((a, b) => items[b].shape.length - items[a].shape.length);
  let nodes = 0;
  let foundEnough = false;
  let foundTooFew = false;
  function dfs(k, rotated) {
    nodes++;
    if (foundTooFew) return;
    if (k === order.length) {
      if (rotated >= mustRotate) foundEnough = true;
      else foundTooFew = true;
      return;
    }
    const idx = order[k];
    for (const { shape, rot } of orsList[idx]) {
      const bb = bbox(shape);
      for (let y = 0; y + bb.h <= rows; y++) {
        for (let x = 0; x + bb.w <= cols; x++) {
          let ok = true;
          for (const [dx, dy] of shape) {
            if (occ.has(key(x + dx, y + dy))) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          for (const [dx, dy] of shape) occ.add(key(x + dx, y + dy));
          dfs(k + 1, rotated + (rot !== 0 ? 1 : 0));
          for (const [dx, dy] of shape) occ.delete(key(x + dx, y + dy));
          if (foundTooFew) return;
        }
      }
    }
  }
  dfs(0, 0);
  return { ok: foundEnough && !foundTooFew, foundEnough, foundTooFew, nodes };
}

/* 确定性贪心：面积大到小，每件选离板角最近的合法落点；只用来在多个合格候选里挑更松的板 */
function greedyCanSolve(pack) {
  const { cols, rows, items } = pack;
  const occ = new Set((pack.blocked || []).map(([x, y]) => key(x, y)));
  const order = items.map((_, i) => i).sort((a, b) => items[b].shape.length - items[a].shape.length || a - b);
  for (const idx of order) {
    let best = null;
    const ors = orientationsWithRot(items[idx].shape);
    for (let oi = 0; oi < ors.length; oi++) {
      const { shape } = ors[oi];
      const bb = bbox(shape);
      for (let y = 0; y + bb.h <= rows; y++) {
        for (let x = 0; x + bb.w <= cols; x++) {
          let ok = true;
          for (const [dx, dy] of shape) {
            if (occ.has(key(x + dx, y + dy))) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          const sc = Math.min(
            x + y,
            cols - bb.w - x + y,
            x + rows - bb.h - y,
            cols - bb.w - x + rows - bb.h - y
          );
          if (!best || sc < best.sc || (sc === best.sc && (oi < best.oi || (oi === best.oi && (y < best.y || (y === best.y && x < best.x)))))) {
            best = { sc, oi, x, y, shape };
          }
        }
      }
    }
    if (!best) return false;
    for (const [dx, dy] of best.shape) occ.add(key(best.x + dx, best.y + dy));
  }
  return true;
}

export function genPack(spec, opts) {
  const { cols, rows, items: itemCount, dead, mustRotate, free, deadStyle, seed } = spec;
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 3 || rows < 3) {
    throw new Error('genPack: 板尺寸无效');
  }
  if (!['center', 'corner'].includes(deadStyle)) throw new Error('genPack: deadStyle 须为 center|corner');
  const targetArea = cols * rows - dead - free;
  const rng = mulberry32(((seed | 0) * 2654435761) >>> 0);
  const limit = (opts && opts.maxIter) || 120000;
  const want = (opts && opts.candidates) || 6;
  const valid = [];
  for (let iter = 0; iter < limit; iter++) {
    const blocked = pickBlocked(rng, cols, rows, dead, deadStyle);
    if (!blocked) continue;
    const picked = pickShapes(rng, itemCount, targetArea);
    if (!picked) continue;
    const names = namesFor(cols, rows, itemCount);
    const items = picked.map((s, i) => ({
      id: 'p' + (i + 1),
      name: names[i],
      shape: s.cells,
      initialRot: 0,
    }));
    const pack = { cols, rows, blocked, items };
    if (hasCanonicalSolution(pack)) continue;
    const res = analyzeAllowed(pack, mustRotate);
    if (!res.ok) continue;
    valid.push(pack);
    if (valid.length >= want) break;
  }
  if (!valid.length) throw new Error(`genPack: seed=${seed} 在 ${limit} 次内找不到满足条件的板`);
  const chosen = valid.find((p) => greedyCanSolve(p)) || valid[0];
  return {
    cols: chosen.cols,
    rows: chosen.rows,
    blocked: chosen.blocked,
    items: chosen.items,
  };
}

export function stripDebug(board) {
  return { cols: board.cols, rows: board.rows, blocked: board.blocked, items: board.items };
}

export { hasCanonicalSolution, analyzeAllowed, RAW_SHAPES };

if (isCli(import.meta.url)) {
  const seed = Number(process.argv[2] || 21);
  const spec = { cols: 4, rows: 4, items: 3, dead: 2, mustRotate: 2, free: 1, deadStyle: 'center', seed };
  const board = genPack(spec);
  console.log(JSON.stringify(board, null, 2));
}
