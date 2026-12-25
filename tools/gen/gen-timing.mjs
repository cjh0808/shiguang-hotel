/* 时机关生成器：hits / windowPct / speed 原样落盘，窗口中心固定 50；
 * 收紧（windowPct×0.75、speed×1.15）由引擎自己算，这里不写。
 */
import { isCli } from './util.mjs';

export function genTiming(spec) {
  const { hits, windowPct, speed } = spec;
  if (!Number.isInteger(hits) || hits < 1) throw new Error('genTiming: hits 须为正整数');
  if (!(typeof windowPct === 'number' && windowPct > 0 && windowPct <= 100)) {
    throw new Error('genTiming: windowPct 须在 (0,100]');
  }
  if (!(typeof speed === 'number' && speed > 0)) throw new Error('genTiming: speed 须为正数');
  return { windowPct, speed, hits, windowCenter: 50 };
}

if (isCli(import.meta.url)) {
  console.log(JSON.stringify(genTiming({ hits: 2, windowPct: 15, speed: 30 }), null, 2));
}
