const { screen } = require('electron');

// 为什么不用 win.isFullScreen()：
// 无边框 + 透明的窗口在 Windows 上，进入全屏后 isFullScreen() 仍然返回 false，
// 于是「取反再设置」永远算成 true —— 点了只会一直进全屏、退不出来，按钮也一直亮着。
// 这里改成用事件 + 窗口尺寸自己记状态。
function attachFullscreen(win, onState) {
  let isFull = false;
  let saved = null;     // 进全屏前的窗口位置，退出时要还原
  let timer = null;

  function emit(on) {
    if (on === isFull) return;
    isFull = on;
    if (typeof onState === 'function') onState(on);
  }

  function coversScreen() {
    const b = win.getBounds();
    const d = screen.getDisplayMatching(b).bounds;
    return b.width >= d.width - 4 && b.height >= d.height - 4;
  }

  // 兜底：万一某个系统上 setFullScreen(false) 没还原，就自己把尺寸摆回去
  function reconcile() {
    if (!win || win.isDestroyed()) return;
    if (isFull && !coversScreen()) {
      if (saved) win.setBounds(saved);
      emit(false);
    } else {
      emit(coversScreen());
    }
  }

  win.on('enter-full-screen', () => emit(true));
  win.on('leave-full-screen', () => {
    emit(false);
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!win || win.isDestroyed() || isFull || !saved) return;
      const b = win.getBounds();
      if (b.width !== saved.width || b.height !== saved.height) win.setBounds(saved);
    }, 300);
  });

  return {
    isFull: () => isFull,
    toggle: () => {
      if (!win || win.isDestroyed()) return;
      if (isFull) {
        win.setFullScreen(false);
      } else {
        saved = win.getBounds();
        win.setFullScreen(true);
        emit(true);                 // 先点亮按钮，不等事件
      }
      clearTimeout(timer);
      timer = setTimeout(reconcile, 800);
    },
    exit: () => {
      if (win && !win.isDestroyed() && isFull) win.setFullScreen(false);
    }
  };
}

module.exports = { attachFullscreen };
