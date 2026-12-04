/**
 * 打包脚本：优先使用本地已缓存的 Electron 压缩包，没有才联网下载。
 *
 * 直接跑 npx electron-packager 时，如果网络拉不动 GitHub，会一直卡住。
 * 这里先扫一遍 %LOCALAPPDATA%\electron\Cache，找到对应版本的 zip 就传给
 * --electron-zip-dir，让打包变成纯本地操作。
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ELECTRON_VERSION = '45.6.0';
const PLATFORM = 'win32';
const ARCH = 'x64';

/** 找出含有指定 electron zip 的缓存目录 */
function findZipDir() {
  const base =
    process.platform === 'win32'
      ? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
      : path.join(os.homedir(), '.cache');
  const cacheRoot = path.join(base, 'electron', 'Cache');
  const wanted = `electron-v${ELECTRON_VERSION}-${PLATFORM}-${ARCH}.zip`;

  try {
    for (const name of fs.readdirSync(cacheRoot)) {
      const dir = path.join(cacheRoot, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      if (fs.existsSync(path.join(dir, wanted))) return dir;
    }
  } catch (_) {
    // 目录不存在，走联网下载
  }
  return null;
}

const args = [
  'electron-packager',
  '.',
  'FISH',
  `--platform=${PLATFORM}`,
  `--arch=${ARCH}`,
  '--out=dist',
  '--overwrite',
  '--icon=build/icon.ico',
  '--asar',
  '--app-version=1.0.0',
  `--electron-version=${ELECTRON_VERSION}`,
  '--ignore=^/dist',
  '--ignore=node_modules',
  '--ignore=^/_',
  // 文档、截图、构建脚本不进包体，只留 LICENSE（MIT 要求随附声明）
  '--ignore=^/README\\.md',
  '--ignore=^/screenshot\\.png',
  '--ignore=^/assets',
  '--ignore=^/scripts',
  '--ignore=^\\.gitignore',
  '--ignore=项目历程',
];

const zipDir = findZipDir();
if (zipDir) {
  console.log('[pack] 使用本地缓存：' + zipDir);
  args.push('--electron-zip-dir=' + zipDir);
} else {
  console.log('[pack] 没找到本地缓存，将从 GitHub 下载 Electron（国内可能很慢）');
}

const isWin = process.platform === 'win32';
const r = spawnSync(isWin ? 'npx.cmd' : 'npx', args, {
  stdio: 'inherit',
  shell: isWin,
  env: process.env,
});

if (r.status === 0) {
  const out = path.join('dist', `FISH-${PLATFORM}-${ARCH}`);
  console.log('\n[pack] 完成：' + out);
  console.log('[pack] 记得把 tank.html 复制到 exe 旁边，才能走「改 HTML 即更新」');
} else {
  console.error('\n[pack] 失败，退出码 ' + r.status);
}
process.exit(r.status || 0);
