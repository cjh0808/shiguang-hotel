/* 顺序关生成器：buttons = correct + traps；按 shuffleSeed 打乱；
 * 反蒙关：打乱后任何“正确序列前缀”都不允许连续排在最前面（包含恰好前 k 个等于 correct[0..k-1]）
 */
import { mulberry32, isCli } from './util.mjs';

export function genSeq(spec) {
  const { buttons, correct: correctCount, traps: trapCount, shuffleSeed, steps } = spec;
  if (!Array.isArray(steps)) throw new Error('genSeq: steps 必须是数组');
  if (steps.length !== buttons) {
    throw new Error(`genSeq: buttons=${buttons} 与 steps.length=${steps.length} 不一致`);
  }
  if (buttons !== correctCount + trapCount) {
    throw new Error(`genSeq: buttons(${buttons}) 应等于 correct(${correctCount}) + traps(${trapCount})`);
  }
  const okSteps = steps.filter((s) => s.kind === 'ok');
  const trapSteps = steps.filter((s) => s.kind === 'trap');
  if (okSteps.length !== correctCount || trapSteps.length !== trapCount || okSteps.length + trapSteps.length !== steps.length) {
    throw new Error('genSeq: steps.kind 数量与 correct/traps 不一致');
  }
  const correct = okSteps.map((s) => s.id);
  if (new Set(steps.map((s) => s.id)).size !== steps.length) throw new Error('genSeq: step id 有重复');

  const startsWithCorrectPrefix = (arr) => {
    for (let k = 1; k <= correct.length; k++) {
      let same = true;
      for (let i = 0; i < k; i++) {
        if (arr[i].id !== correct[i]) {
          same = false;
          break;
        }
      }
      if (same) return true;
    }
    return false;
  };

  for (let attempt = 0; attempt < 1000; attempt++) {
    const rng = mulberry32((shuffleSeed + attempt * 0x9e3779b1) >>> 0);
    const arr = steps.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (startsWithCorrectPrefix(arr)) continue;
    return {
      steps: arr.map((s) => ({ id: s.id, label: s.label, kind: s.kind })),
      correct,
    };
  }
  throw new Error(`genSeq: seed=${shuffleSeed} 打乱 1000 次仍无法避开正确前缀`);
}

export { };

if (isCli(import.meta.url)) {
  const seed = Number(process.argv[2] || 23);
  const spec = {
    type: 'seq',
    buttons: 6,
    correct: 4,
    traps: 2,
    shuffleSeed: seed,
    steps: [
      { id: 'knock', label: '敲两下门', kind: 'ok' },
      { id: 'wait', label: '等三秒', kind: 'ok' },
      { id: 'say', label: '说「客房服务」', kind: 'ok' },
      { id: 'swipe', label: '刷卡进门', kind: 'ok' },
      { id: 'card-first', label: '直接刷卡', kind: 'trap' },
      { id: 'push', label: '用力推门', kind: 'trap' },
    ],
  };
  const out = genSeq(spec);
  console.log(JSON.stringify(out, null, 2));
}
