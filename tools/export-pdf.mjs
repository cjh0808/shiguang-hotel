// Markdown → 提交用 PDF（Edge headless 打印，无外部依赖）
// 用法：node tools/export-pdf.mjs docs/04_设计思路文档.md 提交材料/04_设计思路文档.pdf
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const readText = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const fail = (m) => { console.error('FAIL ' + m); process.exit(1); };
const ok = (m) => console.log('OK   ' + m);

const [src, out] = process.argv.slice(2);
if (!src || !out) fail('用法：node tools/export-pdf.mjs <输入.md> <输出.pdf>');

const md = readText(src);

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<span class="lnk">$1<span class="url">$2</span></span>');
  return t;
}

function toHtml(src) {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let list = null;
  const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  while (i < lines.length) {
    const ln = lines[i];
    if (/^```/.test(ln)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++;
      closeList();
      out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>');
      continue;
    }
    if (/^\s*$/.test(ln)) { closeList(); i++; continue; }
    if (/^#{1,6}\s/.test(ln)) {
      closeList();
      const m = /^(#{1,6})\s+(.*)$/.exec(ln);
      const lvl = m[1].length;
      const id = 'h' + i;
      out.push('<h' + lvl + ' id="' + id + '">' + inline(m[2].trim()) + '</h' + lvl + '>');
      i++;
      continue;
    }
    if (/^\s*>\s?/.test(ln)) {
      closeList();
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push('<blockquote>' + inline(buf.join(' ')) + '</blockquote>');
      continue;
    }
    if (/^\s*\|/.test(ln) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1])) {
      closeList();
      const row = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const head = row(ln);
      i += 2;
      const body = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { body.push(row(lines[i])); i++; }
      out.push('<table><thead><tr>' + head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>');
      for (const r of body) out.push('<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>');
      out.push('</tbody></table>');
      continue;
    }
    if (/`[^`]`|^---$/.test(ln) && /^---$/.test(ln.trim())) { closeList(); out.push('<hr>'); i++; continue; }
    const li = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(ln);
    if (li) {
      const tag = /^\d/.test(li[2]) ? 'ol' : 'ul';
      if (list !== tag) { closeList(); out.push('<' + tag + '>'); list = tag; }
      out.push('<li>' + inline(li[3]) + '</li>');
      i++;
      continue;
    }
    closeList();
    const buf = [ln];
    i++;
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i]) && !/^\s*\|/.test(lines[i]) && !/^```/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i]) && !/^\s*>/.test(lines[i])) {
      buf.push(lines[i]); i++;
    }
    out.push('<p>' + inline(buf.join(' ')) + '</p>');
  }
  closeList();
  return out.join('\n');
}

const title = (md.match(/^#\s+(.+)$/m) || [, path.basename(src, '.md')])[1];
const css = `
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
html { -webkit-print-color-adjust: exact; }
body { font-family: "SimSun", "Songti SC", serif; font-size: 10.5pt; line-height: 1.75; color: #222; margin: 0; }
h1, h2, h3, h4 { font-family: "SimHei", "Microsoft YaHei", sans-serif; color: #111; page-break-after: avoid; }
h1 { font-size: 20pt; margin: 0 0 4mm; border-bottom: 1.5pt solid #111; padding-bottom: 2mm; }
h2 { font-size: 14pt; margin: 7mm 0 3mm; border-left: 3pt solid #333; padding-left: 2.5mm; }
h3 { font-size: 12pt; margin: 5mm 0 2mm; }
h4 { font-size: 11pt; margin: 4mm 0 1.5mm; }
p { margin: 0 0 2.4mm; text-align: justify; }
ul, ol { margin: 0 0 2.5mm; padding-left: 6mm; }
li { margin-bottom: 0.8mm; }
code { font-family: Consolas, "Courier New", monospace; font-size: 9pt; background: #f2f2f2; padding: 0.3mm 1mm; border-radius: 1mm; word-break: break-all; }
pre { background: #f6f6f6; border: 0.3pt solid #ccc; padding: 2.5mm; overflow: hidden; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
pre code { background: none; padding: 0; font-size: 8.5pt; line-height: 1.5; }
table { width: 100%; border-collapse: collapse; margin: 2mm 0 4mm; font-size: 9.5pt; page-break-inside: auto; }
th, td { border: 0.4pt solid #999; padding: 1.2mm 1.8mm; text-align: left; vertical-align: top; }
th { background: #ececec; font-family: "SimHei", sans-serif; font-weight: normal; }
tr { page-break-inside: avoid; }
blockquote { margin: 2mm 0; padding: 1.5mm 3mm; border-left: 2.5pt solid #bbb; color: #555; background: #fafafa; }
hr { border: none; border-top: 0.5pt solid #ccc; margin: 5mm 0; }
.lnk { color: #1a4b8c; }
.url { font-size: 8pt; color: #777; margin-left: 1mm; }
h1 { page-break-before: avoid; }
h2 { page-break-before: auto; }
`;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>\n${toHtml(md)}\n</body></html>`;

const tmpHtml = path.join(ROOT, '.tmp', 'export-' + path.basename(out, '.pdf') + '.html');
const tmpPdf = path.join(ROOT, '.tmp', 'export-' + path.basename(out, '.pdf') + '.pdf');
const profile = path.join(ROOT, '.tmp', 'edge-profile');
fs.mkdirSync(path.dirname(tmpHtml), { recursive: true });
fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
fs.writeFileSync(tmpHtml, html, 'utf8');

if (!fs.existsSync(EDGE)) fail('找不到 Edge：' + EDGE);
try {
  execFileSync(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--skip-default-browser-check',
    '--user-data-dir=' + profile,
    '--no-pdf-header-footer',
    '--print-to-pdf=' + tmpPdf, 'file:///' + tmpHtml.replace(/\\/g, '/'),
  ], { stdio: 'ignore', timeout: 120000 });
} catch (e) {
  // Edge 打印时偶尔返回非零退出码但 PDF 已经落盘，交给下面的存在性检查判定
}

if (!fs.existsSync(tmpPdf) || fs.statSync(tmpPdf).size < 2000) {
  fail('PDF 没生成出来（Edge headless 未落盘）：' + tmpPdf);
}
fs.copyFileSync(tmpPdf, path.join(ROOT, out));
if (!process.env.KEEP_HTML) fs.rmSync(tmpHtml, { force: true });
else console.log('KEEP ' + tmpHtml);
fs.rmSync(tmpPdf, { force: true });
const kb = (fs.statSync(path.join(ROOT, out)).size / 1024).toFixed(0);
ok('PDF → ' + out + '（' + kb + ' KB，' + md.split('\n').length + ' 行源）');
