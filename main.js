const { app, BrowserWindow, ipcMain, screen, nativeImage, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { attachFullscreen } = require('./fullscreen');

app.setName('FISH');

const BOUNDS_FILE = () => path.join(app.getPath('userData'), 'window-bounds.json');
const ICON_FILE = path.join(__dirname, 'build', 'icon.ico');

// ---------------------------------------------------------------
// 混合模式：优先用外部的 tank.html，找不到才用打包进 EXE 的那份
//   1. 便携版 exe 所在目录（electron-builder portable 会给出这个变量）
//   2. exe 旁边       ← 平时更新生物只需要替换这一个文件
//   3. 用户数据目录    ← 装在不方便写的目录时，也能把文件丢这儿更新
//   4. 内置兜底        ← 打包在 resources 里，删了外部的也不会崩
// ---------------------------------------------------------------
function candidateTanks() {
  const list = [];
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableDir) list.push(path.join(portableDir, 'tank.html'));
  list.push(path.join(path.dirname(process.execPath), 'tank.html'));
  list.push(path.join(app.getPath('userData'), 'tank.html'));
  return list;
}

function pickTank() {
  const builtin = path.join(__dirname, 'tank.html');
  for (const p of candidateTanks()) {
    try {
      const st = fs.statSync(p);
      if (st.isFile() && st.size > 1024) return { file: p, external: true };
    } catch (e) { /* 没有就用下一个 */ }
  }
  return { file: builtin, external: false };
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  let win = null;
  let full = null;
  let saveTimer = null;

  function readBounds() {
    try {
      const d = JSON.parse(fs.readFileSync(BOUNDS_FILE(), 'utf8'));
      if (d && Number.isFinite(d.width) && Number.isFinite(d.height) &&
          Number.isFinite(d.x) && Number.isFinite(d.y)) return d;
    } catch (e) { /* 首次运行没有存档 */ }
    return null;
  }

  // 存档里的位置可能来自已经拔掉的显示器，落在屏幕外就丢掉
  function isOnScreen(b) {
    return screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      const overlapX = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
      const overlapY = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
      return overlapX > 80 && overlapY > 80;
    });
  }

  function defaultBounds() {
    const a = screen.getPrimaryDisplay().workArea;
    const width = 320;
    const height = 270;
    return { width, height, x: a.x + a.width - width - 16, y: a.y + a.height - height - 16 };
  }

  function saveBounds() {
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    if (full && full.isFull()) return;        // 别把全屏尺寸存成正常尺寸
    try {
      fs.writeFileSync(BOUNDS_FILE(), JSON.stringify(win.getBounds()));
    } catch (e) { /* 写不进去也不影响使用 */ }
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveBounds, 400);
  }

  function createWindow() {
    let b = readBounds();
    if (!b || !isOnScreen(b)) b = defaultBounds();

    win = new BrowserWindow({
      width: b.width,
      height: b.height,
      x: b.x,
      y: b.y,
      minWidth: 280,
      minHeight: 230,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: false,
      resizable: true,
      hasShadow: false,
      backgroundColor: '#00000000',
      title: 'FISH',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(__dirname, 'preload.js')
      }
    });

    const icon = nativeImage.createFromPath(ICON_FILE);
    if (!icon.isEmpty()) win.setIcon(icon);

    const tank = pickTank();
    console.log('[FISH] tank =', tank.file, tank.external ? '(external)' : '(builtin)');
    // 留一份小抄，方便日后确认到底用的哪个文件
    try {
      fs.writeFileSync(path.join(app.getPath('userData'), 'tank-source.txt'),
        tank.file + '\n' + (tank.external ? 'external' : 'builtin'));
    } catch (e) { /* 写不了就算了 */ }
    win.loadFile(tank.file);
    win.setAlwaysOnTop(true, 'floating');

    // 全屏：交给窗口层，能盖住任务栏；Esc 退出
    full = attachFullscreen(win, (on) => {
      if (win && !win.isDestroyed()) win.webContents.send('win-full-state', on);
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape' && full.isFull()) full.exit();
    });

    win.on('moved', scheduleSave);
    win.on('resized', scheduleSave);
    win.on('close', saveBounds);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
  });

  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.on('window-all-closed', () => app.quit());

  ipcMain.on('win-close', () => { if (win) win.close(); });

  ipcMain.on('win-pin', (_event, value) => {
    if (win) win.setAlwaysOnTop(!!value, 'floating');
  });

  ipcMain.on('win-toggle-full', () => { if (full) full.toggle(); });

  ipcMain.on('win-exit-full', () => { if (full) full.exit(); });
}
