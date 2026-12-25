/* 章节构建：spec-<章>.json → 调三个生成器填 mech → 并入文案 → 写 game/data/<章>.js
 * 同时把该章自动登记进 game/data/chapters.js（只追加带标记的注册块，幂等）。
 * 用法：node tools/gen/build-chapter.mjs ch2
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { genPack } from './gen-pack.mjs';
import { genSeq } from './gen-seq.mjs';
import { genTiming } from './gen-timing.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const COLORS = ['#b08968', '#7f8c9b', '#d8d1c0', '#a8563f', '#6b8f71'];

function sq(s) {
  return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n') + "'";
}

function resolveMech(src) {
  if (!src || typeof src.type !== 'string') throw new Error('mech 缺少 type');
  if (src.type === 'pack') {
    const board = genPack(src);
    const seed = src.seed | 0;
    return {
      type: 'pack',
      cols: board.cols,
      rows: board.rows,
      blocked: board.blocked,
      deadStyle: src.deadStyle,
      items: board.items.map((it, i) => ({
        shape: it.shape,
        color: COLORS[((seed + i) % COLORS.length + COLORS.length) % COLORS.length],
        label: it.name,
      })),
    };
  }
  if (src.type === 'seq') {
    const seq = genSeq(src);
    return {
      type: 'seq',
      steps: seq.steps.map((s) => ({ k: s.id, label: s.label })),
      correct: seq.correct,
    };
  }
  if (src.type === 'timing') {
    const cfg = genTiming(src);
    return {
      type: 'timing',
      hits: cfg.hits,
      windowPct: cfg.windowPct,
      speed: cfg.speed,
      windowCenter: cfg.windowCenter,
    };
  }
  if (src.type === 'combo') {
    if (!Array.isArray(src.stages) || src.stages.length < 2) throw new Error('combo 至少需要 2 段');
    const stages = src.stages.map((st) => {
      const out = resolveMech(st);
      if (typeof st.prompt === 'string') out.prompt = st.prompt;
      return out;
    });
    return { type: 'combo', stages };
  }
  throw new Error('未知机制类型: ' + src.type);
}

function fmtShape(shape) {
  return '[' + shape.map(([x, y]) => `[${x}, ${y}]`).join(', ') + ']';
}
function fmtBlocked(blocked) {
  return '[' + (blocked || []).map(([x, y]) => `[${x}, ${y}]`).join(', ') + ']';
}
function fmtItem(it) {
  return `{ shape: ${fmtShape(it.shape)}, color: ${sq(it.color)}, label: ${sq(it.label)} }`;
}
function fmtStep(s) {
  return `{ k: ${sq(s.k)}, label: ${sq(s.label)} }`;
}
function fmtMech(m, ind) {
  const promptLine = typeof m.prompt === 'string' ? `${ind}  prompt: ${sq(m.prompt)},` : null;
  if (m.type === 'pack') {
    const lines = [`${ind}{`, `${ind}  type: 'pack', cols: ${m.cols}, rows: ${m.rows},`];
    if (promptLine) lines.push(promptLine);
    lines.push(`${ind}  blocked: ${fmtBlocked(m.blocked)},`);
    if (m.deadStyle) lines.push(`${ind}  deadStyle: ${sq(m.deadStyle)},`);
    lines.push(`${ind}  items: [`);
    lines.push(m.items.map((it) => `${ind}    ${fmtItem(it)}`).join(',\n'));
    lines.push(`${ind}  ],`, `${ind}}`);
    return lines.join('\n');
  }
  if (m.type === 'seq') {
    const lines = [`${ind}{`, `${ind}  type: 'seq',`];
    if (promptLine) lines.push(promptLine);
    lines.push(`${ind}  steps: [`);
    lines.push(m.steps.map((s) => `${ind}    ${fmtStep(s)}`).join(',\n'));
    lines.push(`${ind}  ],`);
    lines.push(`${ind}  correct: [${m.correct.map(sq).join(', ')}],`, `${ind}}`);
    return lines.join('\n');
  }
  if (m.type === 'timing') {
    if (!promptLine) {
      return `${ind}{ type: 'timing', hits: ${m.hits}, windowPct: ${m.windowPct}, speed: ${m.speed}, windowCenter: ${m.windowCenter} }`;
    }
    return [
      `${ind}{`,
      `${ind}  type: 'timing',`,
      promptLine,
      `${ind}  hits: ${m.hits}, windowPct: ${m.windowPct}, speed: ${m.speed}, windowCenter: ${m.windowCenter},`,
      `${ind}}`,
    ].join('\n');
  }
  if (m.type === 'combo') {
    const lines = [`${ind}{`, `${ind}  type: 'combo',`];
    if (promptLine) lines.push(promptLine);
    lines.push(`${ind}  stages: [`);
    lines.push(m.stages.map((st) => fmtMech(st, ind + '    ')).join(',\n'));
    lines.push(`${ind}  ]`, `${ind}}`);
    return lines.join('\n');
  }
  throw new Error('未知机制类型: ' + m.type);
}
function fmtLevel(lv, ind) {
  const mechText = fmtMech(lv.mech, ind + '  ').replace(/^ +/, '');
  return [
    `${ind}{`,
    `${ind}  id: ${sq(lv.id)},`,
    `${ind}  name: ${sq(lv.name)},`,
    `${ind}  prompt: ${sq(lv.prompt)},`,
    `${ind}  win: ${sq(lv.win)},`,
    `${ind}  mech: ${mechText},`,
    `${ind}}`,
  ].join('\n');
}

function buildChapter(chapterArg) {
  const specPath = path.join(HERE, `spec-${chapterArg}.json`);
  const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  const chapter = spec.chapter || chapterArg;
  const sgKey = 'CH' + spec.num;
  const levels = spec.levels.map((lv) => {
    for (const k of ['id', 'name', 'prompt', 'win']) {
      if (typeof lv[k] !== 'string' || !lv[k]) throw new Error(`${lv.id || '?'} 缺少文案字段 ${k}`);
    }
    if (lv.win.length > 40) throw new Error(`${lv.id} win 超过 40 字`);
    return {
      id: lv.id,
      name: lv.name,
      prompt: lv.prompt,
      win: lv.win,
      mech: resolveMech(lv.mech),
    };
  });

  const body = levels.map((lv) => fmtLevel(lv, '    ')).join(',\n');
  const out = `/* 第 ${spec.num} 章关卡数据（由 tools/gen/build-chapter.mjs 从 tools/gen/spec-${chapter}.json 生成，勿手改）
 * 通过 globalThis.SG.${sgKey} 暴露给浏览器与 Node 测试。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const LEVELS = [
${body}
  ];

  SG.${sgKey} = { levels: LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;
  const dataPath = path.join(ROOT, 'game', 'data', `${chapter}.js`);
  fs.writeFileSync(dataPath, out, 'utf8');

  registerChapter(spec, chapter, sgKey);
  console.log(`[build] ${chapter}: ${levels.length} 关 → game/data/${chapter}.js（${Buffer.byteLength(out, 'utf8')} bytes）`);
  console.log(`[build] chapters.js 已登记 ${chapter}（source=${sgKey}, title=${spec.title}）`);
}

function registerChapter(spec, chapter, sgKey) {
  const chaptersPath = path.join(ROOT, 'game', 'data', 'chapters.js');
  const src = fs.readFileSync(chaptersPath, 'utf8');
  const card = spec.card || { id: '', title: '', text: '' };
  const block = [
    `  /* gen:${chapter}:start */`,
    '  CHAPTERS.push({',
    `    id: ${sq(chapter)},`,
    `    num: ${spec.num},`,
    `    title: ${sq(spec.title)},`,
    `    source: ${sq(sgKey)},`,
    '    card: {',
    `      id: ${sq(card.id)},`,
    `      title: ${sq(card.title)},`,
    `      text: ${sq(card.text)},`,
    '    },',
    '  });',
    `  /* gen:${chapter}:end */`,
  ].join('\n');
  const re = new RegExp('  /\\* gen:' + chapter + ':start \\*/[\\s\\S]*?  /\\* gen:' + chapter + ':end \\*/');
  let next;
  if (re.test(src)) {
    next = src.replace(re, block);
  } else {
    if (new RegExp("\\bid:\\s*['\"]" + chapter + "['\"]").test(src)) {
      next = src;
    } else {
      const marker = '  /* 展平成全局关卡序列';
      const idx = src.indexOf(marker);
      if (idx < 0) throw new Error('chapters.js 找不到插入点');
      next = src.slice(0, idx) + block + '\n\n' + src.slice(idx);
    }
  }
  if (next !== src) fs.writeFileSync(chaptersPath, next, 'utf8');
}

const chapterArg = process.argv[2];
if (!chapterArg) {
  console.error('用法：node tools/gen/build-chapter.mjs <章，如 ch2>');
  process.exit(1);
}
try {
  buildChapter(chapterArg);
} catch (err) {
  console.error('BUILD FAILED:', err && err.stack ? err.stack : String(err));
  process.exit(1);
}
