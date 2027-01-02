/* 骨架逻辑冒烟测试：node game/tests/smoke.mjs
 * 仅使用 node:assert / node:fs，无第三方依赖。
 * 覆盖：数据完整性、装箱可解性/必须旋转、拖拽吸附与 isSolved、顺序逻辑、时机（冷却+收紧）、存档、埋点、章节注册表。
 */
import assert from 'node:assert';
import fs from 'node:fs';
import '../data/ch1.js';
import '../data/ch2.js';
import '../data/ch3.js';
import '../data/ch4.js';
import '../data/ch5.js';
import '../data/chapters.js';
import '../data/recaps.js';
import '../data/finale.js';
import '../js/engine-pack.js';
import '../js/engine-seq.js';
import '../js/engine-timing.js';
import '../js/store.js';

const SG = globalThis.SG;
const { EnginePack, EngineSeq, EngineTiming, Store, Chapters } = SG;
const ENTRIES = Chapters.all();
const LEVELS = ENTRIES.map((e) => e.level);
const FIRST_ID = LEVELS[0].id;
const SECOND_ID = LEVELS[1].id;

function collect(type) {
  const out = [];
  for (const lv of LEVELS) {
    const stages = lv.mech.type === 'combo' ? lv.mech.stages : [lv.mech];
    stages.forEach((st, si) => {
      if (st.type === type) out.push({ lv, st, tag: lv.id + (si ? '·stage' + (si + 1) : '') });
    });
  }
  return out;
}
const packBoards = () => collect('pack');
const seqStages = () => collect('seq');
const timingStages = () => collect('timing');

/* 用引擎自带的求解器找一组解（drag 断言要用它构造合法落位） */
function findSolution(st) {
  const items = st.items;
  const ors = items.map((it) => EnginePack.orientations(it.shape));
  /* orientations 是按逆时针枚举的集合；UI 的 rot 是 rotateShape 的顺时针次数，
     这里把每个朝向换算成对应的顺时针次数，否则解会被 isSolved 判为非法 */
  const rotTimes = items.map((it) => ors[items.indexOf(it)].map((o) => {
    for (let r = 0; r < 4; r++) {
      if (EnginePack.sig(EnginePack.rotateShape(it.shape, r)) === EnginePack.sig(o)) return r;
    }
    throw new Error('朝向找不到顺时针次数');
  }));
  const occ = new Set((st.blocked || []).map(([x, y]) => EnginePack.key(x, y)));
  const out = [];
  function rec(i) {
    if (i === items.length) return true;
    for (let oi = 0; oi < ors[i].length; oi++) {
      const shape = ors[i][oi];
      const rot = rotTimes[i][oi];
      const bb = EnginePack.bbox(shape);
      for (let y = 0; y + bb.h <= st.rows; y++) {
        for (let x = 0; x + bb.w <= st.cols; x++) {
          if (!EnginePack.canPlace(st, shape, x, y, occ)) continue;
          const cells = EnginePack.placeCells(shape, x, y).map(([cx, cy]) => EnginePack.key(cx, cy));
          cells.forEach((k) => occ.add(k));
          out[i] = { x, y, rot };
          if (rec(i + 1)) return true;
          cells.forEach((k) => occ.delete(k));
        }
      }
    }
    return false;
  }
  return rec(0) ? out : null;
}

try {
  /* 1. 数据完整性 + 章节注册表（多章通用：遍历注册表，不写死章号/关数） */
  assert.strictEqual(ENTRIES.length, LEVELS.length, '注册表展平结果与关卡数不一致');
  ENTRIES.forEach((e, i) => {
    assert.strictEqual(e.globalIndex, i, 'globalIndex 应按全局顺序递增');
  });
  assert.ok(Chapters.list.length >= 1, '至少要有一个章节');
  assert.ok(Chapters.chapterOf('ch1'), 'chapterOf 应能查到 ch1');
  for (const ch of Chapters.list) {
    const data = SG[ch.source];
    assert.ok(data && Array.isArray(data.levels) && data.levels.length > 0, ch.id + ' 缺少章节关卡数据');
    const chEntries = ENTRIES.filter((e) => e.chapter.id === ch.id);
    assert.strictEqual(chEntries.length, data.levels.length, ch.id + ' 注册表展平关数与该章关卡数不一致');
    data.levels.forEach((lv, i) => {
      assert.strictEqual(lv.id, ch.num + '-' + (i + 1), '关卡 id 不连续: ' + lv.id);
      for (const k of ['name', 'prompt', 'win']) {
        assert.ok(typeof lv[k] === 'string' && lv[k].length > 0, lv.id + ' 缺少 ' + k);
      }
      assert.ok(lv.win.length <= 40, lv.id + ' 结算文案超过 40 字（04 §6 约定）: ' + lv.win.length);
      assert.ok(lv.mech && typeof lv.mech.type === 'string', lv.id + ' 缺少 mech');
      if (lv.mech.type === 'combo') {
        assert.ok(Array.isArray(lv.mech.stages) && lv.mech.stages.length >= 2 && lv.mech.stages.length <= 3, lv.id + ' 组合关应有 2~3 段');
        assert.ok(lv.mech.stages.slice(1).every(function (s) { return !!s.prompt; }), lv.id + ' 组合关第 2 段起都应有 stage prompt');
      }
    });
  }
  for (const { st, tag } of packBoards()) {
    const free = EnginePack.freeCells(st);
    assert.ok(free === 1 || free === 2, tag + ' 可用空格=' + free + '，应为 1 或 2');
    const blockedCount = (st.blocked || []).length;
    assert.ok(blockedCount >= 1 && blockedCount <= 3, tag + ' 死格应 1~3 个，实际 ' + blockedCount);
    assert.ok(st.items.length > 0, tag + ' 没有物件');
    for (const [x, y] of st.blocked || []) {
      assert.ok(x >= 0 && y >= 0 && x < st.cols && y < st.rows, tag + ' 死格越界');
    }
    if (st.deadStyle === 'center') {
      assert.ok(
        (st.blocked || []).some(([x, y]) => x > 0 && x < st.cols - 1 && y > 0 && y < st.rows - 1),
        tag + ' center 风格应至少有一个非边界死格'
      );
    }
    if (st.deadStyle === 'corner') {
      assert.ok(
        (st.blocked || []).every(([x, y]) => x === 0 || x === st.cols - 1 || y === 0 || y === st.rows - 1),
        tag + ' corner 风格死格应全部贴边'
      );
    }
  }
  console.log('[1/8] 数据完整性 OK');

  /* 2. 装箱可解性 */
  for (const { st, tag } of packBoards()) {
    const res = EnginePack.solvePack(st, { canonicalOnly: false });
    assert.ok(res.solutions > 0, tag + ' 装箱无解');
  }
  console.log('[2/8] 装箱可解性 OK');

  /* 3. 必须旋转（只许初始朝向必须无解） */
  for (const { st, tag } of packBoards()) {
    const res = EnginePack.solvePack(st, { canonicalOnly: true });
    assert.strictEqual(res.solutions, 0, tag + ' 只许初始朝向也有解（必须旋转约束不成立）');
  }
  console.log('[3/8] 必须旋转 OK');

  /* 4. 拖拽手感：解 → isSolved 为真；每件摆到解的位置时 previewForDrag 应吸附到该格 */
  for (const { st, tag } of packBoards()) {
    const sol = findSolution(st);
    assert.ok(sol, tag + ' 没找到解');
    assert.strictEqual(EnginePack.isSolved(st, sol), true, tag + ' 正解应判通关');
    assert.strictEqual(EnginePack.isSolved(st, sol.map((p, i) => (i === 0 ? null : p))), false,
      tag + ' 缺一件不应判通关');
    sol.forEach((p, i) => {
      const shape = EnginePack.rotateShape(st.items[i].shape, p.rot);
      const bb = EnginePack.bbox(shape);
      const center = { x: p.x + bb.w / 2, y: p.y + bb.h / 2 };
      const occ = new Set();
      sol.forEach((q, j) => {
        if (j === i) return;
        const s2 = EnginePack.rotateShape(st.items[j].shape, q.rot);
        for (const [dx, dy] of s2) occ.add(EnginePack.key(q.x + dx, q.y + dy));
      });
      const pv = EnginePack.previewForDrag(st, i, p.rot, center, occ, center);
      assert.strictEqual(pv.snap, true, tag + ' 第 ' + i + ' 件在正解位置应吸附');
      assert.ok(pv.nearest, tag + ' 第 ' + i + ' 件应找到最近落点');
      assert.strictEqual(pv.nearest.x, p.x, tag + ' 第 ' + i + ' 件吸附 x 不对');
      assert.strictEqual(pv.nearest.y, p.y, tag + ' 第 ' + i + ' 件吸附 y 不对');
    });
    const off = EnginePack.previewForDrag(st, 0, 0, { x: 999, y: 999 }, new Set(), { x: 999, y: 999 });
    assert.strictEqual(off.snap, false, tag + ' 离板很远的指针不应吸附');
  }
  /* 旋转方向一致性：UI 的 rotateShape 与求解器的 orientations 必须是同一个四向集合 */
  for (const { st, tag } of packBoards()) {
    for (const it of st.items) {
      const uiSet = [0, 1, 2, 3].map((r) => EnginePack.sig(EnginePack.rotateShape(it.shape, r)));
      const engineSet = EnginePack.orientations(it.shape).map((s) => EnginePack.sig(s));
      assert.deepStrictEqual([...new Set(uiSet)].sort(), [...new Set(engineSet)].sort(),
        tag + ' rotateShape 与 orientations 朝向集合不一致');
    }
  }
  console.log('[4/8] 拖拽吸附与 isSolved OK');

  /* 5. 顺序逻辑 */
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
  console.log('[5/8] 顺序逻辑 OK');

  /* 6. 时机逻辑：中心 50、冷却 160ms、命中后收紧 */
  for (const { st, tag } of timingStages()) {
    let bounds = EngineTiming.windowBounds(st);
    assert.strictEqual(bounds.center, 50, tag + ' 窗口中心应为 50');
    assert.ok(bounds.start >= 0 && bounds.end <= 100 && bounds.end > bounds.start, tag + ' 窗口范围异常');

    let s = EngineTiming.createTiming(st);
    let t = 1000;
    s.pos = 0;
    assert.ok(!EngineTiming.isInWindow(s, s.pos), tag + ' 0 应在窗口外');
    let r = EngineTiming.tap(s, t);
    assert.strictEqual(r.hit, false, tag + ' 窗口外应判空');
    assert.strictEqual(s.hits, 0, tag + ' 点空后计数应归零');
    r = EngineTiming.tap(s, t + 10);
    assert.strictEqual(r.ignored, true, tag + ' 冷却期内的连点应被忽略');
    assert.strictEqual(s.wrongTaps, 1, tag + ' 冷却期连点不应重复计错');

    t += EngineTiming.LOCK_MS + 1;
    s.pos = (bounds.start + bounds.end) / 2;
    r = EngineTiming.tap(s, t);
    assert.strictEqual(r.hit, true, tag + ' 窗口内应命中');
    assert.strictEqual(s.hits, 1, tag + ' 命中计数不对');
    const w1 = s.windowPct;
    const v1 = s.speed;
    if (st.hits > 1) {
      assert.ok(w1 < st.windowPct, tag + ' 命中后窗口应收窄');
      assert.ok(v1 > st.speed, tag + ' 命中后速度应加快');
      r = EngineTiming.tap(s, t + 1);
      assert.strictEqual(r.ignored, true, tag + ' 命中后的连点必须被锁住（骨架 bug 回归点）');
      assert.strictEqual(s.hits, 1, tag + ' 连点不应累加命中');

      t += EngineTiming.LOCK_MS + 1;
      s.pos = 0;
      r = EngineTiming.tap(s, t);
      assert.strictEqual(r.hit, false, tag + ' 第二次点空应判空');
      assert.strictEqual(s.hits, 0, tag + ' 点空后计数应归零');

      let guard = 0;
      while (!s.completed && guard++ < 50) {
        t += EngineTiming.LOCK_MS + 1;
        const b = EngineTiming.windowBounds(s);
        s.pos = (b.start + b.end) / 2;
        r = EngineTiming.tap(s, t);
        assert.strictEqual(r.hit, true, tag + ' 收紧后再命中失败');
      }
      assert.strictEqual(s.completed, true, tag + ' 命中 ' + st.hits + ' 次后未通关');
      bounds = EngineTiming.windowBounds(s);
      assert.ok(bounds.width >= EngineTiming.MIN_WINDOW_PCT, tag + ' 窗口收窄不应低于下限');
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
  console.log('[6/8] 时机逻辑（冷却 + 收紧）OK');

  /* 7. 存档 */
  const mem = Store.createMemoryStorage();
  const store = Store.createStore(mem);
  assert.strictEqual(store.persistent, false, '内存存储应标记为不持久');
  let loaded = store.loadSave();
  assert.strictEqual(loaded.reset, false, '空存档不应提示重置');
  assert.deepStrictEqual(loaded.save, { version: 1, unlocked: 1, cleared: [], cards: [], best: {} });
  const TOTAL = ENTRIES.length;
  let save = store.recordClear(loaded.save, FIRST_ID, {
    levelIndex: 1, totalLevels: TOTAL, timeMs: 16000, retries: 0,
  });
  store.saveSave(save);
  assert.strictEqual(save.unlocked, 2, '通关 ' + FIRST_ID + ' 后 unlocked 应为 2');
  assert.ok(save.cleared.includes(FIRST_ID), 'cleared 应含 ' + FIRST_ID);
  assert.deepStrictEqual(save.best[FIRST_ID], { timeMs: 16000, retries: 0 });
  assert.deepStrictEqual(save.cards, [], '非章末关不发回忆卡');

  const reloaded = Store.createStore(mem).loadSave();
  assert.strictEqual(reloaded.reset, false);
  assert.strictEqual(reloaded.save.unlocked, 2);
  assert.deepStrictEqual(reloaded.save.cleared, [FIRST_ID]);

  save = store.recordClear(reloaded.save, FIRST_ID, { levelIndex: 1, totalLevels: TOTAL, timeMs: 12000, retries: 1 });
  assert.strictEqual(save.cleared.length, 1, '重复通关不应重复计数');
  assert.strictEqual(save.unlocked, 2, '重复通关不应继续加解锁');
  assert.deepStrictEqual(save.best[FIRST_ID], { timeMs: 12000, retries: 1 });

  const badMem = Store.createMemoryStorage();
  badMem.setItem(Store.SAVE_KEY, '{oops');
  const badLoaded = Store.createStore(badMem).loadSave();
  assert.strictEqual(badLoaded.reset, true, '坏 JSON 应重置');
  assert.strictEqual(badLoaded.save.version, 1);
  assert.strictEqual(badLoaded.save.unlocked, 1);

  const verMem = Store.createMemoryStorage();
  verMem.setItem(Store.SAVE_KEY, JSON.stringify({ version: 2, unlocked: 5, cleared: [FIRST_ID], cards: [], best: {} }));
  const verLoaded = Store.createStore(verMem).loadSave();
  assert.strictEqual(verLoaded.reset, true, '版本不兼容应重置');
  assert.strictEqual(verLoaded.save.unlocked, 1);

  let allSave = { version: 1, unlocked: 1, cleared: [], cards: [], best: {} };
  ENTRIES.forEach((e, i) => {
    allSave = store.recordClear(allSave, e.level.id, {
      levelIndex: i + 1, totalLevels: TOTAL, timeMs: 1000 * (i + 1), retries: 0, card: e.chapter.card,
    });
  });
  const lastCard = ENTRIES[ENTRIES.length - 1].chapter.card;
  assert.ok(allSave.cards.includes(lastCard.id), '全部关卡全清后应写入回忆卡');
  assert.strictEqual(allSave.unlocked, TOTAL, '通关最后一关后 unlocked 应封顶');

  /* 回忆卡按章发放，而不是等全 50 关清完：
     main.js 只在章末把该章卡片传进来（这里用同一判定复现），store 收到就入册并去重 */
  const isChapterEnd = (i) => !ENTRIES.slice(i + 1).some((x) => x.chapterIndex === ENTRIES[i].chapterIndex);
  let byChapter = { version: 1, unlocked: 1, cleared: [], cards: [], best: {} };
  const firstEndIdx = ENTRIES.findIndex((e, i) => e.chapterIndex === 0 && isChapterEnd(i));
  for (let i = 0; i < TOTAL; i++) {
    const e = ENTRIES[i];
    const end = isChapterEnd(i);
    byChapter = store.recordClear(byChapter, e.level.id, {
      levelIndex: i + 1, totalLevels: TOTAL, timeMs: 1000 * (i + 1), retries: 0, card: end ? e.chapter.card : null,
    });
    if (e.chapterIndex === 0 && !end) assert.strictEqual(byChapter.cards.length, 0, '第 1 章章末之前不应收回忆卡');
    if (end) assert.ok(byChapter.cards.includes(e.chapter.card.id), '第 ' + (e.chapterIndex + 1) + ' 章章末应当场收下该章回忆卡');
    if (i === firstEndIdx) {
      assert.deepStrictEqual(byChapter.cards, [ENTRIES[0].chapter.card.id], '第 1 章打完（全作第 ' + (firstEndIdx + 1) + ' 关）只收第 1 章一张卡');
    }
  }
  assert.strictEqual(byChapter.cards.length, Chapters.list.length, '五章跑完应正好五张回忆卡');
  assert.strictEqual(new Set(byChapter.cards).size, byChapter.cards.length, '回忆卡不应重复入册');
  const again = store.recordClear(byChapter, ENTRIES[firstEndIdx].level.id, {
    levelIndex: firstEndIdx + 1, totalLevels: TOTAL, timeMs: 500, retries: 0, card: ENTRIES[firstEndIdx].chapter.card,
  });
  assert.strictEqual(again.cards.length, Chapters.list.length, '重复通关章末关不应重复发卡');

  /* 第 13 轮补：老存档（第 13 轮之前打到后面的）章末关已通关但 cards 为空 → 启动时按 cleared 回填 */
  const chapterEndIndices = [];
  const seenCh = new Set();
  ENTRIES.forEach((e, i) => {
    if (isChapterEnd(i) && !seenCh.has(e.chapterIndex)) { seenCh.add(e.chapterIndex); chapterEndIndices.push(i); }
  });
  assert.strictEqual(chapterEndIndices.length, Chapters.list.length, '每章应正好有一个章末关');
  const oldFull = { version: 1, unlocked: TOTAL, cleared: ENTRIES.map((e) => e.level.id), cards: [], best: {} };
  assert.strictEqual(store.backfillChapterCards(oldFull, ENTRIES), true, '老存档 cards 为空时回填应报告有改动');
  assert.deepStrictEqual(oldFull.cards, Chapters.list.map((ch) => ch.card.id), '老存档回填应按章节顺序补齐五张卡');
  assert.strictEqual(store.backfillChapterCards(oldFull, ENTRIES), false, '已补齐后再回填不应再报改动');
  assert.strictEqual(oldFull.cards.length, Chapters.list.length, '回填不应重复发卡');

  const oldPartial = {
    version: 1,
    unlocked: chapterEndIndices[1] + 2,
    cleared: ENTRIES.slice(0, chapterEndIndices[1] + 1).map((e) => e.level.id),
    cards: [],
    best: {},
  };
  assert.strictEqual(store.backfillChapterCards(oldPartial, ENTRIES), true, '打到第 2 章章末的老存档应触发回填');
  assert.deepStrictEqual(oldPartial.cards, [Chapters.list[0].card.id, Chapters.list[1].card.id], '只回填已通关章末的卡，不提前发第 3 章');

  const oldMid = { version: 1, unlocked: 5, cleared: ENTRIES.slice(0, 4).map((e) => e.level.id), cards: [], best: {} };
  assert.strictEqual(store.backfillChapterCards(oldMid, ENTRIES), false, '章末关还没过就不该回填');
  assert.deepStrictEqual(oldMid.cards, [], '非章末进度不应产生回忆卡');

  const oldHasOne = { version: 1, unlocked: 11, cleared: ENTRIES.slice(0, chapterEndIndices[0] + 1).map((e) => e.level.id), cards: [Chapters.list[0].card.id], best: {} };
  assert.strictEqual(store.backfillChapterCards(oldHasOne, ENTRIES), false, '已有该章卡的老存档不应再改');
  assert.deepStrictEqual(oldHasOne.cards, [Chapters.list[0].card.id], '回填不应改动已有 cards');
  assert.strictEqual(store.backfillChapterCards({ version: 1 }, ENTRIES), false, '畸形存档输入应安全返回 false');

  const defStore = Store.createStore();
  assert.strictEqual(defStore.loadSave().save.unlocked, 1, 'Node 下默认存储应降级为内存');
  assert.strictEqual(defStore.persistent, false, 'Node 下应报告不持久');
  console.log('[7/8] 存档 OK');

  /* 8. 埋点（含环形上限与写失败不炸） */
  const tMem = Store.createMemoryStorage();
  const tStore = Store.createStore(tMem);
  const e1 = tStore.beginAttempt(FIRST_ID, 1000);
  assert.deepStrictEqual(e1, {
    levelId: FIRST_ID,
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

  const e2 = tStore.beginAttempt(FIRST_ID, 6000);
  assert.strictEqual(e2.attemptNo, 2, '再次进关 attemptNo 应递增');
  assert.strictEqual(tStore.loadTelemetry().length, 2);
  const exported = JSON.parse(tStore.exportTelemetry());
  assert.ok(Array.isArray(exported) && exported.length === 2, '导出内容应为埋点数组');

  for (let i = 0; i < Store.TELEMETRY_LIMIT + 20; i++) tStore.beginAttempt(SECOND_ID, 10000 + i);
  assert.strictEqual(tStore.loadTelemetry().length, Store.TELEMETRY_LIMIT, '埋点应封顶在 TELEMETRY_LIMIT');

  const throwingMem = Store.createMemoryStorage();
  let calls = 0;
  const failing = {
    getItem: (k) => throwingMem.getItem(k),
    removeItem: (k) => throwingMem.removeItem(k),
    clear: () => throwingMem.clear(),
    setItem: () => {
      calls++;
      if (calls > 3) throw new Error('QuotaExceededError');
      return throwingMem.setItem.apply(throwingMem, arguments);
    },
  };
  const failStore = Store.createStore(failing);
  failStore.beginAttempt(FIRST_ID, 1);
  failStore.endAttempt({ levelId: FIRST_ID, attemptNo: 1, enterTs: 1 }, { completed: true });
  assert.ok(true, '写存储失败不应抛到上层');
  console.log('[8/8] 埋点 OK');

  /* 附加：确认交付文件存在 */
  for (const rel of ['../index.html', '../css/app.css', '../js/main.js', '../js/ui.js', '../data/ch1.js', '../data/ch2.js', '../data/ch3.js', '../data/ch4.js', '../data/ch5.js', '../data/chapters.js', '../data/recaps.js', '../data/finale.js']) {
    const url = new URL(rel, import.meta.url);
    assert.ok(fs.existsSync(url), '缺少文件 ' + rel);
  }

  /* 附加：结局屏文本槽位不能空（文案外包后回填漏了会在这里炸） */
  const FIN = globalThis.SG.FINALE || {};
  for (const k of ['title', 'opener', 'note']) {
    assert.ok(typeof FIN[k] === 'string' && FIN[k].trim().length > 0, 'finale.' + k + ' 不能为空');
  }

  console.log('SMOKE OK');
  process.exit(0);
} catch (err) {
  console.error('SMOKE FAIL:', err && err.stack ? err.stack : String(err));
  process.exit(1);
}
