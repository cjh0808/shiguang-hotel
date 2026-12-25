/* 存档 + 埋点（localStorage；可注入内存实现，Node 下自动降级为内存 Map） */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const SAVE_KEY = 'shiguang.save.v1';
  const TELEMETRY_KEY = 'shiguang.telemetry.v1';

  function createMemoryStorage() {
    const map = new Map();
    return {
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
  }

  function defaultStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        const probe = '__shiguang_probe__';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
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

    function loadSave() {
      const raw = st.getItem(SAVE_KEY);
      if (raw == null) {
        return { save: freshSave(), reset: false };
      }
      try {
        const obj = JSON.parse(raw);
        if (!isValidSave(obj)) {
          const fresh = freshSave();
          st.setItem(SAVE_KEY, JSON.stringify(fresh));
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
        st.setItem(SAVE_KEY, JSON.stringify(fresh));
        return { save: fresh, reset: true };
      }
    }

    function saveSave(save) {
      st.setItem(SAVE_KEY, JSON.stringify(save));
      return save;
    }

    function recordClear(save, levelId, opts) {
      const o = opts || {};
      const totalLevels = o.totalLevels || 10;
      let levelIndex = o.levelIndex;
      if (!levelIndex) {
        const m = /^(\d+)-(\d+)$/.exec(levelId);
        levelIndex = m ? parseInt(m[2], 10) : 1;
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
      if (save.cleared.length >= totalLevels && !save.cards.includes('ch1-memory')) {
        save.cards.push('ch1-memory');
      }
      return save;
    }

    function loadTelemetry() {
      const raw = st.getItem(TELEMETRY_KEY);
      if (raw == null) return [];
      try {
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) {
          st.setItem(TELEMETRY_KEY, '[]');
          return [];
        }
        return arr;
      } catch (err) {
        st.setItem(TELEMETRY_KEY, '[]');
        return [];
      }
    }

    function saveTelemetry(arr) {
      st.setItem(TELEMETRY_KEY, JSON.stringify(arr));
      return arr;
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
      loadSave,
      saveSave,
      recordClear,
      loadTelemetry,
      saveTelemetry,
      beginAttempt,
      updateAttempt,
      endAttempt,
      exportTelemetry,
    };
  }

  SG.Store = {
    SAVE_KEY,
    TELEMETRY_KEY,
    createMemoryStorage,
    defaultStorage,
    freshSave,
    createStore,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
