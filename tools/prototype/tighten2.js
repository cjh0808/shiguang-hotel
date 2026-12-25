/* 收紧装箱板 v2：加入"被占住的格子"（blocked），搜索"必须转一次才能过"的板子 */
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
  L4b: [[1, 1], [1, 0], [1, 0]],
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
  return ps.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((p) => p.join(',')).join(';');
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
const ORIENTS = {}, AREA = {};
for (const k in POOL) { ORIENTS[k] = orientations(POOL[k]); AREA[k] = pts(POOL[k]).length; }

function solve(cols, rows, pieces, walls, canonicalOnly) {
  const grid = new Int8Array(cols * rows).fill(0);
  walls.forEach(([x, y]) => { grid[y * cols + x] = 2; });
  const at = (x, y) => grid[y * cols + x];
  function dfs(n) {
    if (n === pieces.length) return true;
    const ors = canonicalOnly ? [ORIENTS[pieces[n]][0]] : ORIENTS[pieces[n]];
    for (const ps of ors) {
      for (let y0 = 0; y0 < rows; y0++) for (let x0 = 0; x0 < cols; x0++) {
        let ok = true;
        for (const [dx, dy] of ps) {
          const x = x0 + dx, y = y0 + dy;
          if (x >= cols || y >= rows || at(x, y)) { ok = false; break; }
        }
        if (!ok) continue;
        for (const [dx, dy] of ps) grid[(y0 + dy) * cols + (x0 + dx)] = 1;
        const got = dfs(n + 1);
        for (const [dx, dy] of ps) grid[(y0 + dy) * cols + (x0 + dx)] = 0;
        if (got) return true;
      }
    }
    return false;
  }
  return dfs(0);
}

function firstMoves(cols, rows, pieces, walls) {
  const grid = new Int8Array(cols * rows).fill(0);
  walls.forEach(([x, y]) => { grid[y * cols + x] = 2; });
  let n = 0;
  pieces.forEach((name) => ORIENTS[name].forEach((ps) => {
    for (let y0 = 0; y0 < rows; y0++) for (let x0 = 0; x0 < cols; x0++) {
      if (ps.every(([dx, dy]) => x0 + dx < cols && y0 + dy < rows && !grid[(y0 + dy) * cols + (x0 + dx)])) n++;
    }
  }));
  return n;
}

let seed = 20271231;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const ri = (n) => Math.floor(rnd() * n);

const GRIDS = [[3, 3], [4, 3], [3, 4], [4, 4], [5, 3], [5, 4]];
const NAMES = Object.keys(POOL);
const found = [];

for (const [cols, rows] of GRIDS) {
  const cells = cols * rows;
  for (let iter = 0; iter < 60000; iter++) {
    const wallCount = 1 + ri(3);
    const wallSet = new Set();
    while (wallSet.size < wallCount) wallSet.add(ri(rows) * cols + ri(cols));
    const walls = [...wallSet].map((i) => [i % cols, Math.floor(i / cols)]);
    const free = 1 + ri(2);                       // 留 1~2 个空格
    const budget = cells - wallCount - free;
    // 随机抽 2~5 件，面积和正好等于 budget
    const pieces = [];
    let left = budget, guard = 0;
    while (left > 0 && guard++ < 40) {
      const name = NAMES[ri(NAMES.length)];
      if (AREA[name] <= left && pieces.length < 5) { pieces.push(name); left -= AREA[name]; }
      if (pieces.length >= 5) break;
    }
    if (left !== 0 || pieces.length < 2) continue;
    if (new Set(pieces).size < 2) continue;
    // 不许有任何一件完全放不下（否则玩家一眼看出死件）
    let anyFit = true;
    for (const name of pieces) {
      const ok = ORIENTS[name].some((ps) => {
        for (let y0 = 0; y0 < rows; y0++) for (let x0 = 0; x0 < cols; x0++)
          if (ps.every(([dx, dy]) => x0 + dx < cols && y0 + dy < rows && !walls.some(([wx, wy]) => wx === x0 + dx && wy === y0 + dy))) return true;
        return false;
      });
      if (!ok) { anyFit = false; break; }
    }
    if (!anyFit) continue;
    if (solve(cols, rows, pieces, walls, true)) continue;   // 不转能过 → 不要
    if (!solve(cols, rows, pieces, walls, false)) continue; // 转了也过不了 → 不要
    const first = firstMoves(cols, rows, pieces, walls);
    found.push({ cols, rows, cells, walls, free, pieces, first, area: budget });
  }
}

const uniq = new Map();
found.forEach((f) => {
  const key = [f.cols, f.rows, f.pieces.slice().sort().join('+'), f.walls.map((w) => w.join(',')).sort().join('|')].join('/');
  if (!uniq.has(key)) uniq.set(key, f);
});
const list = [...uniq.values()];

const show = (f) => '  ' + f.cols + 'x' + f.rows + ' 件[' + f.pieces.join('+') + '] 面积' + f.area + ' 余' + f.free +
  ' 死角[' + f.walls.map((w) => w.join(',')).join(' ') + '] 首步' + f.first;

for (const [cells, label] of [[9, '9 格'], [12, '12 格'], [15, '15 格'], [16, '16 格'], [20, '20 格']]) {
  const bucket = list.filter((f) => f.cells === cells).sort((a, b) => a.first - b.first).slice(0, 5);
  console.log('\n=== ' + label + ' · 必须旋转（' + list.filter((f) => f.cells === cells).length + ' 个候选）===');
  bucket.forEach((f) => console.log(show(f)));
}
console.log('\n去重后候选 ' + list.length + ' 个');
