/**
 * پوستهٔ دسکتاپ: نسخهٔ وب منتشرشده (پوشهٔ docs) را از app/ با یک سرور محلی (127.0.0.1) زیر مسیر /Sandogh نشان می‌دهد.
 * پورت ثابت است تا آدرس (و در نتیجه IndexedDB) بین اجراها یکی بماند.
 */
const { app, BrowserWindow, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 47831;
const ROOT = path.join(__dirname, 'app');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

const BASE = '/Sandogh';

function serve() {
  return http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '') {
      res.writeHead(302, { Location: `${BASE}/` }).end();
      return;
    }
    if (!urlPath.startsWith(`${BASE}/`) && urlPath !== BASE) {
      res.writeHead(404).end();
      return;
    }
    const rel = urlPath.slice(BASE.length) || '/';
    let file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) {
      res.writeHead(403).end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    title: 'صندوق شب‌زنده‌داران',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  // لینک‌های بیرونی در مرورگر باز شوند، نه داخل برنامه
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(`http://127.0.0.1:${PORT}`)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(`http://127.0.0.1:${PORT}${BASE}/`);
}

app.whenReady().then(() => {
  const server = serve();
  server.listen(PORT, '127.0.0.1', createWindow);
  app.on('before-quit', () => server.close());
});

app.on('window-all-closed', () => app.quit());
