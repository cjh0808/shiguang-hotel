/* 原型静态校验：语法 + 数据一致性 + 文案完整性 */
const fs = require('fs');
const path = require('path');
const dir = __dirname;

// 1) 抽出 index.html 里的内联脚本，交给 new Function 做语法检查
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('✗ 没找到内联脚本'); process.exit(1); }
try {
  new Function(m[1]);
  console.log('✓ index.html 内联脚本语法通过');
} catch (e) {
  console.error('✗ 内联脚本语法错误:', e.message);
  process.exit(1);
}

// 2) 关卡数据一致性
const LEVELS = require('./levels.js');
let bad = 0;
const ids = new Set();
for (const lv of LEVELS) {
  if (ids.has(lv.id)) { console.error('✗ 重复关卡 id', lv.id); bad++; }
  ids.add(lv.id);
  if (!lv.prompt || !lv.win) { console.error('✗ 缺文案', lv.id); bad++; }
  const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
  stages.forEach((st) => {
    if (st.type === 'seq') {
      const keys = st.steps.map((s) => s.k);
      for (const k of st.correct) {
        if (!keys.includes(k)) { console.error('✗ 顺序关引用了不存在的步骤', lv.id, k); bad++; }
      }
      if (new Set(keys).size !== keys.length) { console.error('✗ 顺序关步骤 key 重复', lv.id); bad++; }
      const traps = keys.length - st.correct.length;
      console.log(`  ${lv.id} 顺序关：${st.correct.length} 步 + ${traps} 个陷阱`);
    }
    if (st.type === 'pack') {
      const used = st.items.reduce((s, it) => s + it.shape.length, 0);
      const walls = (st.blocked || []).length;
      if (used + walls > st.cols * st.rows) { console.error('✗ 装箱关物件超出格子', lv.id); bad++; }
      (st.blocked || []).forEach(([x, y]) => {
        if (x < 0 || y < 0 || x >= st.cols || y >= st.rows) { console.error('✗ 死角越界', lv.id, x, y); bad++; }
      });
      st.items.forEach((it) => {
        if (!it.label || !it.color) { console.error('✗ 装箱物件缺 label/color', lv.id); bad++; }
      });
    }
    if (st.type === 'timing') {
      if (st.windowPct <= 4 || st.windowPct > 30) { console.error('✗ 时机关窗口异常', lv.id, st.windowPct); bad++; }
    }
  });
}
console.log(bad ? `\n共 ${bad} 处问题` : `\n关卡数据一致（${LEVELS.length} 关）`);
process.exit(bad ? 1 : 0);
