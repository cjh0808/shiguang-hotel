/* 收紧装箱板：搜索"必须转一次才能过"且余量 1~2 格的板子 */
const POOL = {
  I2: [[1, 1]],
  I3: [[1, 1, 1]],
  L3: [[1, 1], [1, 0]],
  O4: [[1, 1], [1, 1]],
  T4: [[1, 1, 1], [0, 1, 0]],
  L4: [[1, 0], [1, 0], [1, 1]],
  S4: [[1, 1, 0], [0, 1, 1]],
  I4: [[1, 1, 1, 1]],
  U4: [[1, 0, 1], [1, 1, 1]],
  I5: [[1, 1, 1, 1, 1]],
};

const pts = (shape) => {
  const out = [];
  for (let y = 0; y < shape.length; y++)
    for (let x = 0; x < shape[y].length; x++)
      if (shape[y][x]) out.push([x, y]);
  return out;
};
const norm = (ps) => {
  const mx = Math.min(...ps.map((p) => p[0])), my = Math.min(...ps.map((p) => p[1]));
  const s = ps.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return s.map((p) => p.join(',')).join(';');
};
function rot90(shape) {
  const h = shape.length, w = shape[0].length;
  const out = Array.from({ length: w }, () => Array(h).fill(0));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[w - 1 - x][y] = shape[y][x];
  return out;
}
function orientations(shape) {
  const seen = new Set(), out = [];
  let cur = shape;
  for (let i = 0; i < 4; i++) {
    const sig = norm(pts(cur));
    if (!seen.has(sig)) { seen.add(sig); out.push(pts(cur)); }
    cur = rot90(cur);
  }
  return out;
}
const CANON = {}, ORIENTS = {};
for (const k in POOL) { CANON[k] = pts(POOL[k]); ORIENTS[k] = orientations(POOL[k]); }

/* 求解：canonicalOnly=true 只允许第 0 朝向（原始书写方向） */
function solve(cols, rows, pieces, canonicalOnly) {
  const grid = new Int8Array(cols * rows).fill(0);
  function dfs(n) {
    if (n === pieces.length) return true;
    const name = pieces[n];
    const ors = canonicalOnly ? [ORIENTS[name][0]] : ORIENTS[name];
    for (const ps of ors) {
      for (let y0 = 0; y0 < rows; y0++) {
        for (let x0 = 0; x0 < cols; x0++) {
          let ok = true;
          for (const [dx, dy] of ps) {
            const x = x0 + dx, y = y0 + dy;
            if (x >= cols || y >= rows || grid[y * cols + x]) { ok = false; break; }
          }
          if (!ok) continue;
          for (const [dx, dy] of ps) grid[(y0 + dy) * cols + (x0 + dx)] = 1;
          const got = dfs(n + 1);
          for (const [dx, dy] of ps) grid[(y0 + dy) * cols + (x0 + dx)] = 0;
          if (got) return true;
        }
      }
    }
    return false;
  }
  return dfs(0);
}

/* 给定板子，统计"第一步有几个合法落点"，衡量决策密度 */
function firstMoves(cols, rows, pieces) {
  const grid = new Int8Array(cols * rows).fill(0);
  let n = 0;
  pieces.forEach((name) => {
    ORIENTS[name].forEach((ps) => {
      for (let y0 = 0; y0 < rows; y0++) for (let x0 = 0; x0 < cols; x0++) {
        if (ps.every(([dx, dy]) => x0 + dx < cols && y0 + dy < rows && !grid[(y0 + dy) * cols + (x0 + dx)])) n++;
      }
    });
  });
  return n;
}

const GRIDS = [[2, 3], [3, 2], [4, 2], [2, 4], [3, 3], [4, 3], [3, 4], [5, 3], [3, 5], [4, 4], [5, 4], [4, 5]];
const NAMES = Object.keys(POOL);
const AREA = (n) => pts(POOL[n]).length;

// 枚举尺寸 k 件组合（允许重复件）
function combos(k, start, acc, out) {
  if (acc.length === k) { out.push(acc.slice()); return; }
  for (let i = start; i < NAMES.length; i++) {
    acc.push(NAMES[i]);
    combos(k, i, acc, out);
    acc.pop();
  }
}

const results = [], loose = [];
for (const [cols, rows] of GRIDS) {
  const cells = cols * rows;
  for (let k = 2; k <= 5; k++) {
    const list = [];
    combos(k, 0, [], list);
    for (const pieces of list) {
      const area = pieces.reduce((s, n) => s + AREA(n), 0);
      const free = cells - area;
      if (free < 1 || free > 2) continue;
      if (pieces.length < 2) continue;
      if (new Set(pieces).size < 2) continue;                 // 至少两种形状，别全堆同一种
      const tight = { cols, rows, cells, free, pieces, first: firstMoves(cols, rows, pieces) };
      if (!solve(cols, rows, pieces, false)) continue;         // 无解
      if (solve(cols, rows, pieces, true)) loose.push(tight);  // 不转也能过
      else results.push(tight);                                // 必须转
    }
  }
}

const brief = (r) => '  ' + r.cols + 'x' + r.rows + ' 余' + r.free + ' [' + r.pieces.join('+') + '] 首步 ' + r.first;
for (const [cells, label] of [[6, '6 格（1-1）'], [7, '7 格'], [9, '9 格'], [12, '12 格'], [15, '15 格（1-5）'], [16, '16 格（1-8）'], [20, '20 格']]) {
  const must = results.filter((r) => r.cells === cells).sort((a, b) => a.first - b.first || a.pieces.length - b.pieces.length).slice(0, 4);
  const can = loose.filter((r) => r.cells === cells).sort((a, b) => a.first - b.first || a.pieces.length - b.pieces.length).slice(0, 3);
  console.log('\n=== ' + label + ' · 必须旋转 ===');
  must.forEach((r) => console.log(brief(r)));
  console.log('--- ' + label + ' · 紧但可不转 ---');
  can.forEach((r) => console.log(brief(r)));
}
console.log('\n必须转 ' + results.length + ' 个 / 紧但不必转 ' + loose.length + ' 个');
