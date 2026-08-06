const VAULT_KEY = 'keen.vault.v1';
const THEME_KEY = 'keen.theme';
const SETTINGS_KEY = 'keen.settings';

export function loadVaultEnvelope() {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveVaultEnvelope(envelope) {
  localStorage.setItem(VAULT_KEY, JSON.stringify(envelope));
}

export function clearVaultEnvelope() {
  localStorage.removeItem(VAULT_KEY);
}

export function hasVault() {
  return Boolean(loadVaultEnvelope());
}

export function exportVaultBlob() {
  const envelope = loadVaultEnvelope();
  if (!envelope) throw new Error('No vault to export.');
  return new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json',
  });
}

export function importVaultText(text) {
  const parsed = JSON.parse(text);
  if (!parsed?.salt || !parsed?.iv || !parsed?.ciphertext) {
    throw new Error('Invalid vault file.');
  }
  saveVaultEnvelope(parsed);
  return parsed;
}

export function getThemePreference() {
  return localStorage.getItem(THEME_KEY);
}

export function setThemePreference(theme) {
  localStorage.setItem(THEME_KEY, theme);
}

export function getSettings() {
  try {
    return {
      autoLockMinutes: 5,
      clipboardClearSeconds: 20,
      ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'),
    };
  } catch {
    return { autoLockMinutes: 5, clipboardClearSeconds: 20 };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
