/* 骨架逻辑冒烟测试：node game/tests/smoke.mjs
 * 仅使用 node:assert / node:fs，无第三方依赖。
 */
import assert from 'node:assert';
import fs from 'node:fs';
import '../data/ch1.js';
import '../js/engine-pack.js';
import '../js/engine-seq.js';
import '../js/engine-timing.js';
import '../js/store.js';

const SG = globalThis.SG;
const { CH1, EnginePack, EngineSeq, EngineTiming, Store } = SG;
const LEVELS = CH1.levels;

function packBoards() {
  const out = [];
  for (const lv of LEVELS) {
    const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
    stages.forEach((st, si) => {
      if (st.type === 'pack') {
        out.push({ lv, st, tag: lv.id + (si ? '·stage' + (si + 1) : '') });
      }
    });
  }
  return out;
}

function seqStages() {
  const out = [];
  for (const lv of LEVELS) {
    const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
    stages.forEach((st, si) => {
      if (st.type === 'seq') {
        out.push({ lv, st, tag: lv.id + (si ? '·stage' + (si + 1) : '') });
      }
    });
  }
  return out;
}

function timingStages() {
  const out = [];
  for (const lv of LEVELS) {
    const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
    stages.forEach((st, si) => {
      if (st.type === 'timing') {
        out.push({ lv, st, tag: lv.id + (si ? '·stage' + (si + 1) : '') });
      }
    });
  }
  return out;
}

try {
  /* 1. 数据完整性 */
  assert.strictEqual(LEVELS.length, 10, '第 1 章应有 10 关');
  LEVELS.forEach((lv, i) => {
    assert.strictEqual(lv.id, '1-' + (i + 1), '关卡 id 不连续: ' + lv.id);
    for (const k of ['name', 'prompt', 'win']) {
      assert.ok(typeof lv[k] === 'string' && lv[k].length > 0, lv.id + ' 缺少 ' + k);
    }
    assert.ok(lv.mech && typeof lv.mech.type === 'string', lv.id + ' 缺少 mech');
    if (lv.mech.type === 'combo') {
      assert.ok(Array.isArray(lv.mech.stages) && lv.mech.stages.length === 2, lv.id + ' 组合关应有 2 段');
    }
  });
  for (const { st, tag } of packBoards()) {
    const free = EnginePack.freeCells(st);
    assert.ok(free === 1 || free === 2, tag + ' 可用空格=' + free + '，应为 1 或 2');
    assert.ok(st.items.length > 0, tag + ' 没有物件');
    for (const [x, y] of st.blocked || []) {
      assert.ok(x >= 0 && y >= 0 && x < st.cols && y < st.rows, tag + ' 死格越界');
    }
  }
  console.log('[1/7] 数据完整性 OK');

  /* 2. 装箱可解性 */
  for (const { st, tag } of packBoards()) {
    const res = EnginePack.solvePack(st, { canonicalOnly: false });
    assert.ok(res.solutions > 0, tag + ' 装箱无解');
  }
  console.log('[2/7] 装箱可解性 OK');

  /* 3. 必须旋转（只许初始朝向必须无解） */
  for (const { st, tag } of packBoards()) {
    const res = EnginePack.solvePack(st, { canonicalOnly: true });
    assert.strictEqual(res.solutions, 0, tag + ' 只许初始朝向也有解（必须旋转约束不成立）');
  }
  console.log('[3/7] 必须旋转 OK');

  /* 4. 顺序逻辑 */
  for (const { st, tag } of seqStages()) {
    let s = EngineSeq.createSeq(st);
    st.correct.forEach((k, i) => {
      const r = s.click(k);
      assert.strictEqual(r.ok, true, tag + ' 正确序列第 ' + (i + 1) + ' 步失败');
      assert.strictEqual(r.completed, i === st.correct.length - 1, tag + ' 完成标记不对');
    });
    assert.strictEqual(s.completed, true, tag + ' 正确序列未通关');

    s = EngineSeq.createSeq(st);
    const trap = st.steps.find((x) => !st.correct.includes(x.k));
    if (trap) {
      const r1 = s.click(trap.k);
      assert.strictEqual(r1.ok, false, tag + ' 陷阱应判错');
      assert.strictEqual(r1.trap, true, tag + ' 陷阱标记不对');
      assert.strictEqual(s.isDisabled(trap.k), true, tag + ' 陷阱应永久不可用');
      const wrongBefore = s.wrongTaps;
      const r2 = s.click(trap.k);
      assert.strictEqual(r2.ignored, true, tag + ' 陷阱二次点击应被忽略');
      assert.strictEqual(s.wrongTaps, wrongBefore, tag + ' 陷阱二次点击不应再计错');
      assert.strictEqual(s.idx, 0, tag + ' 陷阱不应推进');
    }
    if (st.correct.length > 1) {
      const outOfOrder = st.correct[st.correct.length - 1];
      const r = s.click(outOfOrder);
      assert.strictEqual(r.ok, false, tag + ' 乱序正确按钮应判错');
      assert.strictEqual(r.trap, false, tag + ' 乱序正确按钮不是陷阱');
      assert.strictEqual(s.isDisabled(outOfOrder), false, tag + ' 乱序正确按钮应仍可点');
    }
    for (const k of st.correct) {
      const r = s.click(k);
      assert.strictEqual(r.ok, true, tag + ' 错一次后补对失败');
    }
    assert.strictEqual(s.completed, true, tag + ' 错一次后补对仍应通关');
  }
  console.log('[4/7] 顺序逻辑 OK');

  /* 5. 时机逻辑 */
  for (const { st, tag } of timingStages()) {
    const bounds = EngineTiming.windowBounds(st);
    assert.ok(bounds.start >= 0 && bounds.end <= 100 && bounds.end > bounds.start, tag + ' 窗口范围异常');
    assert.ok(bounds.center > 50 && bounds.center < 100, tag + ' 窗口应在中间偏右');

    let s = EngineTiming.createTiming(st);
    s.pos = 0;
    assert.ok(!EngineTiming.isInWindow(s, s.pos), tag + ' 0 应在窗口外');
    let r = EngineTiming.tap(s);
    assert.strictEqual(r.hit, false, tag + ' 窗口外应判空');
    assert.strictEqual(s.hits, 0, tag + ' 点空后计数应归零');

    s.pos = (bounds.start + bounds.end) / 2;
    r = EngineTiming.tap(s);
    assert.strictEqual(r.hit, true, tag + ' 窗口内应命中');
    assert.strictEqual(s.hits, 1, tag + ' 命中计数不对');

    if (st.hits > 1) {
      s.pos = 0;
      r = EngineTiming.tap(s);
      assert.strictEqual(r.hit, false, tag + ' 第二次点空应判空');
      assert.strictEqual(s.hits, 0, tag + ' 点空后计数应归零');
      for (let i = 0; i < st.hits; i++) {
        s.pos = (bounds.start + bounds.end) / 2;
        r = EngineTiming.tap(s);
        assert.strictEqual(r.hit, true, tag + ' 第 ' + (i + 1) + ' 次命中失败');
        assert.strictEqual(r.completed, i === st.hits - 1, tag + ' 完成标记不对');
      }
      assert.strictEqual(s.completed, true, tag + ' 命中 ' + st.hits + ' 次后未通关');
    } else {
      assert.strictEqual(r.completed, true, tag + ' hits=1 命中后应通关');
    }

    const a = EngineTiming.createTiming(st);
    EngineTiming.advance(a, 1);
    assert.ok(Math.abs(a.pos - Math.min(100, st.speed)) < 1e-6, tag + ' advance 1s 位置不对');
    const b = EngineTiming.createTiming(st);
    EngineTiming.advance(b, 100 / st.speed + 0.1);
    assert.ok(b.pos >= 0 && b.pos <= 100, tag + ' 指针越界');
    assert.strictEqual(b.dir, -1, tag + ' 到达 100 后应反向');
  }
  console.log('[5/7] 时机逻辑 OK');

  /* 6. 存档 */
  const mem = Store.createMemoryStorage();
  const st = Store.createStore(mem);
  let loaded = st.loadSave();
  assert.strictEqual(loaded.reset, false, '空存档不应提示重置');
  assert.deepStrictEqual(loaded.save, { version: 1, unlocked: 1, cleared: [], cards: [], best: {} });
  let save = st.recordClear(loaded.save, '1-1', { levelIndex: 1, totalLevels: 10, timeMs: 16000, retries: 0 });
  st.saveSave(save);
  assert.strictEqual(save.unlocked, 2, '通关 1-1 后 unlocked 应为 2');
  assert.ok(save.cleared.includes('1-1'), 'cleared 应含 1-1');
  assert.deepStrictEqual(save.best['1-1'], { timeMs: 16000, retries: 0 });

  const reloaded = Store.createStore(mem).loadSave();
  assert.strictEqual(reloaded.reset, false);
  assert.strictEqual(reloaded.save.unlocked, 2);
  assert.deepStrictEqual(reloaded.save.cleared, ['1-1']);

  save = st.recordClear(reloaded.save, '1-1', { levelIndex: 1, totalLevels: 10, timeMs: 12000, retries: 1 });
  assert.strictEqual(save.cleared.length, 1, '重复通关不应重复计数');
  assert.strictEqual(save.unlocked, 2, '重复通关不应继续加解锁');
  assert.deepStrictEqual(save.best['1-1'], { timeMs: 12000, retries: 1 });

  const badMem = Store.createMemoryStorage();
  badMem.setItem(Store.SAVE_KEY, '{oops');
  const badLoaded = Store.createStore(badMem).loadSave();
  assert.strictEqual(badLoaded.reset, true, '坏 JSON 应重置');
  assert.strictEqual(badLoaded.save.version, 1);
  assert.strictEqual(badLoaded.save.unlocked, 1);

  const verMem = Store.createMemoryStorage();
  verMem.setItem(Store.SAVE_KEY, JSON.stringify({ version: 2, unlocked: 5, cleared: ['1-1'], cards: [], best: {} }));
  const verLoaded = Store.createStore(verMem).loadSave();
  assert.strictEqual(verLoaded.reset, true, '版本不兼容应重置');
  assert.strictEqual(verLoaded.save.unlocked, 1);

  let allSave = { version: 1, unlocked: 1, cleared: [], cards: [], best: {} };
  for (let i = 1; i <= 10; i++) {
    allSave = st.recordClear(allSave, '1-' + i, { levelIndex: i, totalLevels: 10, timeMs: 1000 * i, retries: 0 });
  }
  assert.ok(allSave.cards.includes('ch1-memory'), '10 关全清后应写入回忆卡');
  assert.strictEqual(allSave.unlocked, 10, '通关 1-10 后 unlocked 应封顶 10');

  const defStore = Store.createStore();
  assert.strictEqual(defStore.loadSave().save.unlocked, 1, 'Node 下默认存储应降级为内存');
  console.log('[6/7] 存档 OK');

  /* 7. 埋点 */
  const tMem = Store.createMemoryStorage();
  const tStore = Store.createStore(tMem);
  const e1 = tStore.beginAttempt('1-1', 1000);
  assert.deepStrictEqual(e1, {
    levelId: '1-1',
    attemptNo: 1,
    enterTs: 1000,
    exitTs: null,
    retries: 0,
    wrongTaps: 0,
    restarts: 0,
    completed: false,
  });
  let tel = tStore.loadTelemetry();
  assert.strictEqual(tel.length, 1, '进关应 push 一条埋点');
  for (const k of ['levelId', 'attemptNo', 'enterTs', 'exitTs', 'retries', 'wrongTaps', 'restarts', 'completed']) {
    assert.ok(Object.prototype.hasOwnProperty.call(tel[0], k), '埋点缺字段 ' + k);
  }
  e1.retries = 2;
  e1.wrongTaps = 3;
  e1.restarts = 1;
  tStore.endAttempt(e1, { exitTs: 5000, completed: true });
  tel = tStore.loadTelemetry();
  assert.strictEqual(tel[0].exitTs, 5000, '退出应补 exitTs');
  assert.strictEqual(tel[0].completed, true);
  assert.strictEqual(tel[0].retries, 2);
  assert.strictEqual(tel[0].wrongTaps, 3);
  assert.strictEqual(tel[0].restarts, 1);

  const e2 = tStore.beginAttempt('1-1', 6000);
  assert.strictEqual(e2.attemptNo, 2, '再次进关 attemptNo 应递增');
  assert.strictEqual(tStore.loadTelemetry().length, 2);
  const exported = JSON.parse(tStore.exportTelemetry());
  assert.ok(Array.isArray(exported) && exported.length === 2, '导出内容应为埋点数组');
  console.log('[7/7] 埋点 OK');

  /* 附加：确认交付文件存在（node:fs 仅用于此检查） */
  for (const rel of ['../index.html', '../css/app.css', '../js/main.js', '../js/ui.js', '../data/ch1.js']) {
    const url = new URL(rel, import.meta.url);
    assert.ok(fs.existsSync(url), '缺少文件 ' + rel);
  }

  console.log('SMOKE OK');
  process.exit(0);
} catch (err) {
  console.error('SMOKE FAIL:', err && err.stack ? err.stack : String(err));
  process.exit(1);
}
