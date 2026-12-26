/* 文本槽位工具：剧情文案的唯一入口
 *
 * 用法：
 *   node tools/gen/text.mjs list            打印全部槽位（Markdown 表格，含现文案与字数上限）
 *   node tools/gen/text.mjs apply <file>    把 text/story.json 里的文案回填进数据并重新生成
 *
 * 设计约束（写死在下面，改上限就改这里）：
 *   - 本工具只碰「故事文本」：每关 win（过关句）、章卡 title/text、结局屏 title/opener/note。
 *   - 不碰每关 prompt（开场提示）——prompt 与玩法耦合，由主线维护。
 *   - 不碰按钮 label —— 那是机制文案。
 *   - 第 1 章是手写数据（game/data/ch1.js），没有 spec，因此用行内正则回填，其余章节改 spec 再重新生成。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GEN_DIR = path.join(ROOT, 'tools', 'gen');
const DATA_DIR = path.join(ROOT, 'game', 'data');

const LIMITS = {
  win: 40, // 04 §6：每关结算只给一句（≤40 字）
  cardTitle: 24,
  cardText: 48,
  finaleTitle: 24,
  finaleOpener: 90,
  finaleNote: 48,
};

const CHAPTER_NUMS = [2, 3, 4, 5];

/** 统一换行：仓库里 checkout 出来是 CRLF，正则按 LF 写；写回时也统一成 LF 交给 git 归一 */
const norm = (s) => s.replace(/\r\n/g, '\n');

function readText(file) {
  return norm(fs.readFileSync(file, 'utf8'));
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function specPath(n) {
  return path.join(GEN_DIR, `spec-ch${n}.json`);
}

/** 读出全部槽位（含现值），供 list 与 apply 共用 */
function collectSlots() {
  const out = [];

  // 第 1 章：手写数据
  const ch1 = readText(path.join(DATA_DIR, 'ch1.js'));
  const ch1Blocks = ch1.split(/\n    \{\n/).slice(1);
  for (const blk of ch1Blocks) {
    const id = (blk.match(/id: '([^']+)'/) || [])[1];
    const name = (blk.match(/name: '([^']*)'/) || [])[1];
    const win = (blk.match(/win: '([^']*)'/) || [])[1];
    if (!id) continue;
    out.push({ kind: 'level', id, name, field: 'win', current: win, limit: LIMITS.win });
  }

  // 第 2~5 章：spec 驱动
  for (const n of CHAPTER_NUMS) {
    const spec = readJson(specPath(n));
    if (spec.card) {
      out.push({ kind: 'card', id: `ch${n}`, field: 'title', current: spec.card.title, limit: LIMITS.cardTitle });
      out.push({ kind: 'card', id: `ch${n}`, field: 'text', current: spec.card.text, limit: LIMITS.cardText });
    }
    for (const lv of spec.levels) {
      out.push({ kind: 'level', id: lv.id, name: lv.name, field: 'win', current: lv.win, limit: LIMITS.win });
    }
  }

  // 第 1 章章卡（写在 chapters.js 里）
  const chapters = readText(path.join(DATA_DIR, 'chapters.js'));
  const ch1Card = chapters.match(/id: 'ch1',[\s\S]*?card: \{[\s\S]*?title: '([^']*)',\s*\n\s*text: '([^']*)'/);
  if (ch1Card) {
    out.push({ kind: 'card', id: 'ch1', field: 'title', current: ch1Card[1], limit: LIMITS.cardTitle });
    out.push({ kind: 'card', id: 'ch1', field: 'text', current: ch1Card[2], limit: LIMITS.cardText });
  }

  // 结局屏
  const finale = readText(path.join(DATA_DIR, 'finale.js'));
  out.push({ kind: 'finale', id: 'finale', field: 'title', current: (finale.match(/title: '([^']*)'/) || [])[1] || '', limit: LIMITS.finaleTitle });
  out.push({ kind: 'finale', id: 'finale', field: 'opener', current: (finale.match(/opener: '([^']*)'/) || [])[1] || '', limit: LIMITS.finaleOpener });
  out.push({ kind: 'finale', id: 'finale', field: 'note', current: (finale.match(/note: '([^']*)'/) || [])[1] || '', limit: LIMITS.finaleNote });

  return out;
}

function list() {
  const slots = collectSlots();
  const lines = [];
  lines.push('| 槽位 | 章/关 | 名字 | 字段 | 字数上限 | 现文案 |');
  lines.push('|---|---|---|---|---|---|');
  for (const s of slots) {
    lines.push(`| ${s.kind} | ${s.id} | ${s.name || ''} | ${s.field} | ${s.limit} | ${String(s.current || '').replace(/\|/g, '\\|')} |`);
  }
  lines.push('');
  lines.push(`共 ${slots.length} 个槽位。`);
  console.log(lines.join('\n'));
}

/** 把当前文案导出成 text/story.json（外部模型的起点文件） */
function exportStory(outFile) {
  const slots = collectSlots();
  const story = { wins: {}, cards: {}, finale: {} };
  for (const s of slots) {
    if (s.kind === 'level') story.wins[s.id] = s.current;
    else if (s.kind === 'card') {
      story.cards[s.id] = story.cards[s.id] || {};
      story.cards[s.id][s.field] = s.current;
    } else {
      story.finale[s.field] = s.current;
    }
  }
  const target = path.resolve(ROOT, outFile || 'text/story.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(story, null, 2) + '\n', 'utf8');
  console.log(`[text] 已导出 ${slots.length} 个槽位 → ${path.relative(ROOT, target)}`);
}

function assertClean(text, slot) {
  if (typeof text !== 'string' || !text.trim()) throw new Error(`槽位 ${slot.id}.${slot.field} 不能为空`);
  if (/[']/.test(text)) throw new Error(`槽位 ${slot.id}.${slot.field} 含英文单引号，会破坏数据文件：${text}`);
  if (/[\r\n]/.test(text)) throw new Error(`槽位 ${slot.id}.${slot.field} 不能换行`);
  const len = Array.from(text).length;
  if (len > slot.limit) throw new Error(`槽位 ${slot.id}.${slot.field} 超字数：${len} > ${slot.limit}`);
}

/** 在 spec JSON 文本里按 level id 定位并替换 win */
function patchSpecWin(text, id, win) {
  const re = new RegExp('("id": "' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '",[\\s\\S]*?"win": ")((?:[^"\\\\]|\\\\.)*)(")');
  if (!re.test(text)) throw new Error(`spec 里找不到关卡 ${id} 的 win`);
  return text.replace(re, (_m, a, _old, c) => a + win.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + c);
}

/** 第 1 章手写数据：按 id 定位替换 win */
function patchCh1Win(text, id, win) {
  const re = new RegExp("(id: '" + id + "',[\\s\\S]*?win: ')([^']*)(')");
  if (!re.test(text)) throw new Error(`ch1.js 里找不到关卡 ${id} 的 win`);
  return text.replace(re, (_m, a, _old, c) => a + win + c);
}

/** spec 里的章节卡（build-chapter 会把它回写到 chapters.js） */
function patchSpecCard(text, field, value) {
  if (!/"card": \{/.test(text)) throw new Error('spec 里没有 card 段');
  const re = new RegExp('("card": \\{[\\s\\S]*?"' + field + '": ")((?:[^"\\\\]|\\\\.)*)(")');
  if (!re.test(text)) throw new Error('spec 的 card 段里找不到 ' + field);
  return text.replace(re, (_m, a, _old, c) => a + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + c);
}

function patchFinale(text, key, value) {
  const re = new RegExp("(" + key + ": ')([^']*)(')");
  if (!re.test(text)) throw new Error(`finale.js 里找不到 ${key}`);
  return text.replace(re, (_m, a, _old, c) => a + value + c);
}

function apply(file) {
  const story = readJson(path.resolve(ROOT, file));
  const slots = collectSlots();
  const byKey = new Map();
  slots.forEach((s) => byKey.set(`${s.id}.${s.field}`, s));

  const unknown = [];
  const writes = [];

  // 1) 关卡 win（ch1 手写 + ch2~5 spec）
  const levelWins = story.wins || {};
  let ch1Text = readText(path.join(DATA_DIR, 'ch1.js'));
  const specText = {};
  for (const n of CHAPTER_NUMS) specText[n] = readText(specPath(n));

  for (const [id, win] of Object.entries(levelWins)) {
    const slot = byKey.get(`${id}.win`);
    if (!slot) { unknown.push(`${id}.win`); continue; }
    assertClean(win, slot);
    if (id.startsWith('1-')) {
      ch1Text = patchCh1Win(ch1Text, id, win);
    } else {
      const n = Number(id.split('-')[0]);
      if (!specText[n]) throw new Error(`没有 spec-ch${n}.json，无法回填 ${id}`);
      specText[n] = patchSpecWin(specText[n], id, win);
    }
    writes.push(`${id}.win`);
  }

  // 2) 章卡
  const cards = story.cards || {};
  const chaptersPath = path.join(DATA_DIR, 'chapters.js');
  let chaptersText = readText(chaptersPath);
  for (const [cid, card] of Object.entries(cards)) {
    for (const field of ['title', 'text']) {
      if (card[field] == null) continue;
      const slot = byKey.get(`${cid}.${field}`);
      if (!slot) { unknown.push(`${cid}.${field}`); continue; }
      assertClean(card[field], slot);
      if (cid === 'ch1') {
        const re = new RegExp("(id: 'ch1',[\\s\\S]*?card: \\{[\\s\\S]*?" + field + ": ')([^']*)(')");
        if (!re.test(chaptersText)) throw new Error(`chapters.js 里找不到 ch1 卡片的 ${field}`);
        chaptersText = chaptersText.replace(re, (_m, a, _old, c) => a + card[field] + c);
      } else {
        const n = Number(cid.replace('ch', ''));
        specText[n] = patchSpecCard(specText[n], field, card[field]);
      }
      writes.push(`${cid}.${field}`);
    }
  }

  // 3) 结局屏
  let finaleText = readText(path.join(DATA_DIR, 'finale.js'));
  const fin = story.finale || {};
  for (const key of ['title', 'opener', 'note']) {
    if (fin[key] == null) continue;
    const slot = byKey.get(`finale.${key}`);
    if (!slot) { unknown.push(`finale.${key}`); continue; }
    assertClean(fin[key], slot);
    finaleText = patchFinale(finaleText, key, fin[key]);
    writes.push(`finale.${key}`);
  }

  if (unknown.length) throw new Error('story.json 里有不存在或不可写的槽位：' + unknown.join(', '));

  // 落盘
  fs.writeFileSync(path.join(DATA_DIR, 'ch1.js'), ch1Text, 'utf8');
  for (const n of CHAPTER_NUMS) fs.writeFileSync(specPath(n), specText[n], 'utf8');
  fs.writeFileSync(chaptersPath, chaptersText, 'utf8');
  fs.writeFileSync(path.join(DATA_DIR, 'finale.js'), finaleText, 'utf8');

  // 重新生成 ch2~5（chapters.js 的章卡也从 spec 回写）
  for (const n of CHAPTER_NUMS) {
    execFileSync(process.execPath, [path.join(GEN_DIR, 'build-chapter.mjs'), `ch${n}`], { cwd: ROOT, stdio: 'inherit' });
  }

  console.log(`[text] 回填 ${writes.length} 个槽位：` + writes.join(', '));
  console.log('[text] 下一步：node game/tests/smoke.mjs && node tools/independent_check.mjs');
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'list') list();
else if (cmd === 'export') exportStory(arg);
else if (cmd === 'apply') {
  if (!arg) throw new Error('用法：node tools/gen/text.mjs apply text/story.json');
  apply(arg);
} else {
  console.log('用法：node tools/gen/text.mjs list | export [out.json] | apply <story.json>');
}
