/* 合成音效 + 轻触感反馈：全部用 WebAudio 现场合成，零音频资源，离线 / file:// 可用。
 * 浏览器要求首次用户手势后才能出声：在首个 pointerdown / keydown 时 unlock()。
 * 静音设置单独存 shiguang.settings.v1，不污染存档结构（smoke 对存档形状有严格断言）。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const SETTINGS_KEY = 'shiguang.settings.v1';
  let muted = false;
  let ctx = null;

  try {
    const raw = root.localStorage && root.localStorage.getItem(SETTINGS_KEY);
    if (raw) muted = !!JSON.parse(raw).muted;
  } catch (err) { /* 隐私模式 / 坏数据：按默认（有音效）处理 */ }

  function persist() {
    try {
      if (root.localStorage) root.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted }));
    } catch (err) { /* 存不下就算了，本次会话内仍生效 */ }
  }

  function audio() {
    if (ctx) return ctx;
    const C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    try { ctx = new C(); } catch (err) { ctx = null; }
    return ctx;
  }

  function unlock() {
    const c = audio();
    /* 不只认 'suspended'：iOS WebKit 在来电 / Siri / 切后台后会进入 'interrupted'，
       那时也要在下次手势里 resume，否则本次会话之后一直没声音（2027-01-02 互审）。 */
    if (c && c.state !== 'running' && typeof c.resume === 'function') {
      try { c.resume(); } catch (err) { /* 某些内核不支持，静默 */ }
    }
  }

  /* 一个带指数衰减的软音；t0 为相对音频时钟的绝对秒数 */
  function note(c, freq, t0, dur, type, gain) {
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    osc.onended = function () {
      try { osc.disconnect(); amp.disconnect(); } catch (err) { /* ignore */ }
    };
  }

  /* 音量刻意压得很轻：夜班旅馆是安静的地方，音效只做"手感回执"，不做主角 */
  const SOUNDS = {
    tap: function (c, t) { note(c, 620, t, 0.07, 'triangle', 0.05); },
    pick: function (c, t) { note(c, 440, t, 0.08, 'triangle', 0.06); },
    place: function (c, t) { note(c, 300, t, 0.11, 'sine', 0.16); note(c, 150, t, 0.09, 'sine', 0.08); },
    rotate: function (c, t) { note(c, 760, t, 0.06, 'triangle', 0.07); note(c, 980, t + 0.05, 0.07, 'triangle', 0.05); },
    wrong: function (c, t) { note(c, 196, t, 0.16, 'triangle', 0.09); note(c, 147, t + 0.09, 0.2, 'triangle', 0.07); },
    hit: function (c, t) { note(c, 880, t, 0.22, 'sine', 0.11); note(c, 1318.5, t, 0.3, 'sine', 0.05); },
    miss: function (c, t) { note(c, 233, t, 0.16, 'sawtooth', 0.05); note(c, 174.6, t + 0.08, 0.22, 'sawtooth', 0.04); },
    stage: function (c, t) { note(c, 659.25, t, 0.2, 'sine', 0.09); note(c, 880, t + 0.12, 0.3, 'sine', 0.09); },
    clear: function (c, t) {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { note(c, f, t + i * 0.095, 0.42, 'sine', 0.1); });
      note(c, 523.25, t + 0.38, 0.9, 'sine', 0.06);
    },
    card: function (c, t) {
      [1046.5, 1318.5, 1568, 2093].forEach(function (f, i) { note(c, f, t + i * 0.075, 0.5, 'sine', 0.075); });
    },
  };

  function play(name) {
    if (muted) return;
    const fn = SOUNDS[name];
    if (!fn) return;
    const c = audio();
    if (!c) return;
    try { fn(c, c.currentTime + 0.01); } catch (err) { /* 音频失败绝不打断玩法 */ }
  }

  function haptic(pattern) {
    if (muted) return;
    try {
      if (root.navigator && typeof root.navigator.vibrate === 'function') root.navigator.vibrate(pattern);
    } catch (err) { /* 不支持的设备静默 */ }
  }

  SG.Sound = {
    SETTINGS_KEY: SETTINGS_KEY,
    play: play,
    unlock: unlock,
    haptic: haptic,
    isMuted: function () { return muted; },
    setMuted: function (v) {
      muted = !!v;
      persist();
      if (!muted) { unlock(); play('tap'); }
    },
  };

  if (typeof document !== 'undefined' && document.addEventListener) {
    const onGesture = function () { unlock(); };
    document.addEventListener('pointerdown', onGesture, true);
    document.addEventListener('keydown', onGesture, true);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
