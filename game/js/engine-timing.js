/* 机制 C：时机（纯逻辑，不碰 DOM / localStorage）
 * 指针在 0~100 之间按 speed（%/秒）往返；命中窗口宽度 windowPct%，中心 50。
 * 命中 +1，之后窗口 ×0.75（下限 6%）、速度 ×1.15、并锁输入 160ms（对齐原型实测基线，防连点）；
 * 点空这一盏从第一下重来（hits 归零，不退出关）；命中 hits 次通关。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const WINDOW_CENTER = 50;
  const LOCK_MS = 160;
  const TIGHTEN_WIDTH = 0.75;
  const TIGHTEN_SPEED = 1.15;
  const MIN_WINDOW_PCT = 6;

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
      lockUntil: 0,
      lockMs: LOCK_MS,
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

  function tap(state, nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (state.completed) {
      return { hit: false, ignored: true, hits: state.hits, completed: true, restarts: state.restarts };
    }
    if (now < state.lockUntil) {
      return { hit: false, ignored: true, locked: true, hits: state.hits, completed: false, restarts: state.restarts };
    }
    if (isInWindow(state, state.pos)) {
      state.hits++;
      if (state.hits >= state.required) {
        state.completed = true;
      } else {
        state.windowPct = Math.max(MIN_WINDOW_PCT, state.windowPct * TIGHTEN_WIDTH);
        state.speed = state.speed * TIGHTEN_SPEED;
        state.lockUntil = now + state.lockMs;
      }
      return { hit: true, hits: state.hits, completed: state.completed, restarts: state.restarts };
    }
    state.hits = 0;
    state.windowPct = state.windowPct; /* 点空不重置窗口（与原型一致：只重来这一盏） */
    state.lockUntil = now + state.lockMs;
    state.restarts++;
    state.wrongTaps++;
    return { hit: false, hits: 0, completed: false, restarts: state.restarts };
  }

  SG.EngineTiming = {
    WINDOW_CENTER,
    LOCK_MS,
    TIGHTEN_WIDTH,
    TIGHTEN_SPEED,
    MIN_WINDOW_PCT,
    windowBounds,
    isInWindow,
    createTiming,
    advance,
    tap,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
