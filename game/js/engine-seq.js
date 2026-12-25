/* 机制 B：顺序（纯逻辑，不碰 DOM / localStorage）
 * 规则：
 * - 点对：推进，已完成的步骤保留；
 * - 点错：只作废这一击，不重置已完成步骤；
 * - 陷阱（不在 correct 里的按钮）点一次后永久不可用。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  function createSeq(mech) {
    const steps = mech.steps.map((s) => ({ k: s.k, label: s.label }));
    const correct = mech.correct.slice();

    const state = {
      steps,
      correct,
      idx: 0,
      done: new Set(),
      trapUsed: new Set(),
      wrongTaps: 0,
      completed: false,

      click(k) {
        if (state.completed) {
          return { ok: false, ignored: true, completed: true };
        }
        if (state.done.has(k) || state.trapUsed.has(k)) {
          return { ok: false, ignored: true, completed: false };
        }
        if (state.idx < correct.length && k === correct[state.idx]) {
          state.done.add(k);
          state.idx++;
          if (state.idx === correct.length) state.completed = true;
          return { ok: true, completed: state.completed, done: state.idx };
        }
        state.wrongTaps++;
        const isTrap = !correct.includes(k);
        if (isTrap) state.trapUsed.add(k);
        return { ok: false, trap: isTrap, completed: false, wrongTaps: state.wrongTaps };
      },

      isDone(k) {
        return state.done.has(k);
      },

      isTrapUsed(k) {
        return state.trapUsed.has(k);
      },

      isDisabled(k) {
        return state.completed || state.done.has(k) || state.trapUsed.has(k);
      },

      reset() {
        state.idx = 0;
        state.done.clear();
        state.trapUsed.clear();
        state.wrongTaps = 0;
        state.completed = false;
      },
    };

    return state;
  }

  SG.EngineSeq = { createSeq };
})(typeof globalThis !== 'undefined' ? globalThis : this);
