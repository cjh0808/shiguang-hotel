/* 机制 C：时机（纯逻辑，不碰 DOM / localStorage）
 * 指针在 0~100 之间按 speed（%/秒）往返；命中窗口宽度 windowPct%，中心在中间偏右 55%。
 * 命中 +1；点空这一盏从第一下重来（hits 归零，不退出关）；命中 hits 次通关。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const WINDOW_CENTER = 55;

  function windowBounds(obj) {
    const pct = obj.windowPct;
    const start = WINDOW_CENTER - pct / 2;
    const end = WINDOW_CENTER + pct / 2;
    return { center: WINDOW_CENTER, start, end, width: pct };
  }

  function isInWindow(state, pos) {
    const b = windowBounds(state);
    return pos >= b.start - 1e-9 && pos <= b.end + 1e-9;
  }

  function createTiming(mech) {
    return {
      required: mech.hits,
      hits: 0,
      windowPct: mech.windowPct,
      speed: mech.speed,
      pos: 0,
      dir: 1,
      completed: false,
      restarts: 0,
      wrongTaps: 0,
    };
  }

  /* 推进 dtSeconds 秒；到 0/100 折返，支持一帧内多次折返 */
  function advance(state, dtSeconds) {
    if (state.completed) return state.pos;
    if (!(dtSeconds > 0)) return state.pos;
    let remaining = state.speed * dtSeconds;
    let guard = 0;
    while (remaining > 1e-12 && guard < 10000) {
      guard++;
      if (state.dir >= 0) {
        const dist = 100 - state.pos;
        if (remaining <= dist) {
          state.pos += remaining;
          remaining = 0;
        } else {
          state.pos = 100;
          remaining -= dist;
          state.dir = -1;
        }
      } else {
        const dist = state.pos;
        if (remaining <= dist) {
          state.pos -= remaining;
          remaining = 0;
        } else {
          state.pos = 0;
          remaining -= dist;
          state.dir = 1;
        }
      }
    }
    if (state.pos < 0) state.pos = 0;
    if (state.pos > 100) state.pos = 100;
    return state.pos;
  }

  function tap(state) {
    if (state.completed) {
      return { hit: false, ignored: true, hits: state.hits, completed: true, restarts: state.restarts };
    }
    if (isInWindow(state, state.pos)) {
      state.hits++;
      if (state.hits >= state.required) state.completed = true;
      return { hit: true, hits: state.hits, completed: state.completed, restarts: state.restarts };
    }
    state.hits = 0;
    state.restarts++;
    state.wrongTaps++;
    return { hit: false, hits: 0, completed: false, restarts: state.restarts };
  }

  SG.EngineTiming = {
    WINDOW_CENTER,
    windowBounds,
    isInWindow,
    createTiming,
    advance,
    tap,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
