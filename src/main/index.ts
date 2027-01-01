import { app, BrowserWindow, protocol, shell, Menu, nativeImage } from 'electron';
import { join } from 'path';
import { initIpc, importLocalSources } from './ipc';
import { closeDb, stopAutoSave, saveDb } from './db';

// Custom protocol must be registered as privileged before app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'sticker',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  const iconPath = join(__dirname, '../../resources/icon.png');

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1000,
    minHeight: 640,
    title: 'StickerForge 表情包工坊',
    backgroundColor: '#141414',
    frame: false,
    show: false,
    autoHideMenuBar: true,
    icon: nativeImage.createFromPath(iconPath),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  // Open external links in the system browser, block in-app navigation
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow?.webContents.getURL() || '';
    if (url !== current) event.preventDefault();
  });

  // F12 toggles devtools
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      mainWindow?.webContents.toggleDevTools();
    }
  });

  const maximizeChanged = () => mainWindow?.webContents.send('window:maximized-changed', mainWindow.isMaximized());
  mainWindow.on('maximize', maximizeChanged);
  mainWindow.on('unmaximize', maximizeChanged);

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    // Headless mode: `StickerForge.exe --import-local [wechat|qq]` imports local stickers and exits.
    if (process.argv.includes('--import-local')) {
      try {
        const platforms = process.argv
          .filter((a) => a === 'wechat' || a === 'qq')
          .map((a) => a as 'wechat' | 'qq');
        const results = await importLocalSources(platforms.length > 0 ? platforms : undefined);
        for (const r of results) {
          const s: any = r.summary;
          console.log(`[import-local] ${r.platform}: total=${s?.total} imported=${s?.imported} duplicates=${s?.duplicates} skipped=${s?.skipped} failed=${s?.failed}${s?.errors?.length ? ` errors=${JSON.stringify(s.errors)}` : ''}`);
        }
        saveDb();
        closeDb();
        app.exit(0);
      } catch (err) {
        console.error('[import-local] failed:', err);
        app.exit(1);
      }
      return;
    }

    await initIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => {
  stopAutoSave();
  closeDb();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
