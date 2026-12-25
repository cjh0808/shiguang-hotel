/* 启动、路由（主界面 / 选关 / 设置 / 关卡 / 结算）、关卡流程与埋点 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const UI = SG.UI;
  const Store = SG.Store;
  const CH1 = SG.CH1;
  const LEVELS = CH1.levels;
  const TOTAL = LEVELS.length;
  const CARD_ID = 'ch1-memory';

  let app = null;
  let store = null;
  let save = null;
  let resetNotice = false;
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
    const wrap = UI.el('div', 'screen main-screen');
    wrap.appendChild(UI.el('h1', 'game-title', '拾光旅馆'));
    wrap.appendChild(UI.el('p', 'game-sub', '第 1 章 · 撕掉的一页'));
    if (resetNotice) wrap.appendChild(UI.el('p', 'notice', '存档已重置'));
    const clearedCount = LEVELS.filter((lv) => save.cleared.includes(lv.id)).length;
    wrap.appendChild(UI.el('p', 'progress', '已通关 ' + clearedCount + ' / ' + TOTAL));

    const cont = UI.el('button', 'primary big', '继续');
    cont.type = 'button';
    cont.addEventListener('click', () => {
      const idx = Math.max(0, Math.min(TOTAL - 1, (save.unlocked || 1) - 1));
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

    const grid = UI.el('div', 'level-grid');
    LEVELS.forEach((lv, i) => {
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

    if (save.cards.includes(CARD_ID)) {
      const card = UI.el('div', 'memory-card');
      card.appendChild(UI.el('div', 'memory-title', '回忆卡 · 撕掉的那一页'));
      card.appendChild(UI.el('div', 'memory-text', '第 1 章通关纪念：保险柜最底下那张撕掉的纸。'));
      wrap.appendChild(card);
    }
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
    titleBox.appendChild(UI.el('span', 'level-num', '第 ' + (s.index + 1) + ' 关 / ' + TOTAL));
    titleBox.appendChild(UI.el('span', 'level-name', lv.name));
    const restart = UI.el('button', 'ghost small', '重来');
    restart.type = 'button';
    restart.addEventListener('click', restartLevel);
    head.appendChild(back);
    head.appendChild(titleBox);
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
    else if (stage.type === 'seq') ctl = UI.mountSeq(stage, view, opts);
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
    if (activeAttempt) {
      activeAttempt.retries = s.retries;
      activeAttempt.wrongTaps = s.wrongTaps;
      activeAttempt.restarts = s.restarts;
    }
    finalizeAttempt(true);
    save = store.recordClear(save, s.level.id, {
      levelIndex: s.index + 1,
      totalLevels: TOTAL,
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
    if (index < 0 || index >= TOTAL) return;
    if (index + 1 > save.unlocked) return;
    finalizeAttempt(false);
    cleanupSession();
    screen = 'level';
    const level = LEVELS[index];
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
    const wrap = UI.el('div', 'screen result-screen');
    const card = UI.el('div', 'result-card');
    card.appendChild(UI.el('h2', null, '第 ' + (index + 1) + ' 关 / ' + TOTAL + ' · 完成'));
    card.appendChild(UI.el('p', null, level.win));
    const next = UI.el('button', 'primary big', index + 1 < TOTAL ? '下一关' : '回到选关');
    next.type = 'button';
    next.addEventListener('click', () => {
      if (index + 1 < TOTAL) startLevel(index + 1);
      else showSelect();
    });
    card.appendChild(next);
    const toSelect = UI.el('button', 'ghost', '返回选关');
    toSelect.type = 'button';
    toSelect.addEventListener('click', showSelect);
    card.appendChild(toSelect);
    wrap.appendChild(card);
    app.appendChild(wrap);
  }

  function boot() {
    app = document.getElementById('app');
    store = Store.createStore();
    const loaded = store.loadSave();
    save = loaded.save;
    resetNotice = loaded.reset;
    window.addEventListener('pagehide', () => finalizeAttempt(false));
    window.addEventListener('beforeunload', () => finalizeAttempt(false));
    showMain();
  }

  SG.Main = { boot };
})(typeof globalThis !== 'undefined' ? globalThis : this);
