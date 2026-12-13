const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('node:child_process');
const { mkdir, copyFile } = require('node:fs/promises');
const { COPYFILE_EXCL } = require('node:fs').constants;
const { join } = require('node:path');
const { createInterface } = require('node:readline');

let server;
let window;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => window?.focus());
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => server?.kill());
  app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox('Anti Lag Router', error.message);
    app.quit();
  });
}

async function start() {
  const root = app.getAppPath();
  const data = app.getPath('userData');
  const config = join(data, 'routes.json');
  await mkdir(data, { recursive: true });
  await copyFile(join(root, 'config', 'routes.example.json'), config, COPYFILE_EXCL).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });

  const address = await new Promise((resolve, reject) => {
    let diagnostics = '';
    const timer = setTimeout(() => reject(new Error('O painel não respondeu a tempo.')), 10000);
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    if (process.platform === 'darwin') env.PATH = `/opt/homebrew/bin:/usr/local/bin:${env.PATH ?? '/usr/bin:/bin'}`;
    server = spawn(process.execPath, [join(root, 'src', 'panel.js'), '--port', '18788', '--config', config], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    server.stderr.setEncoding('utf8').on('data', (chunk) => { diagnostics = (diagnostics + chunk).slice(-4000); });
    server.once('error', (error) => { clearTimeout(timer); reject(error); });
    server.once('exit', () => {
      clearTimeout(timer);
      reject(new Error(diagnostics || 'O painel encerrou antes de abrir.'));
      if (window && !window.isDestroyed()) window.close();
    });
    createInterface({ input: server.stdout }).on('line', (line) => {
      const match = /^Painel disponível em (http:\/\/127\.0\.0\.1:\d+)$/.exec(line);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });

  window = new BrowserWindow({
    title: 'Anti Lag Router', width: 1050, height: 800, autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== address) event.preventDefault();
  });
  await window.loadURL(address);
}
