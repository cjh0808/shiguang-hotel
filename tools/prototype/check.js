/* 原型校验器：装箱关是否可解 + 紧不紧 + 是否"必须旋转"才能过
 * 用法：node check.js            只判可解
 *      ALL=1 node check.js       顺便数出解的数量
 */
const LEVELS = require('./levels.js');

function rot(shape) { return shape.map(([x, y]) => [y, -x]); }
function norm(shape) {
  const mx = Math.min(...shape.map((p) => p[0]));
  const my = Math.min(...shape.map((p) => p[1]));
  return shape.map(([x, y]) => [x - mx, y - my]);
}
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

/* canonicalOnly：只用玩家一开始看到的朝向（第一个） */
function solve(pack, canonicalOnly) {
  const { cols, rows, items } = pack;
  const occ = new Set((pack.blocked || []).map(([x, y]) => x + ',' + y));
  const key = (x, y) => x + ',' + y;
  let solutions = 0, nodes = 0;
  const order = items.map((_, i) => i).sort((a, b) => items[b].shape.length - items[a].shape.length);
  const orientations = items.map((it) => rots(it.shape));

  function rec(k) {
    nodes++;
    if (k === order.length) { solutions++; return; }
    const idx = order[k];
    const ors = canonicalOnly ? [orientations[idx][0]] : orientations[idx];
    for (const shape of ors) {
      const w = Math.max(...shape.map((p) => p[0])) + 1;
      const h = Math.max(...shape.map((p) => p[1])) + 1;
      for (let y = 0; y + h <= rows; y++) {
        for (let x = 0; x + w <= cols; x++) {
          let ok = true;
          for (const [dx, dy] of shape) if (occ.has(key(x + dx, y + dy))) { ok = false; break; }
          if (!ok) continue;
          for (const [dx, dy] of shape) occ.add(key(x + dx, y + dy));
          rec(k + 1);
          for (const [dx, dy] of shape) occ.delete(key(x + dx, y + dy));
          if (solutions >= 1 && process.env.ALL !== '1') return;
        }
      }
    }
  }
  rec(0);
  return { solutions, nodes };
}

let bad = 0;
for (const lv of LEVELS) {
  const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
  stages.forEach((st, si) => {
    if (st.type !== 'pack') return;
    const cap = st.cols * st.rows;
    const walls = (st.blocked || []).length;
    const used = st.items.reduce((s, it) => s + it.shape.length, 0);
    const free = cap - walls - used;
    const tag = `${lv.id}${si ? '·stage' + (si + 1) : ''} [${st.cols}x${st.rows}] 件${st.items.length} 占${used}+死${walls}/${cap}格 余${free}`;
    const any = solve(st, false);
    if (any.solutions === 0) { bad++; console.log('✗ 无解 ' + tag); return; }
    const noRot = solve(st, true);
    const needRot = noRot.solutions === 0;
    const warn = [];
    if (free < 1 || free > 2) warn.push('余量不在 1~2，偏松');
    if (!needRot) warn.push('不转也能过');
    if (any.nodes < 8) warn.push('太一眼看出来');
    console.log((warn.length ? '△ ' : '✓ ') + tag + `  必须旋转:${needRot ? '是' : '否'} 节点${any.nodes}` + (warn.length ? '  ← ' + warn.join('；') : ''));
    if (free < 1 || free > 2) bad++;
  });
}
if (!process.argv.includes('--quiet')) {
  const packCount = LEVELS.reduce((n, lv) => n + (lv.mech.type === 'combo' ? lv.mech.stages.filter((s) => s.type === 'pack').length : lv.mech.type === 'pack' ? 1 : 0), 0);
  console.log(bad ? `\n共 ${bad} 处要改` : `\n${packCount} 个装箱段：全部可解、余量 1~2 格`);
}
process.exit(bad ? 1 : 0);
