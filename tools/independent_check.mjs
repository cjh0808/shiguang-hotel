// 独立复核（第三实现）：不信任 game/ 与 tools/ 里的求解器，自己写最朴素的回溯，
// 验证 10 关数据合规：与原型同源、每条装箱段「允许旋转有解、只许初始朝向无解」、可用空格 1~2。
// 用法：node tools/independent_check.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

await import('../game/data/ch1.js');
const SG = globalThis.SG;
const CH1 = SG.CH1;
const PROTO = require('./prototype/levels.js');

const norm = (cells) => {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - minX, y - minY]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
};
const rot90 = (cells) => norm(cells.map(([x, y]) => [y, -x]));
function variants(cells) {
  const out = [];
  let cur = norm(cells);
  for (let i = 0; i < 4; i++) {
    const key = JSON.stringify(cur);
    if (!out.some((v) => v.key === key)) out.push({ key, cells: cur });
    cur = rot90(cur);
  }
  return out;
}
function solvePack(stage, { allowRotate }) {
  const { cols, rows, blocked = [], items } = stage;
  const sets = items.map((it) => variants(it.shape).map((v) => v.cells));
  const dead = new Set(blocked.map(([x, y]) => `${x},${y}`));
  const occ = new Set();
  const fits = (cells, ox, oy) =>
    cells.every(([x, y]) => {
      const gx = ox + x, gy = oy + y;
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return false;
      if (dead.has(`${gx},${gy}`) || occ.has(`${gx},${gy}`)) return false;
      return true;
    });
  const place = (cells, ox, oy) => cells.forEach(([x, y]) => occ.add(`${ox + x},${oy + y}`));
  const unplace = (cells, ox, oy) => cells.forEach(([x, y]) => occ.delete(`${ox + x},${oy + y}`));
  const rec = (i) => {
    if (i === items.length) return true;
    const cellSets = allowRotate ? sets[i] : [sets[i][0]];
    for (const cells of cellSets) {
      const w = Math.max(...cells.map((c) => c[0])) + 1;
      const h = Math.max(...cells.map((c) => c[1])) + 1;
      for (let oy = 0; oy + h <= rows; oy++) {
        for (let ox = 0; ox + w <= cols; ox++) {
          if (!fits(cells, ox, oy)) continue;
          place(cells, ox, oy);
          if (rec(i + 1)) return true;
          unplace(cells, ox, oy);
        }
      }
    }
    return false;
  };
  return rec(0);
}

const protoById = new Map(PROTO.map((l) => [l.id, l]));
let bad = 0;
for (const lv of CH1.levels) {
  const p = protoById.get(lv.id);
  if (!p) { console.log(`[FAIL] ${lv.id} 原型里没有这一关`); bad++; continue; }
  const a = JSON.stringify({ n: lv.name, m: lv.mech, w: lv.win, pr: lv.prompt });
  const b = JSON.stringify({ n: p.name, m: p.mech, w: p.win, pr: p.prompt });
  if (a !== b) { console.log(`[FAIL] ${lv.id} 数据与原型不一致`); bad++; }
}
console.log(`[数据同源] 关卡数 ${CH1.levels.length}（应为 10），不一致 ${bad} 处`);

let packs = 0;
for (const lv of CH1.levels) {
  const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
  stages.forEach((st, si) => {
    if (st.type !== 'pack') return;
    packs++;
    const tag = `${lv.id}${si ? '·stage' + (si + 1) : ''}`;
    const withRot = solvePack(st, { allowRotate: true });
    const noRot = solvePack(st, { allowRotate: false });
    const itemArea = st.items.reduce((s, it) => s + it.shape.length, 0);
    const blockedArea = (st.blocked || []).length;
    const free = st.cols * st.rows - blockedArea - itemArea;
    const ok = withRot && !noRot && free >= 1 && free <= 2;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${tag} [${st.cols}x${st.rows}] 件${st.items.length} 死${blockedArea} 可用空格${free} 可解:${withRot} 只许初始朝向可解:${noRot}`);
    if (!ok) bad++;
  });
}
console.log(`[装箱复核] ${packs} 段（应为 6），问题 ${bad} 处`);
console.log(bad === 0 ? 'INDEPENDENT OK' : 'INDEPENDENT FAILED');
process.exit(bad === 0 ? 0 : 1);
