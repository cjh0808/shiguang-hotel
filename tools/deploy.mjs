/* 一键部署：推代码 → 开 Pages → 等构建 → 验线上链接。
 * 用法：在 PowerShell 里设一次环境变量后执行（token 不落盘、不写进任何文件）：
 *   $env:GITHUB_TOKEN = 'github_pat_xxx'
 *   node tools/deploy.mjs
 * 之后每次更新只需 node tools/deploy.mjs（会推当前分支并复用已有 Pages 配置）。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const token = process.env.GITHUB_TOKEN || '';
const owner = 'cjh0808';
const repo = 'shiguang-hotel';
const branch = 'master';
const remoteBranch = 'main';

if (!token) {
  console.error('缺 GITHUB_TOKEN：先 $env:GITHUB_TOKEN = \'github_pat_...\' 再跑');
  process.exit(1);
}

const api = (p, init = {}) => fetch('https://api.github.com' + p, {
  ...init,
  headers: {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'shiguang-deploy',
    ...(init.headers || {}),
  },
});

function git(args, env = {}) {
  return execFileSync('git', args, { stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...env } }).toString();
}

const t0 = Date.now();
const log = (m) => console.log('[' + ((Date.now() - t0) / 1000).toFixed(1) + 's] ' + m);

// 1) 推送（token 走 URL，不写进 remote，不写进 .git/config）
log('推送 ' + branch + ' → ' + remoteBranch);
try {
  const hasRemoteRef = (() => { try { git(['rev-parse', '--verify', 'refs/remotes/origin/' + remoteBranch]); return true; } catch (e) { return false; } })();
  git(['push', '--force-with-lease', 'https://x-access-token:' + token + '@github.com/' + owner + '/' + repo + '.git', branch + ':' + remoteBranch]);
  log('推送完成' + (hasRemoteRef ? '' : '（首次推送）'));
} catch (e) {
  console.error('推送失败：\n' + (e.stderr?.toString() || e.message));
  process.exit(1);
}

// 2) 开 Pages（已开过就更新配置）
log('配置 Pages：source = ' + remoteBranch + ' / (root)');
const body = { source: { branch: remoteBranch, path: '/' } };
let r = await api('/repos/' + owner + '/' + repo + '/pages', { method: 'PUT', body: JSON.stringify(body) });
if (r.status === 201 || r.status === 204) log('Pages 已创建/更新');
else if (r.status === 409) log('Pages 已存在，改配置');
else if (r.status >= 400 && r.status !== 404) {
  const t = await r.text();
  if (r.status === 403) console.error('403：token 缺 Pages 写权限（需要 Pages: Read and write）\n' + t.slice(0, 300));
  else console.error('Pages 配置失败 ' + r.status + '：' + t.slice(0, 300));
  if (r.status !== 404) process.exit(1);
}

// 3) 等构建
const url = 'https://' + owner + '.github.io/' + repo + '/';
log('等构建（最多 5 分钟）：' + url);
let ok = false;
for (let i = 0; i < 60; i++) {
  await new Promise((res2) => setTimeout(res2, 5000));
  try {
    const info = await api('/repos/' + owner + '/' + repo + '/pages');
    if (info.ok) {
      const j = await info.json();
      if (j.status === 'built' || j.status === 'null' || j.status === undefined) {
        const page = await fetch(j.html_url || url, { redirect: 'follow' });
        if (page.ok) { log('构建成功：' + (j.html_url || url)); ok = true; break; }
      }
      log('构建状态 ' + (j.status || 'building') + ' …');
    }
  } catch (e) { /* 构建期间 404/超时都正常 */ }
}
if (!ok) { console.error('5 分钟内未等到构建完成，去 Actions 标签页看日志'); process.exit(1); }

// 4) 线上冒烟：首页 200 + 跳主页 + game/index.html 可达 + 关键资源齐全
const checks = [];
const head = await fetch(url, { redirect: 'follow' });
checks.push(['首页 200', head.ok]);
const html = await head.text();
checks.push(['首页含跳转', /game\/index\.html/.test(html)]);
// 注意：剧情文本在构建期已编译进 game/data/finale.js（构建产物），运行时不再请求 story.json
for (const f of ['game/index.html', 'game/js/main.js', 'game/data/chapters.js', 'game/css/app.css', 'game/data/recaps.js', 'game/data/finale.js', 'game/data/ch1.js']) {
  const res = await fetch(new URL(f, url));
  checks.push([f, res.ok]);
}
let failed = 0;
for (const [name, pass] of checks) { console.log((pass ? 'OK   ' : 'FAIL ') + name); if (!pass) failed++; }
if (failed) { console.error('线上冒烟失败 ' + failed + ' 项'); process.exit(1); }
console.log('\n部署完成：' + url);
