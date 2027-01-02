/* 音效与触感的行为测试：node game/tests/sound.mjs（零依赖，Node 的 vm 里跑真的 game/js/sound.js）
 * 互审指出：ui-check 只测了静音开关的状态，没测「 muted 之后是不是真的不出声 / 不震动」「首次手势有没有 unlock」。
 * 这里用假的 AudioContext / gain / oscillator / navigator.vibrate / document 记录每次调用。
 */
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../js/sound.js', import.meta.url), 'utf8');
const KEY = 'shiguang.settings.v1';

function load(opt = {}) {
  const log = [];
  const acs = [];
  const vib = [];
  const handlers = {};
  const map = new Map();
  if (opt.stored != null) map.set(KEY, opt.stored);
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { if (opt.throwOnSet) throw new Error('QuotaExceededError'); map.set(k, String(v)); },
  };
  class Param {
    constructor(name) { this.name = name; }
    setValueAtTime(v, t) { log.push([this.name, 'set', v, t]); return this; }
    exponentialRampToValueAtTime(v, t) { log.push([this.name, 'ramp', v, t]); return this; }
  }
  class Osc {
    constructor() { this.frequency = new Param('freq'); this.type = 'sine'; this.onended = null; log.push(['osc']); }
    connect(n) { log.push(['osc.connect', n && n.kind]); }
    disconnect() { log.push(['osc.disconnect']); }
    start(t) { this._start = t; log.push(['osc.start', t, this.type]); }
    stop(t) { this._stop = t; log.push(['osc.stop', t]); }
  }
  class Gain {
    constructor() { this.kind = 'gain'; this.gain = new Param('gain'); }
    connect(n) { log.push(['gain.connect', n && n.kind]); }
    disconnect() { log.push(['gain.disconnect']); }
  }
  class FakeAC {
    constructor() {
      if (opt.throwOnConstruct) throw new Error('no audio hardware');
      this.state = opt.initialState || 'suspended';
      this.currentTime = 5;
      this.destination = { kind: 'dest' };
      this.resumeCalls = 0;
      acs.push(this);
      log.push(['ac.new']);
    }
    resume() {
      this.resumeCalls++;
      log.push(['ac.resume', this.state]);
      if (this.state !== 'running') this.state = 'running';
    }
    createOscillator() { return new Osc(); }
    createGain() { return new Gain(); }
  }
  const sandbox = { localStorage: storage, navigator: {} };
  if (!opt.noAudio) sandbox.AudioContext = FakeAC;
  if (!opt.noVibrate) sandbox.navigator.vibrate = (p) => { vib.push(p); return true; };
  if (!opt.noDoc) sandbox.document = { addEventListener: (type, fn, capture) => { (handlers[type] = handlers[type] || []).push({ fn, capture }); } };
  vm.runInNewContext(SRC, sandbox, { filename: 'sound.js' });
  const S = sandbox.SG.Sound;
  return {
    S, log, acs, vib, handlers, map,
    oscs: () => log.filter((x) => x[0] === 'osc').length,
    starts: () => log.filter((x) => x[0] === 'osc.start'),
    stored: () => (map.has(KEY) ? map.get(KEY) : null),
  };
}

let passed = 0;
const fails = [];
function t(name, fn) {
  try { fn(); passed++; console.log('OK    ' + name); }
  catch (e) { fails.push(name); console.log('FAIL  ' + name + ' | ' + e.message); }
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg + ' (got ' + a + ', want ' + b + ')');

t('加载时不偷偷建 AudioContext，默认不静音', () => {
  const e = load();
  assert.strictEqual(e.S.isMuted(), false);
  assert.strictEqual(e.acs.length, 0);
  assert.strictEqual(e.oscs(), 0);
});

t('首次手势监听 pointerdown + keydown 且是捕获阶段', () => {
  const e = load();
  assert.strictEqual(e.handlers.pointerdown.length, 1);
  assert.strictEqual(e.handlers.keydown.length, 1);
  assert.strictEqual(e.handlers.pointerdown[0].capture, true);
  assert.strictEqual(e.handlers.keydown[0].capture, true);
});

t('首次手势触发 unlock：挂起的上下文被 resume，且只 resume 一次', () => {
  const e = load();
  e.handlers.pointerdown[0].fn();
  assert.strictEqual(e.acs.length, 1);
  assert.strictEqual(e.acs[0].resumeCalls, 1);
  assert.strictEqual(e.acs[0].state, 'running');
  e.handlers.pointerdown[0].fn();
  e.handlers.keydown[0].fn();
  assert.strictEqual(e.acs[0].resumeCalls, 1, '已在 running 不应反复 resume');
  assert.strictEqual(e.acs.length, 1, '只建一个 AudioContext');
});

t('iOS interrupted（来电/后台）后下次手势仍能恢复（互审修的边缘）', () => {
  const e = load();
  e.handlers.pointerdown[0].fn();
  assert.strictEqual(e.acs[0].resumeCalls, 1);
  e.acs[0].state = 'interrupted';
  e.handlers.pointerdown[0].fn();
  assert.strictEqual(e.acs[0].resumeCalls, 2, 'interrupted 也要 resume');
  assert.strictEqual(e.acs[0].state, 'running');
});

t('play(tap)：一个三角波振荡器，620Hz，走 osc→gain→destination，有 start/stop', () => {
  const e = load();
  e.S.play('tap');
  assert.strictEqual(e.acs.length, 1);
  assert.strictEqual(e.oscs(), 1);
  const f = e.log.find((x) => x[0] === 'freq' && x[1] === 'set');
  assert.strictEqual(f[2], 620);
  near(f[3], 5.01, '应在 currentTime+0.01 起音');
  const st = e.starts()[0];
  assert.strictEqual(st[2], 'triangle');
  near(st[1], 5.01, 'start 时刻');
  const stop = e.log.find((x) => x[0] === 'osc.stop');
  near(stop[1], 5.01 + 0.07 + 0.02, 'stop 时刻 = 起音+时长+0.02');
  assert.ok(e.log.some((x) => x[0] === 'osc.connect' && x[1] === 'gain'));
  assert.ok(e.log.some((x) => x[0] === 'gain.connect' && x[1] === 'dest'));
});

t('10 个音色都在，振荡器个数符合设计；未知名字不炸不加音', () => {
  const e = load();
  const want = { tap: 1, pick: 1, place: 2, rotate: 2, wrong: 2, hit: 2, miss: 2, stage: 2, clear: 5, card: 4 };
  for (const [name, n] of Object.entries(want)) {
    const before = e.oscs();
    e.S.play(name);
    assert.strictEqual(e.oscs() - before, n, name + ' 振荡器数');
  }
  const before = e.oscs();
  e.S.play('no-such-sound');
  e.S.play(undefined);
  assert.strictEqual(e.oscs(), before, '未知音色不应发声');
  assert.strictEqual(e.acs.length, 1, '整个会话复用同一个 AudioContext');
});

t('静音后 play 不出声（不建节点）、haptic 不震动，且写穿 localStorage', () => {
  const e = load();
  e.S.play('tap');
  assert.strictEqual(e.oscs(), 1);
  e.S.haptic([15, 40]);
  assert.deepStrictEqual(e.vib, [[15, 40]]);
  e.S.setMuted(true);
  assert.strictEqual(e.S.isMuted(), true);
  assert.strictEqual(e.stored(), '{"muted":true}');
  const n = e.oscs();
  for (const name of ['tap', 'pick', 'place', 'rotate', 'wrong', 'hit', 'miss', 'stage', 'clear', 'card']) e.S.play(name);
  assert.strictEqual(e.oscs(), n, '静音后播放任何音色都不应新建振荡器');
  e.S.haptic(20);
  assert.strictEqual(e.vib.length, 1, '静音后不应再震动');
});

t('取消静音：写回 false、解锁挂起的上下文、播一声 tap 确认', () => {
  const e = load({ stored: '{"muted":true}' });
  assert.strictEqual(e.S.isMuted(), true);
  assert.strictEqual(e.acs.length, 0, '静音启动时 play 不应建上下文');
  e.S.play('tap');
  e.S.haptic(5);
  assert.strictEqual(e.acs.length, 0, '静音时 play 不出声也不建上下文');
  assert.strictEqual(e.vib.length, 0);
  e.S.setMuted(false);
  assert.strictEqual(e.S.isMuted(), false);
  assert.strictEqual(e.stored(), '{"muted":false}');
  assert.strictEqual(e.acs.length, 1);
  assert.strictEqual(e.acs[0].resumeCalls, 1, '取消静音应顺手解锁');
  assert.strictEqual(e.oscs(), 1, '取消静音播一声 tap 作为回执');
  e.S.haptic(5);
  assert.deepStrictEqual(e.vib, [5]);
});

t('设置持久化：刷新（重新加载脚本）后仍是静音；坏数据/缺字段按默认开', () => {
  const e1 = load();
  e1.S.setMuted(true);
  const e2 = load({ stored: e1.stored() });
  assert.strictEqual(e2.S.isMuted(), true, '读到 muted:true 应保持静音');
  assert.strictEqual(load({ stored: '{oops' }).S.isMuted(), false, '坏 JSON 不应抛，也不应误静音');
  assert.strictEqual(load({ stored: '{"other":1}' }).S.isMuted(), false);
});

t('localStorage 写失败不影响本次会话生效', () => {
  const e = load({ throwOnSet: true });
  e.S.setMuted(true);
  assert.strictEqual(e.S.isMuted(), true);
  assert.strictEqual(e.oscs(), 0);
  e.S.setMuted(false);
  assert.strictEqual(e.S.isMuted(), false);
});

t('没有 AudioContext / 构造 AudioContext 抛错 / 没有 vibrate / 没有 document：全部静默降级不抛', () => {
  const a = load({ noAudio: true });
  a.S.unlock();
  a.S.play('clear');
  a.S.haptic(10);
  a.S.setMuted(false);
  assert.strictEqual(a.oscs(), 0);
  const b = load({ throwOnConstruct: true });
  b.S.unlock();
  b.S.play('clear');
  b.S.setMuted(false);
  assert.strictEqual(b.oscs(), 0);
  const c = load({ noVibrate: true });
  c.S.haptic([1, 2, 3]);
  c.S.play('tap');
  assert.strictEqual(c.oscs(), 1, '没有震动也要能出声');
  const d = load({ noDoc: true });
  assert.strictEqual(typeof d.S.unlock, 'function');
  d.S.play('hit');
  assert.strictEqual(d.oscs(), 2);
});

if (fails.length) {
  console.log('\nSOUND TEST FAILED: ' + fails.join(' | '));
  process.exit(1);
}
console.log('\nSOUND TEST OK (' + passed + ' cases)');
