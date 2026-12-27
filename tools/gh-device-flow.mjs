// 用 GitHub OAuth device flow 拿一个临时 token（不需要本机浏览器能打开 github.com）
// 用法: node tools/gh-device-flow.mjs [scope]
// 输出: 一次性 user_code + 轮询；拿到 token 后写 .tmp/token.txt（已 gitignore），用完即删
import { writeFileSync } from 'node:fs';
import dns from 'node:dns';
// 校园网对 github.com 的解析/连接不稳：强制 IPv4 优先 + 重试，避免轮询时 connect timeout
dns.setDefaultResultOrder('ipv4first');
const CLIENT_ID = '178c6fc778ccc68e1d6a'; // GitHub CLI 公共 client_id（device flow 专用，不含密钥）
const scope = process.argv[2] || 'repo';

const post = async (url, body, tries = 4) => {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      return r.json();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
};

const start = await post('https://github.com/login/device/code', { client_id: CLIENT_ID, scope });
if (!start.device_code) { console.log('FAIL 请求设备码失败:', JSON.stringify(start).slice(0, 200)); process.exit(1); }
console.log(`CODE ${start.user_code}`);
console.log(`URL ${start.verification_uri}`);
console.log(`提示: 用手机打开 ${start.verification_uri}，输入 ${start.user_code}，授权后本脚本自动继续`);

const interval = (start.interval || 5) * 1000;
const deadline = Date.now() + 10 * 60 * 1000;
let token = null;
while (!token && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, interval));
  const res = await post('https://github.com/login/oauth/access_token', {
    client_id: CLIENT_ID,
    device_code: start.device_code,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  });
  if (res.access_token) token = res.access_token;
  else if (res.error === 'authorization_pending' || res.error === 'slow_down') continue;
  else { console.log(`FAIL ${res.error} ${res.error_description || ''}`); process.exit(2); }
}
if (!token) { console.log('FAIL 超时（10 分钟未授权）'); process.exit(3); }
writeFileSync('.tmp/token.txt', token, 'utf8');
console.log('TOKEN_OK 已写入 .tmp/token.txt');
