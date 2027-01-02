/* 启动、路由（主界面 / 选关 / 设置 / 关卡 / 结算）、关卡流程与埋点 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const UI = SG.UI;
  const Store = SG.Store;
  function registry() {
    return SG.Chapters.all();
  }
  function levelsAll() {
    return registry().map((e) => e.level);
  }
  function totalLevels() {
    return levelsAll().length;
  }

  let app = null;
  let store = null;
  let save = null;
  let resetNotice = false;
  let persistenceNotice = false;
  let screen = 'main';
  let session = null;
  let activeAttempt = null;
  let hintTimer = 0;
  let promptNode = null;

  function clearHintTimer() {
    if (hintTimer) {
      clearTimeout(hintTimer);
      hintTimer = 0;
    }
  }

  function showHint(msg, bad) {
    if (!session || !session.hintEl) return;
    clearHintTimer();
    session.hintEl.textContent = msg || '';
    session.hintEl.classList.toggle('bad', !!bad);
    if (msg) {
      /* 长句（比如"都放进去了，但还不对……"）多给一点时间读完 */
      const ms = msg.length > 12 ? 2400 : 1400;
      hintTimer = setTimeout(() => {
        if (session && session.hintEl) {
          session.hintEl.textContent = '';
          session.hintEl.classList.remove('bad');
        }
        hintTimer = 0;
      }, ms);
    }
  }

  function sfx(name) {
    if (SG.Sound && SG.Sound.play) SG.Sound.play(name);
  }
  function buzz(pattern) {
    if (SG.Sound && SG.Sound.haptic) SG.Sound.haptic(pattern);
  }

  function finalizeAttempt(completed) {
    if (!activeAttempt) return;
    const entry = activeAttempt;
    activeAttempt = null;
    if (session) {
      entry.retries = session.retries;
      entry.wrongTaps = session.wrongTaps;
      entry.restarts = session.restarts;
    }
    store.endAttempt(entry, {
      exitTs: Date.now(),
      completed: !!completed,
      retries: entry.retries,
      wrongTaps: entry.wrongTaps,
      restarts: entry.restarts,
    });
  }

  function cleanupSession() {
    clearHintTimer();
    if (promptNode) {
      UI.hidePrompt(promptNode);
      promptNode = null;
    }
    if (session) {
      if (session.controller && session.controller.destroy) session.controller.destroy();
      session.timers.forEach(clearTimeout);
      session.timers.length = 0;
      session = null;
    }
  }

  function getStages(level) {
    return level.mech.type === 'combo' ? level.mech.stages : [level.mech];
  }

  function showMain() {
    finalizeAttempt(false);
    cleanupSession();
    screen = 'main';
    UI.clear(app);
    const all = registry();
    const levels = levelsAll();
    const total = levels.length;
    const clearedCount = levels.filter((lv) => save.cleared.includes(lv.id)).length;
    const allCleared = total > 0 && clearedCount >= total;
    const curIdx = allCleared ? Math.max(0, total - 1) : Math.max(0, Math.min(total - 1, (save.unlocked || 1) - 1));
    const curEntry = all[curIdx] || null;
    const curChapter = curEntry ? curEntry.chapter : { num: 1, title: '' };
    const curLevel = curEntry ? curEntry.level : null;
    const wrap = UI.el('div', 'screen main-screen');
    wrap.appendChild(UI.el('h1', 'game-title', '拾光旅馆'));
    /* 副标题跟着进度走：以前恒显示第 1 章，玩到第 4 章的人回主界面还以为存档丢了 */
    wrap.appendChild(UI.el('p', 'game-sub', allCleared
      ? '全 ' + SG.Chapters.list.length + ' 章已通关'
      : '第 ' + curChapter.num + ' 章 · ' + curChapter.title));
    if (resetNotice) wrap.appendChild(UI.el('p', 'notice', '存档已重置'));
    if (persistenceNotice) wrap.appendChild(UI.el('p', 'notice', '当前环境不保存进度（关闭页面后需重新开始）'));
    wrap.appendChild(UI.el('p', 'progress', '已通关 ' + clearedCount + ' / ' + total));

    const contLabel = allCleared ? '从头再玩' : (curLevel ? '继续 · ' + curLevel.id + ' ' + curLevel.name : '继续');
    const cont = UI.el('button', 'primary big', contLabel);
    cont.type = 'button';
    cont.addEventListener('click', () => {
      sfx('tap');
      const idx = allCleared ? 0 : Math.max(0, Math.min(total - 1, (save.unlocked || 1) - 1));
      startLevel(idx);
    });
    const sel = UI.el('button', 'big', '选关');
    sel.type = 'button';
    sel.addEventListener('click', () => { sfx('tap'); showSelect(); });
    const set = UI.el('button', 'big', '设置');
    set.type = 'button';
    set.addEventListener('click', () => { sfx('tap'); showSettings(); });
    wrap.appendChild(cont);
    wrap.appendChild(sel);
    wrap.appendChild(set);
    app.appendChild(wrap);
  }

  function showSelect() {
    finalizeAttempt(false);
    cleanupSession();
    screen = 'select';
    UI.clear(app);
    const wrap = UI.el('div', 'screen select-screen');
    const head = UI.el('header', 'page-head');
    const back = UI.el('button', 'ghost small', '‹ 主界面');
    back.type = 'button';
    back.addEventListener('click', () => { sfx('tap'); showMain(); });
    head.appendChild(back);
    head.appendChild(UI.el('h2', 'page-title', '选关'));
    wrap.appendChild(head);

    // 按"章"铺，不是按"关"铺：以前拿扁平表 forEach，每关都重铺一遍整章，
    // 5 章 × 10 关会画出 50 个章头 / 500 个格子（2026-12-26 ui-check 抓到）。
    let offset = 0;
    SG.Chapters.list.forEach((ch) => {
      const chLevels = SG[ch.source] && SG[ch.source].levels;
      if (!Array.isArray(chLevels) || !chLevels.length) return;
      const doneInCh = chLevels.filter((lv) => save.cleared.includes(lv.id)).length;
      const chHead = UI.el('h3', 'chapter-head');
      chHead.appendChild(UI.el('span', 'chapter-title', '第 ' + ch.num + ' 章 · ' + ch.title));
      chHead.appendChild(UI.el('span', 'chapter-count', doneInCh + ' / ' + chLevels.length));
      wrap.appendChild(chHead);
      // 前情一句话：隔几天回来接着玩的人，先知道自己昨晚走到哪了（第 9 轮真人反馈）
      const recapText = (SG.RECAPS || {})[ch.id];
      if (recapText) wrap.appendChild(UI.el('p', 'chapter-recap', recapText));
      const grid = UI.el('div', 'level-grid');
      const startOfChapter = offset;
      offset += chLevels.length;
      chLevels.forEach((lv, li) => {
        const i = startOfChapter + li;
        const unlocked = i + 1 <= save.unlocked;
        const cleared = save.cleared.includes(lv.id);
        const isCurrent = unlocked && !cleared && i === (save.unlocked || 1) - 1;
        const b = UI.el('button', 'level-cell' + (unlocked ? '' : ' locked') + (cleared ? ' cleared' : '') + (isCurrent ? ' current' : ''));
        b.type = 'button';
        b.disabled = !unlocked;
        const top = UI.el('div', 'cell-top');
        top.appendChild(UI.el('span', 'cell-id', lv.id));
        top.appendChild(UI.el('span', 'cell-status', !unlocked ? '未解锁' : (cleared ? '已通关 ✓' : '可挑战')));
        b.appendChild(top);
        b.appendChild(UI.el('div', 'cell-name', lv.name));
        if (unlocked) b.addEventListener('click', () => { sfx('tap'); startLevel(i); });
        grid.appendChild(b);
      });
      wrap.appendChild(grid);

      const cardMeta = ch.card;
      if (cardMeta && save.cards.includes(cardMeta.id)) {
        const card = UI.el('div', 'memory-card');
        card.appendChild(UI.el('div', 'memory-title', cardMeta.title));
        card.appendChild(UI.el('div', 'memory-text', cardMeta.text));
        wrap.appendChild(card);
      }
    });
    app.appendChild(wrap);
    /* 50 格的目录很长：回到选关时若"下一关"那一格不在屏内，就滚到它那里；已经在屏内就不动，免得目录乱跳 */
    const cur = wrap.querySelector('.level-cell.current');
    if (cur && typeof cur.scrollIntoView === 'function') {
      const r = cur.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) {
        try { cur.scrollIntoView({ block: 'center' }); } catch (err) { cur.scrollIntoView(); }
      }
    }
  }

  function showSettings() {
    finalizeAttempt(false);
    cleanupSession();
    screen = 'settings';
    UI.clear(app);
    const wrap = UI.el('div', 'screen settings-screen');
    const head = UI.el('header', 'page-head');
    const back = UI.el('button', 'ghost small', '‹ 主界面');
    back.type = 'button';
    back.addEventListener('click', () => { sfx('tap'); showMain(); });
    head.appendChild(back);
    head.appendChild(UI.el('h2', 'page-title', '设置'));
    wrap.appendChild(head);

    const Sound = SG.Sound || null;
    const soundOn = !(Sound && Sound.isMuted && Sound.isMuted());
    const muteRow = UI.el('div', 'setting-row');
    /* 这一个开关同时管 WebAudio 音效和 navigator.vibrate 触感，标签要说全，别让玩家以为震动坏了 */
    muteRow.appendChild(UI.el('span', 'setting-label', '音效与触感'));
    const muteBtn = UI.el('button', 'toggle' + (soundOn ? ' on' : ''), soundOn ? '开' : '关');
    muteBtn.type = 'button';
    muteBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    muteBtn.addEventListener('click', () => {
      if (!Sound) return;
      Sound.setMuted(!Sound.isMuted());
      const on = !Sound.isMuted();
      muteBtn.textContent = on ? '开' : '关';
      muteBtn.classList.toggle('on', on);
      muteBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    muteRow.appendChild(muteBtn);
    wrap.appendChild(muteRow);

    const exportRow = UI.el('div', 'setting-row');
    exportRow.appendChild(UI.el('span', 'setting-label', '埋点'));
    const exportBtn = UI.el('button', 'primary', '导出埋点 JSON');
    exportBtn.type = 'button';
    const status = UI.el('div', 'export-status', '');
    exportBtn.addEventListener('click', () => {
      const json = store.exportTelemetry();
      const count = store.loadTelemetry().length;
      try {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'shiguang-telemetry.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = '已导出 ' + count + ' 条埋点';
      } catch (err) {
        status.textContent = '当前环境不支持下载';
      }
    });
    exportRow.appendChild(exportBtn);
    wrap.appendChild(exportRow);
    wrap.appendChild(UI.el('p', 'settings-note', '音效由浏览器现场合成，不加载任何音频文件；触感仅在支持的手机上生效；进度与设置只保存在这台设备的浏览器里。'));
    wrap.appendChild(status);
    app.appendChild(wrap);
  }

  /* 前情面板：本章前情 + 最近三关的结算句。盖在关卡页上，点空白关掉。 */
  function showRecap() {
    if (!session) return;
    const all = registry();
    const ch = all[session.index] ? all[session.index].chapter : null;
    if (!ch) return;
    const mask = UI.el('div', 'recap-mask');
    mask.addEventListener('click', (e) => {
      if (e.target === mask) mask.remove();
    });
    const sheet = UI.el('div', 'recap-sheet');
    sheet.appendChild(UI.el('h3', 'recap-title', '第 ' + ch.num + ' 章 · 前情'));
    const recapText = (SG.RECAPS || {})[ch.id];
    if (recapText) sheet.appendChild(UI.el('p', 'recap-text', recapText));
    const wins = all
      .slice(0, session.index)
      .filter((e) => save.cleared.includes(e.level.id))
      .slice(-3);
    if (wins.length) {
      sheet.appendChild(UI.el('p', 'recap-sub', '你刚经历过的：'));
      wins.forEach((e) => sheet.appendChild(UI.el('p', 'recap-line', '· ' + e.level.win)));
    }
    sheet.appendChild(UI.el('p', 'recap-hint', '点空白处关掉'));
    mask.appendChild(sheet);
    app.appendChild(mask);
  }

  function renderLevelPage() {
    UI.clear(app);
    const s = session;
    const lv = s.level;
    const wrap = UI.el('div', 'screen level-screen');
    const head = UI.el('header', 'level-head');
    const back = UI.el('button', 'ghost small', '‹ 选关');
    back.type = 'button';
    back.addEventListener('click', () => {
      finalizeAttempt(false);
      cleanupSession();
      showSelect();
    });
    const titleBox = UI.el('div', 'level-title');
    titleBox.appendChild(UI.el('span', 'level-num', '第 ' + (s.index + 1) + ' 关 / ' + totalLevels()));
    titleBox.appendChild(UI.el('span', 'level-name', lv.name));
    const restart = UI.el('button', 'ghost small', '重来');
    restart.type = 'button';
    restart.addEventListener('click', restartLevel);
    // 「前情」：忘了上一晚干了什么的人，在关卡页里随手能查（第 9 轮真人反馈）
    const recapBtn = UI.el('button', 'ghost small', '前情');
    recapBtn.type = 'button';
    recapBtn.addEventListener('click', showRecap);
    head.appendChild(back);
    head.appendChild(titleBox);
    head.appendChild(recapBtn);
    head.appendChild(restart);

    const prompt = UI.el('div', 'prompt');
    prompt.id = 'prompt';
    promptNode = prompt;
    const stageHost = UI.el('div', 'stage-host');
    s.stageHost = stageHost;
    const hintEl = UI.el('div', 'hint');
    s.hintEl = hintEl;
    const footer = UI.el('div', 'footer');
    const rotateBtn = UI.el('button', 'rotate-btn', '旋转 ↻');
    rotateBtn.type = 'button';
    rotateBtn.hidden = true;
    rotateBtn.addEventListener('click', () => {
      if (session && session.controller && session.controller.rotate) session.controller.rotate();
    });
    s.rotateBtn = rotateBtn;
    footer.appendChild(rotateBtn);

    wrap.appendChild(head);
    wrap.appendChild(prompt);
    wrap.appendChild(stageHost);
    wrap.appendChild(hintEl);
    wrap.appendChild(footer);
    app.appendChild(wrap);
  }

  function showPromptForLevel() {
    if (promptNode && session) UI.showPrompt(promptNode, session.level.prompt);
  }

  function mountStage(k) {
    if (!session || session.completed) return;
    const stages = getStages(session.level);
    if (k >= stages.length) {
      completeLevel();
      return;
    }
    session.stageIndex = k;
    const stage = stages[k];
    const host = session.stageHost;
    UI.clear(host);
    const view = UI.el('div', 'stage-view');
    host.appendChild(view);
    if (session.rotateBtn) session.rotateBtn.hidden = stage.type !== 'pack';
    // 每段有 prompt 就覆盖显示（第 0 段也生效：组合关的第一段常常换了场景，
    // 沿用整关的 prompt 会让玩家对不上正在做的事）
    if (stage.prompt) UI.showPrompt(promptNode, stage.prompt);
    const opts = {
      hint: showHint,
      seed: session.level.id + ':' + k,
      onWrongTap: () => {
        if (!session) return;
        session.wrongTaps++;
        if (activeAttempt) {
          activeAttempt.wrongTaps = session.wrongTaps;
          store.updateAttempt(activeAttempt);
        }
      },
      onTimingMiss: () => {
        if (!session) return;
        session.restarts++;
        session.wrongTaps++;
        if (activeAttempt) {
          activeAttempt.restarts = session.restarts;
          activeAttempt.wrongTaps = session.wrongTaps;
          store.updateAttempt(activeAttempt);
        }
      },
      onComplete: () => onStageComplete(k),
    };
    let ctl = null;
    if (stage.type === 'pack') ctl = UI.mountPack(stage, view, opts);
    else if (stage.type === 'seq') {
      // 单段顺序关的「规矩」写在关卡层（levels[].rule），这里并进 mech 再交给 UI
      const withRule = stage.rule || !session.level.rule ? stage : Object.assign({}, stage, { rule: session.level.rule });
      ctl = UI.mountSeq(withRule, view, opts);
    }
    else if (stage.type === 'timing') ctl = UI.mountTiming(stage, view, opts);
    session.controller = ctl;
  }

  function onStageComplete(k) {
    if (!session || session.completed || session.transitioning) return;
    if (session.stageIndex !== k) return;
    const stages = getStages(session.level);
    if (k + 1 < stages.length) {
      session.transitioning = true;
      sfx('stage');
      buzz(10);
      if (session.controller && session.controller.destroy) session.controller.destroy();
      session.controller = null;
      const view = session.stageHost.querySelector('.stage-view');
      if (view) view.classList.add('fade-out');
      const timer = setTimeout(() => {
        if (!session) return;
        session.transitioning = false;
        mountStage(k + 1);
      }, 300);
      session.timers.push(timer);
    } else {
      completeLevel();
    }
  }

  function completeLevel() {
    if (!session || session.completed) return;
    session.completed = true;
    if (session.controller && session.controller.destroy) session.controller.destroy();
    session.controller = null;
    const s = session;
    const timeMs = Date.now() - s.startWall;
    const total = totalLevels();
    if (activeAttempt) {
      activeAttempt.retries = s.retries;
      activeAttempt.wrongTaps = s.wrongTaps;
      activeAttempt.restarts = s.restarts;
    }
    finalizeAttempt(true);
    const all = registry();
    const entry = all[s.index] || null;
    /* 回忆卡在每章最后一关发放（设计：章末一页回忆卡）。以前 store 写成"全 50 关清完才收卡"，
       等于 4 张卡要等通关才看得到；全作最后一关同时也是第 5 章章末。 */
    const chapterEnd = !!entry && !all.slice(s.index + 1).some((e) => e.chapterIndex === entry.chapterIndex);
    const newCard = chapterEnd && entry.chapter.card ? entry.chapter.card : null;
    /* 已经收进册的卡，重刷章末关时不再当新奖励揭晓一次：只看这一次通关前它是否已在 cards 里 */
    const freshCard = newCard && !save.cards.includes(newCard.id) ? newCard : null;
    save = store.recordClear(save, s.level.id, {
      levelIndex: s.index + 1,
      totalLevels: total,
      card: newCard,
      timeMs,
      retries: s.retries,
    });
    store.saveSave(save);
    sfx('clear');
    buzz([15, 40, 25]);
    const index = s.index;
    const level = s.level;
    cleanupSession();
    showResult(level, index, { timeMs, retries: s.retries, chapterEnd, newCard: freshCard, isLast: index + 1 >= total });
  }

  function restartLevel() {
    if (!session || session.completed) return;
    session.retries++;
    if (activeAttempt) {
      activeAttempt.retries = session.retries;
      store.updateAttempt(activeAttempt);
    }
    if (session.controller && session.controller.destroy) session.controller.destroy();
    session.controller = null;
    session.timers.forEach(clearTimeout);
    session.timers.length = 0;
    session.transitioning = false;
    session.stageIndex = 0;
    UI.clear(session.stageHost);
    if (session.rotateBtn) session.rotateBtn.hidden = true;
    showHint('');
    showPromptForLevel();
    mountStage(0);
  }

  function startLevel(index) {
    const total = totalLevels();
    if (index < 0 || index >= total) return;
    if (index + 1 > save.unlocked) return;
    finalizeAttempt(false);
    cleanupSession();
    screen = 'level';
    const level = levelsAll()[index];
    activeAttempt = store.beginAttempt(level.id, Date.now());
    session = {
      index,
      level,
      startWall: Date.now(),
      retries: 0,
      wrongTaps: 0,
      restarts: 0,
      completed: false,
      transitioning: false,
      stageIndex: 0,
      controller: null,
      timers: [],
      hintEl: null,
      stageHost: null,
      rotateBtn: null,
    };
    renderLevelPage();
    showPromptForLevel();
    mountStage(0);
  }

  function showResult(level, index, meta) {
    screen = 'result';
    UI.clear(app);
    const m = meta || {};
    const all = registry();
    const entry = all[index] || null;
    const total = totalLevels();
    const chapterEnd = !!m.chapterEnd;
    const isLast = m.isLast != null ? m.isLast : index + 1 >= total;
    const wrap = UI.el('div', 'screen result-screen');
    const card = UI.el('div', 'result-card');
    card.appendChild(UI.el('h2', null, chapterEnd && entry
      ? '第 ' + entry.chapter.num + ' 章 · 完成'
      : '第 ' + (index + 1) + ' 关 / ' + total + ' · 完成'));
    if (typeof m.timeMs === 'number') {
      let metaText = '用时 ' + Math.max(1, Math.round(m.timeMs / 1000)) + ' 秒';
      if (m.retries) metaText += ' · 重来 ' + m.retries + ' 次';
      card.appendChild(UI.el('div', 'result-meta', metaText));
    }
    card.appendChild(UI.el('p', null, level.win));
    if (m.newCard) {
      const mc = UI.el('div', 'memory-card reveal');
      mc.appendChild(UI.el('div', 'memory-kicker', '回忆卡 · 已收集'));
      mc.appendChild(UI.el('div', 'memory-title', m.newCard.title));
      mc.appendChild(UI.el('div', 'memory-text', m.newCard.text));
      card.appendChild(mc);
    }
    const nextLabel = isLast ? '看结局' : (chapterEnd && entry ? '进入第 ' + (entry.chapter.num + 1) + ' 章' : '下一关');
    const next = UI.el('button', 'primary big', nextLabel);
    next.type = 'button';
    next.addEventListener('click', () => {
      sfx('tap');
      if (index + 1 < total) startLevel(index + 1);
      else showFinale();
    });
    card.appendChild(next);
    const toSelect = UI.el('button', 'ghost', '返回选关');
    toSelect.type = 'button';
    toSelect.addEventListener('click', () => { sfx('tap'); showSelect(); });
    card.appendChild(toSelect);
    wrap.appendChild(card);
    app.appendChild(wrap);
    if (m.newCard) setTimeout(() => sfx('card'), 420);
  }

  // 全作结局屏：走完第 5 章最后一关才出现（唯一一次，不重复播）
  function showFinale() {
    screen = 'finale';
    UI.clear(app);
    sfx('card');
    const all = registry();
    const wrap = UI.el('div', 'screen finale-screen');
    const card = UI.el('div', 'result-card finale-card');
    const fin = SG.FINALE || {};
    card.appendChild(UI.el('h2', null, fin.title || '拾光旅馆 · 天亮了'));
    card.appendChild(UI.el('p', null, fin.opener || ''));
    const deck = UI.el('div', 'memory-deck');
    all.forEach((entry) => {
      const c = entry.chapter.card;
      if (!c) return;
      const item = UI.el('div', 'memory-item');
      item.appendChild(UI.el('strong', null, c.title));
      item.appendChild(UI.el('span', null, c.text));
      deck.appendChild(item);
    });
    card.appendChild(deck);
    card.appendChild(UI.el('p', 'finale-note', fin.note || ''));
    const back = UI.el('button', 'primary big', '回到选关');
    back.type = 'button';
    back.addEventListener('click', showSelect);
    card.appendChild(back);
    wrap.appendChild(card);
    app.appendChild(wrap);
  }

  function boot() {
    app = document.getElementById('app');
    store = Store.createStore();
    const loaded = store.loadSave();
    save = loaded.save;
    /* 老存档的回忆卡回填：第 13 轮前打到后面的玩家，cards 可能是空的（见 store.backfillChapterCards） */
    if (store.backfillChapterCards(save, registry())) store.saveSave(save);
    resetNotice = !!loaded.reset;
    persistenceNotice = store.persistent === false;
    window.addEventListener('pagehide', () => finalizeAttempt(false));
    window.addEventListener('beforeunload', () => finalizeAttempt(false));
    showMain();
  }

  SG.Main = { boot };
})(typeof globalThis !== 'undefined' ? globalThis : this);
