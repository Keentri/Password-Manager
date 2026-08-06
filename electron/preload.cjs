const { contextBridge, ipcRenderer } = require('electron');

async function invoke(channel, payload) {
  const result = await ipcRenderer.invoke(channel, payload);
  if (!result?.ok) {
    throw new Error(result?.error || 'Request failed');
  }
  return result.data;
}

contextBridge.exposeInMainWorld('keen', {
  isDesktop: true,
  status: () => invoke('keen:status'),
  beginRegister: (payload) => invoke('keen:beginRegister', payload),
  confirmRegister: (payload) => invoke('keen:confirmRegister', payload),
  cancelRegister: () => invoke('keen:cancelRegister'),
  beginLogin: (payload) => invoke('keen:beginLogin', payload),
  verifyLoginMfa: (payload) => invoke('keen:verifyLoginMfa', payload),
  saveVault: (vault) => invoke('keen:saveVault', vault),
  exportVault: () => invoke('keen:exportVault'),
  importVault: (envelope) => invoke('keen:importVault', envelope),
  updateSettings: (settings) => invoke('keen:updateSettings', settings),
  lock: () => invoke('keen:lock'),
  deleteAccount: () => invoke('keen:deleteAccount'),
  getPrefs: () => invoke('keen:getPrefs'),
  setPrefs: (prefs) => invoke('keen:setPrefs', prefs),
});
