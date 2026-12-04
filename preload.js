const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  close: () => ipcRenderer.send('win-close'),
  pin: (value) => ipcRenderer.send('win-pin', value),
  // 全屏交给窗口层处理：setFullScreen 会盖住任务栏
  toggleFull: () => ipcRenderer.send('win-toggle-full'),
  exitFull: () => ipcRenderer.send('win-exit-full'),
  onFull: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('win-full-state', (_e, on) => cb(!!on));
  }
});
