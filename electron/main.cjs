const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const session = require('./lib/session.cjs');

const isDev = !app.isPackaged;
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 880,
    minHeight: 640,
    backgroundColor: '#0b100e',
    title: 'KEEN',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function wrap(handler) {
  return async (_event, payload) => {
    try {
      const data = await handler(payload);
      return { ok: true, data };
    } catch (error) {
      return { ok: false, error: error.message || 'Unexpected error' };
    }
  };
}

function registerIpc() {
  ipcMain.handle('keen:status', wrap(() => session.status()));
  ipcMain.handle('keen:beginRegister', wrap((payload) => session.beginRegister(payload || {})));
  ipcMain.handle('keen:confirmRegister', wrap((payload) => session.confirmRegister(payload || {})));
  ipcMain.handle('keen:cancelRegister', wrap(() => session.cancelRegister()));
  ipcMain.handle('keen:beginLogin', wrap((payload) => session.beginLogin(payload || {})));
  ipcMain.handle('keen:verifyLoginMfa', wrap((payload) => session.verifyLoginMfa(payload || {})));
  ipcMain.handle('keen:saveVault', wrap((payload) => session.saveVault(payload)));
  ipcMain.handle('keen:exportVault', wrap(() => session.exportVault()));
  ipcMain.handle('keen:importVault', wrap((payload) => session.importVault(payload)));
  ipcMain.handle('keen:updateSettings', wrap((payload) => session.updateSettings(payload || {})));
  ipcMain.handle('keen:lock', wrap(() => session.lock()));
  ipcMain.handle('keen:deleteAccount', wrap(() => session.deleteCurrentAccount()));
  ipcMain.handle('keen:getPrefs', wrap(() => session.getPrefs()));
  ipcMain.handle('keen:setPrefs', wrap((payload) => session.setPrefs(payload || {})));
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  session.clearActive();
  if (process.platform !== 'darwin') app.quit();
});
