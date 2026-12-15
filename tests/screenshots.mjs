import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const WEB = path.resolve('web');
const OUT = path.resolve('screenshots-review/sizes');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const srv = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const filePath = path.join(WEB, urlPath === '/' ? 'index.html' : urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404);
    res.end('not found');
  }
});

await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

const SIZES = [
  [360, 740],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  // [3840, 2160] skipped in constrained container if OOM
];
const PAGES = ['index.html', 'refresh.html', 'chains.html'];

for (const page of PAGES) {
  const base = page.replace('.html', '');
  for (const [w, h] of SIZES) {
    const outFile = path.join(OUT, `${base}-${w}x${h}.png`);
    await run('/usr/bin/chromium', [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--disable-software-rasterizer',
      '--hide-scrollbars',
      `--window-size=${w},${h}`,
      '--virtual-time-budget=600',
      `--screenshot=${outFile}`,
      `http://127.0.0.1:${port}/${page}`,
    ], { timeout: 25000 });
  }
  console.log(`Captured 7 sizes for ${page}`);
}

srv.close();
console.log('All 21 screenshots saved to screenshots-review/sizes/');
