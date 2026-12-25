// Local static server for phone play-testing on the same Wi-Fi (no public access, no data upload).
// Usage: node tools/serve.mjs [port]
// Phone: http://<your-lan-ip>:<port>
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', 'game');
const port = Number(process.argv[2] || 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.resolve(root, rel);
  if (!file.startsWith(root)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    }).end(buf);
  });
}).listen(port, () => {
  const nets = os.networkInterfaces();
  const lan = [];
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((n) => {
      if (n.family === 'IPv4' && !n.internal) lan.push(n.address + '  (' + name + ')');
    });
  });
  console.log('serving ' + root);
  console.log('  local:  http://127.0.0.1:' + port + '/');
  lan.forEach((a) => console.log('  lan:    http://' + a.split('  ')[0] + ':' + port + '/   ' + a.split('  ')[1]));
  if (!lan.length) console.log('  lan:    (no IPv4 interface found)');
});
