/* 存档 + 埋点（localStorage；可注入内存实现，Node 下自动降级为内存 Map） */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const SAVE_KEY = 'shiguang.save.v1';
  const TELEMETRY_KEY = 'shiguang.telemetry.v1';
  const TELEMETRY_LIMIT = 200;

  function createMemoryStorage() {
    const map = new Map();
    const store = {
      getItem(k) {
        return map.has(k) ? map.get(k) : null;
      },
      setItem(k, v) {
        map.set(k, String(v));
      },
      removeItem(k) {
        map.delete(k);
      },
      clear() {
        map.clear();
      },
    };
    store.__persistent = false;
    return store;
  }

  function defaultStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        const probe = '__shiguang_probe__';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        localStorage.__persistent = true;
        return localStorage;
      }
    } catch (err) {
      return createMemoryStorage();
    }
    return createMemoryStorage();
  }

  function freshSave() {
    return { version: 1, unlocked: 1, cleared: [], cards: [], best: {} };
  }

  function isValidSave(obj) {
    return !!obj
      && obj.version === 1
      && typeof obj.unlocked === 'number'
      && Number.isFinite(obj.unlocked)
      && Array.isArray(obj.cleared)
      && Array.isArray(obj.cards)
      && !!obj.best
      && typeof obj.best === 'object'
      && !Array.isArray(obj.best);
  }

  function createStore(storage) {
    const st = storage || defaultStorage();
    const persistent = st.__persistent !== false;
    /* 埋点常驻内存，只在 begin/update/end 时增量落盘；条数封顶 TELEMETRY_LIMIT，避免无限增长 */
    let telemetry = null;
    let telemetryDirty = false;

    function safeSet(key, value) {
      try {
        st.setItem(key, value);
        return true;
      } catch (err) {
        return false;
      }
    }

    function loadSave() {
      const raw = st.getItem(SAVE_KEY);
      if (raw == null) {
        return { save: freshSave(), reset: false };
      }
      try {
        const obj = JSON.parse(raw);
        if (!isValidSave(obj)) {
          const fresh = freshSave();
          safeSet(SAVE_KEY, JSON.stringify(fresh));
          return { save: fresh, reset: true };
        }
        const save = {
          version: 1,
          unlocked: Math.max(1, Math.floor(obj.unlocked)),
          cleared: obj.cleared.filter((x) => typeof x === 'string'),
          cards: obj.cards.filter((x) => typeof x === 'string'),
          best: obj.best,
        };
        return { save, reset: false };
      } catch (err) {
        const fresh = freshSave();
        safeSet(SAVE_KEY, JSON.stringify(fresh));
        return { save: fresh, reset: true };
      }
    }

    function saveSave(save) {
      safeSet(SAVE_KEY, JSON.stringify(save));
      return save;
    }

    function recordClear(save, levelId, opts) {
      const o = opts || {};
      const totalLevels = o.totalLevels || 10;
      let levelIndex = o.levelIndex;
      if (!levelIndex) {
        const m = /^(\d+)-(\d+)$/.exec(levelId);
        levelIndex = m ? parseInt(m[2], 10) : save.unlocked;
      }
      if (!save.cleared.includes(levelId)) save.cleared.push(levelId);
      const nextUnlocked = Math.min(totalLevels, levelIndex + 1);
      if (nextUnlocked > save.unlocked) save.unlocked = nextUnlocked;
      const timeMs = typeof o.timeMs === 'number' ? o.timeMs : 0;
      const retries = typeof o.retries === 'number' ? o.retries : 0;
      const prev = save.best[levelId];
      if (!prev || typeof prev.timeMs !== 'number' || timeMs < prev.timeMs) {
        save.best[levelId] = { timeMs, retries };
      }
      const card = o.card;
      /* 回忆卡由调用方决定何时发放（main.js 只在每章最后一关把该章卡片传进来）；
         这里不再加「全 50 关清完才收卡」的门槛——那样前 4 张卡要通关才看得到。 */
      if (card && card.id && !save.cards.includes(card.id)) {
        save.cards.push(card.id);
      }
      return save;
    }

    /* 旧存档回填：第 13 轮前回忆卡要全 50 关清完才入册，所以此前已打到后面的老存档会出现
       「章末关已通关、cards 却为空」。按注册表把已通关章末关对应的卡补进册子，只补不删。
       返回 true 表示有改动（调用方负责落盘）。 */
    function backfillChapterCards(save, entries) {
      if (!save || !Array.isArray(save.cards) || !Array.isArray(save.cleared) || !Array.isArray(entries)) return false;
      let changed = false;
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const card = e && e.chapter && e.chapter.card;
        if (!card || !card.id || save.cards.includes(card.id)) continue;
        const chapterEnd = !entries.slice(i + 1).some((x) => x.chapterIndex === e.chapterIndex);
        if (chapterEnd && save.cleared.includes(e.level.id)) {
          save.cards.push(card.id);
          changed = true;
        }
      }
      return changed;
    }

    function loadTelemetry() {
      if (telemetry) return telemetry;
      const raw = st.getItem(TELEMETRY_KEY);
      if (raw == null) {
        telemetry = [];
        return telemetry;
      }
      try {
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) {
          telemetry = [];
          return telemetry;
        }
        telemetry = arr;
        return telemetry;
      } catch (err) {
        telemetry = [];
        return telemetry;
      }
    }

    function saveTelemetry(arr) {
      telemetry = Array.isArray(arr) ? arr : telemetry || [];
      if (telemetry.length > TELEMETRY_LIMIT) {
        telemetry = telemetry.slice(telemetry.length - TELEMETRY_LIMIT);
      }
      telemetryDirty = true;
      flushTelemetry();
      return telemetry;
    }

    function flushTelemetry() {
      if (!telemetryDirty) return false;
      telemetryDirty = false;
      return safeSet(TELEMETRY_KEY, JSON.stringify(telemetry || []));
    }

    function beginAttempt(levelId, now) {
      const arr = loadTelemetry();
      const attemptNo = arr.filter((e) => e && e.levelId === levelId).length + 1;
      const entry = {
        levelId,
        attemptNo,
        enterTs: now,
        exitTs: null,
        retries: 0,
        wrongTaps: 0,
        restarts: 0,
        completed: false,
      };
      arr.push(entry);
      saveTelemetry(arr);
      return entry;
    }

    function findAttemptIndex(arr, entry) {
      return arr.findIndex((e) => e
        && e.levelId === entry.levelId
        && e.attemptNo === entry.attemptNo
        && e.enterTs === entry.enterTs);
    }

  function updateAttempt(entry) {
      const arr = loadTelemetry();
      const idx = findAttemptIndex(arr, entry);
      if (idx >= 0) {
        arr[idx] = {
          levelId: entry.levelId,
          attemptNo: entry.attemptNo,
          enterTs: entry.enterTs,
          exitTs: entry.exitTs,
          retries: entry.retries,
          wrongTaps: entry.wrongTaps,
          restarts: entry.restarts,
          completed: entry.completed,
        };
        saveTelemetry(arr);
      }
      return entry;
    }

    function endAttempt(entry, patch) {
      if (patch) {
        for (const k of Object.keys(patch)) entry[k] = patch[k];
      }
      if (entry.exitTs == null) entry.exitTs = Date.now();
      updateAttempt(entry);
      return entry;
    }

    function exportTelemetry() {
      return JSON.stringify(loadTelemetry(), null, 2);
    }

    return {
      storage: st,
      persistent,
      loadSave,
      saveSave,
      recordClear,
      backfillChapterCards,
      loadTelemetry,
      saveTelemetry,
      flushTelemetry,
      beginAttempt,
      updateAttempt,
      endAttempt,
      exportTelemetry,
    };
  }

  SG.Store = {
    SAVE_KEY,
    TELEMETRY_KEY,
    TELEMETRY_LIMIT,
    createMemoryStorage,
    defaultStorage,
    freshSave,
    createStore,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
