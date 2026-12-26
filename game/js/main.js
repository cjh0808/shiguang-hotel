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
  let muted = false;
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
      hintTimer = setTimeout(() => {
        if (session && session.hintEl) {
          session.hintEl.textContent = '';
          session.hintEl.classList.remove('bad');
        }
        hintTimer = 0;
      }, 1400);
    }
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
    const firstChapter = all.length ? all[0].chapter : { num: 1, title: '' };
    const levels = levelsAll();
    const total = levels.length;
    const wrap = UI.el('div', 'screen main-screen');
    wrap.appendChild(UI.el('h1', 'game-title', '拾光旅馆'));
    wrap.appendChild(UI.el('p', 'game-sub', '第 ' + firstChapter.num + ' 章 · ' + firstChapter.title));
    if (resetNotice) wrap.appendChild(UI.el('p', 'notice', '存档已重置'));
    if (persistenceNotice) wrap.appendChild(UI.el('p', 'notice', '当前环境不保存进度（关闭页面后需重新开始）'));
    const clearedCount = levels.filter((lv) => save.cleared.includes(lv.id)).length;
    wrap.appendChild(UI.el('p', 'progress', '已通关 ' + clearedCount + ' / ' + total));

    const allCleared = total > 0 && clearedCount >= total;
    const cont = UI.el('button', 'primary big', allCleared ? '从头再玩' : '继续');
    cont.type = 'button';
    cont.addEventListener('click', () => {
      const idx = allCleared ? 0 : Math.max(0, Math.min(total - 1, (save.unlocked || 1) - 1));
      startLevel(idx);
    });
    const sel = UI.el('button', 'big', '选关');
    sel.type = 'button';
    sel.addEventListener('click', showSelect);
    const set = UI.el('button', 'big', '设置');
    set.type = 'button';
    set.addEventListener('click', showSettings);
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
    back.addEventListener('click', showMain);
    head.appendChild(back);
    head.appendChild(UI.el('h2', 'page-title', '选关'));
    wrap.appendChild(head);

    // 按"章"铺，不是按"关"铺：以前拿扁平表 forEach，每关都重铺一遍整章，
    // 5 章 × 10 关会画出 50 个章头 / 500 个格子（2026-12-26 ui-check 抓到）。
    let offset = 0;
    SG.Chapters.list.forEach((ch) => {
      const chLevels = SG[ch.source] && SG[ch.source].levels;
      if (!Array.isArray(chLevels) || !chLevels.length) return;
      const chHead = UI.el('h3', 'chapter-head', '第 ' + ch.num + ' 章 · ' + ch.title);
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
        const b = UI.el('button', 'level-cell' + (unlocked ? '' : ' locked') + (cleared ? ' cleared' : ''));
        b.type = 'button';
        b.disabled = !unlocked;
        const top = UI.el('div', 'cell-top');
        top.appendChild(UI.el('span', 'cell-id', lv.id));
        top.appendChild(UI.el('span', 'cell-status', !unlocked ? '未解锁' : (cleared ? '已通关 ✓' : '可挑战')));
        b.appendChild(top);
        b.appendChild(UI.el('div', 'cell-name', lv.name));
        if (unlocked) b.addEventListener('click', () => startLevel(i));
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
    back.addEventListener('click', showMain);
    head.appendChild(back);
    head.appendChild(UI.el('h2', 'page-title', '设置'));
    wrap.appendChild(head);

    const muteRow = UI.el('div', 'setting-row');
    muteRow.appendChild(UI.el('span', 'setting-label', '静音'));
    const muteBtn = UI.el('button', 'toggle' + (muted ? ' on' : ''), muted ? '开' : '关');
    muteBtn.type = 'button';
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.addEventListener('click', () => {
      muted = !muted;
      muteBtn.textContent = muted ? '开' : '关';
      muteBtn.classList.toggle('on', muted);
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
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
    const entry = registry()[s.index] || null;
    save = store.recordClear(save, s.level.id, {
      levelIndex: s.index + 1,
      totalLevels: total,
      card: entry ? entry.chapter.card : null,
      timeMs,
      retries: s.retries,
    });
    store.saveSave(save);
    const index = s.index;
    const level = s.level;
    cleanupSession();
    showResult(level, index);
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

  function showResult(level, index) {
    screen = 'result';
    UI.clear(app);
    const total = totalLevels();
    const wrap = UI.el('div', 'screen result-screen');
    const card = UI.el('div', 'result-card');
    card.appendChild(UI.el('h2', null, '第 ' + (index + 1) + ' 关 / ' + total + ' · 完成'));
    card.appendChild(UI.el('p', null, level.win));
    const next = UI.el('button', 'primary big', index + 1 < total ? '下一关' : '看结局');
    next.type = 'button';
    next.addEventListener('click', () => {
      if (index + 1 < total) startLevel(index + 1);
      else showFinale();
    });
    card.appendChild(next);
    const toSelect = UI.el('button', 'ghost', '返回选关');
    toSelect.type = 'button';
    toSelect.addEventListener('click', showSelect);
    card.appendChild(toSelect);
    wrap.appendChild(card);
    app.appendChild(wrap);
  }

  // 全作结局屏：走完第 5 章最后一关才出现（唯一一次，不重复播）
  function showFinale() {
    screen = 'finale';
    UI.clear(app);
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
    resetNotice = !!loaded.reset;
    persistenceNotice = store.persistent === false;
    window.addEventListener('pagehide', () => finalizeAttempt(false));
    window.addEventListener('beforeunload', () => finalizeAttempt(false));
    showMain();
  }

  SG.Main = { boot };
})(typeof globalThis !== 'undefined' ? globalThis : this);
