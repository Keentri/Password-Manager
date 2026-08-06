import './styles.css';
import {
  createVaultEnvelope,
  decryptJson,
  deriveKey,
  encryptJson,
  parseSalt,
  randomBytes,
} from './crypto.js';
import { generatePassword, scorePassword } from './generator.js';
import { icons } from './icons.js';
import {
  clearVaultEnvelope,
  exportVaultBlob,
  getSettings,
  getThemePreference,
  hasVault,
  importVaultText,
  loadVaultEnvelope,
  saveSettings,
  saveVaultEnvelope,
  setThemePreference,
} from './storage.js';

const app = document.getElementById('app');

const state = {
  theme: 'dark',
  key: null,
  vault: null,
  selectedId: null,
  query: '',
  filter: 'all',
  toastTimer: null,
  lockTimer: null,
  clipboardTimer: null,
  settings: getSettings(),
  showPassword: false,
  authError: '',
  busy: false,
};

function uid() {
  return crypto.randomUUID();
}

function now() {
  return new Date().toISOString();
}

function emptyVault() {
  return {
    entries: [],
    updatedAt: now(),
  };
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  setThemePreference(theme);
}

function initTheme() {
  const saved = getThemePreference();
  if (saved === 'light' || saved === 'dark') {
    applyTheme(saved);
    return;
  }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

function showToast(message) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function resetLockTimer() {
  clearTimeout(state.lockTimer);
  if (!state.key) return;
  const minutes = Number(state.settings.autoLockMinutes) || 0;
  if (minutes <= 0) return;
  state.lockTimer = setTimeout(() => {
    lockVault('Vault locked after inactivity.');
  }, minutes * 60 * 1000);
}

function lockVault(message) {
  state.key = null;
  state.vault = null;
  state.selectedId = null;
  state.showPassword = false;
  clearTimeout(state.lockTimer);
  render();
  if (message) showToast(message);
}

async function persistVault() {
  if (!state.key || !state.vault) return;
  state.vault.updatedAt = now();
  const encrypted = await encryptJson(state.key, state.vault);
  const salt = parseSalt(loadVaultEnvelope());
  const envelope = createVaultEnvelope(salt, encrypted);
  saveVaultEnvelope(envelope);
}

function filteredEntries() {
  const q = state.query.trim().toLowerCase();
  return state.vault.entries
    .filter((entry) => {
      if (state.filter === 'favorites' && !entry.favorite) return false;
      if (state.filter === 'weak') {
        const { score } = scorePassword(entry.password || '');
        if (score >= 3) return false;
      }
      if (!q) return true;
      const hay = [entry.title, entry.username, entry.url, entry.notes, ...(entry.tags || [])]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return (a.title || '').localeCompare(b.title || '');
    });
}

function selectedEntry() {
  if (!state.vault || !state.selectedId) return null;
  return state.vault.entries.find((e) => e.id === state.selectedId) || null;
}

async function copyText(text, label = 'Copied') {
  if (!text) return;
  await navigator.clipboard.writeText(text);
  showToast(label);
  clearTimeout(state.clipboardTimer);
  const seconds = Number(state.settings.clipboardClearSeconds) || 0;
  if (seconds > 0) {
    state.clipboardTimer = setTimeout(async () => {
      try {
        const current = await navigator.clipboard.readText();
        if (current === text) await navigator.clipboard.writeText('');
      } catch {
        /* clipboard read may be blocked; ignore */
      }
    }, seconds * 1000);
  }
}

function atmosphere() {
  return `
    <div class="atmosphere" aria-hidden="true">
      <div class="orb orb-a"></div>
      <div class="orb orb-b"></div>
    </div>
  `;
}

function themeButton() {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  const icon = state.theme === 'dark' ? icons.sun : icons.moon;
  return `
    <button class="theme-fab" type="button" data-action="toggle-theme" aria-label="Switch to ${next} mode" title="Switch to ${next} mode">
      ${icon}
    </button>
  `;
}

function strengthMarkup(password) {
  const { score, label, entropy } = scorePassword(password || '');
  const colors = ['#b42318', '#b54708', '#ca8504', '#067647', '#1f6b4a'];
  const darkColors = ['#ff7b72', '#ffb454', '#d4a72c', '#3fb950', '#c8f54a'];
  const color = (state.theme === 'dark' ? darkColors : colors)[score];
  const width = `${(score / 4) * 100}%`;
  return `
    <div class="strength">
      <div class="strength-bar"><span style="width:${width};background:${color}"></span></div>
      <div class="strength-meta"><span>${label}</span><span>~${entropy} bits</span></div>
    </div>
  `;
}

function renderAuth() {
  const exists = hasVault();
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        <div class="rise">
          <div class="brand-mark">
            <div class="glyph">${icons.lock}</div>
          </div>
          <h1 class="brand-word">KEEN<span>.</span></h1>
          <p class="auth-copy">A local-only encrypted vault. Your secrets stay on this device — no server, no sync, no extensions.</p>
        </div>
        <section class="auth-panel rise rise-delay-1 ${state.busy ? 'unlocking' : ''}">
          <div>
            <h2>${exists ? 'Unlock vault' : 'Create your vault'}</h2>
            <p>${exists
              ? 'Enter your master password to decrypt locally.'
              : 'Choose a strong master password. It never leaves this browser.'}</p>
          </div>
          <form id="auth-form" autocomplete="off">
            <div class="field">
              <label for="master">${exists ? 'Master password' : 'Create master password'}</label>
              <div class="field-row">
                <input class="mono" id="master" name="master" type="password" required minlength="8" autocomplete="${exists ? 'current-password' : 'new-password'}" />
                <button class="btn-icon" type="button" data-action="toggle-auth-visibility" aria-label="Toggle password visibility">${icons.eye}</button>
              </div>
            </div>
            ${exists ? '' : `
              <div class="field">
                <label for="confirm">Confirm master password</label>
                <input class="mono" id="confirm" name="confirm" type="password" required minlength="8" autocomplete="new-password" />
              </div>
              <div id="auth-strength">${strengthMarkup('')}</div>
            `}
            ${state.authError ? `<p class="error">${state.authError}</p>` : ''}
            <button class="btn btn-primary" type="submit" ${state.busy ? 'disabled' : ''}>
              ${icons.lock}
              <span>${exists ? (state.busy ? 'Decrypting…' : 'Unlock') : (state.busy ? 'Creating…' : 'Create vault')}</span>
            </button>
          </form>
          <div class="field">
            <label>Backup</label>
            <div class="field-row">
              <button class="btn btn-ghost" type="button" data-action="import-vault">${icons.upload}<span>Import vault</span></button>
              ${exists ? `<button class="btn btn-ghost" type="button" data-action="export-locked">${icons.download}<span>Export</span></button>` : ''}
            </div>
            <p class="hint">Import replaces the vault stored in this browser. Files stay encrypted.</p>
          </div>
        </section>
      </div>
    </main>
    <input id="import-file" type="file" accept="application/json,.json" class="sr-only" />
  `;

  const form = document.getElementById('auth-form');
  form.addEventListener('submit', onAuthSubmit);

  const master = document.getElementById('master');
  if (!exists) {
    master.addEventListener('input', () => {
      document.getElementById('auth-strength').innerHTML = strengthMarkup(master.value);
    });
  }

  bindGlobalActions();
}

function renderApp() {
  const entries = filteredEntries();
  const entry = selectedEntry();

  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-brand">
          <div class="glyph">${icons.lock}</div>
          <strong>KEEN</strong>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-primary" type="button" data-action="new-entry">${icons.plus}<span>New</span></button>
          <button class="btn-icon" type="button" data-action="open-settings" aria-label="Settings" title="Settings">${icons.settings}</button>
          <button class="btn-icon" type="button" data-action="export-vault" aria-label="Export vault" title="Export vault">${icons.download}</button>
          <button class="btn-icon" type="button" data-action="lock" aria-label="Lock vault" title="Lock vault">${icons.logout}</button>
        </div>
      </header>
      <div class="workspace">
        <aside class="sidebar">
          <div class="search-wrap">
            ${icons.search}
            <input id="search" type="search" placeholder="Search titles, users, tags…" value="${escapeAttr(state.query)}" />
          </div>
          <div class="filter-row">
            <button class="chip ${state.filter === 'all' ? 'active' : ''}" type="button" data-action="filter" data-filter="all">All</button>
            <button class="chip ${state.filter === 'favorites' ? 'active' : ''}" type="button" data-action="filter" data-filter="favorites">Favorites</button>
            <button class="chip ${state.filter === 'weak' ? 'active' : ''}" type="button" data-action="filter" data-filter="weak">Weak</button>
          </div>
          <div class="entry-list" id="entry-list">
            ${entries.length ? entries.map((item) => entryItemMarkup(item, item.id === state.selectedId)).join('') : `
              <div class="empty-list">No entries match. Add a new secret.</div>
            `}
          </div>
        </aside>
        <section class="detail" id="detail">
          ${entry ? detailMarkup(entry) : `
            <div class="detail-empty rise">
              <h2>Your vault is sealed locally</h2>
              <p>Select an entry or create a new one. Everything is encrypted with your master password on this device.</p>
              <button class="btn btn-primary" type="button" data-action="new-entry">${icons.plus}<span>Add entry</span></button>
            </div>
          `}
        </section>
      </div>
    </div>
    <input id="import-file" type="file" accept="application/json,.json" class="sr-only" />
  `;

  document.getElementById('search').addEventListener('input', (e) => {
    state.query = e.target.value;
    const list = document.getElementById('entry-list');
    const next = filteredEntries();
    list.innerHTML = next.length
      ? next.map((item) => entryItemMarkup(item, item.id === state.selectedId)).join('')
      : `<div class="empty-list">No entries match. Add a new secret.</div>`;
    bindEntryClicks();
    resetLockTimer();
  });

  if (entry) bindDetailHandlers(entry);
  bindEntryClicks();
  bindGlobalActions();
  resetLockTimer();
}

function entryItemMarkup(entry, active) {
  return `
    <button class="entry-item ${active ? 'active' : ''}" type="button" data-action="select-entry" data-id="${entry.id}">
      <div class="title-row">
        <span class="title">${escapeHtml(entry.title || 'Untitled')}</span>
        ${entry.favorite ? `<span class="fav-dot">${icons.starFill}</span>` : ''}
      </div>
      <div class="meta">${escapeHtml(entry.username || entry.url || 'No username')}</div>
    </button>
  `;
}

function detailMarkup(entry) {
  const passwordType = state.showPassword ? 'text' : 'password';
  const eye = state.showPassword ? icons.eyeOff : icons.eye;
  return `
    <div class="detail-panel">
      <div class="detail-header">
        <div>
          <h2>${escapeHtml(entry.title || 'Untitled')}</h2>
          <p class="sub">Updated ${formatDate(entry.updatedAt)}</p>
        </div>
        <div class="detail-actions">
          <button class="btn-icon ${entry.favorite ? 'active' : ''}" type="button" data-action="toggle-favorite" aria-label="Favorite">${entry.favorite ? icons.starFill : icons.star}</button>
          <button class="btn-icon" type="button" data-action="delete-entry" aria-label="Delete">${icons.trash}</button>
        </div>
      </div>

      <form id="entry-form" class="form-grid" autocomplete="off">
        <div class="form-grid two">
          <div class="field">
            <label for="title">Title</label>
            <input id="title" name="title" type="text" value="${escapeAttr(entry.title || '')}" required />
          </div>
          <div class="field">
            <label for="url">Website</label>
            <div class="field-row">
              <input id="url" name="url" type="url" placeholder="https://" value="${escapeAttr(entry.url || '')}" />
              <button class="btn-icon" type="button" data-action="open-url" aria-label="Open URL">${icons.link}</button>
            </div>
          </div>
        </div>

        <div class="form-grid two">
          <div class="field">
            <label for="username">Username / email</label>
            <div class="field-row">
              <input id="username" name="username" type="text" value="${escapeAttr(entry.username || '')}" />
              <button class="btn-icon" type="button" data-action="copy-username" aria-label="Copy username">${icons.copy}</button>
            </div>
          </div>
          <div class="field">
            <label for="tags">Tags</label>
            <input id="tags" name="tags" type="text" placeholder="work, banking" value="${escapeAttr((entry.tags || []).join(', '))}" />
          </div>
        </div>

        <div class="field">
          <label for="password">Password</label>
          <div class="field-row">
            <input class="mono" id="password" name="password" type="${passwordType}" value="${escapeAttr(entry.password || '')}" />
            <button class="btn-icon" type="button" data-action="toggle-password" aria-label="Toggle visibility">${eye}</button>
            <button class="btn-icon" type="button" data-action="copy-password" aria-label="Copy password">${icons.copy}</button>
          </div>
          <div id="entry-strength">${strengthMarkup(entry.password || '')}</div>
        </div>

        <div class="generator">
          <div class="generator-head">
            <h3>${icons.spark} Generator</h3>
            <button class="btn btn-ghost" type="button" data-action="generate">${icons.spark}<span>Generate</span></button>
          </div>
          <div class="range-row">
            <input id="gen-length" type="range" min="8" max="64" value="20" />
            <span id="gen-length-label" class="mono">20</span>
          </div>
          <div class="gen-options">
            <label class="check"><input type="checkbox" id="gen-lower" checked /> Lowercase</label>
            <label class="check"><input type="checkbox" id="gen-upper" checked /> Uppercase</label>
            <label class="check"><input type="checkbox" id="gen-digits" checked /> Digits</label>
            <label class="check"><input type="checkbox" id="gen-symbols" checked /> Symbols</label>
            <label class="check"><input type="checkbox" id="gen-ambiguous" checked /> Avoid ambiguous</label>
          </div>
        </div>

        <div class="field">
          <label for="notes">Notes</label>
          <textarea id="notes" name="notes" placeholder="Recovery codes, hints, context…">${escapeHtml(entry.notes || '')}</textarea>
        </div>

        <div class="detail-actions">
          <button class="btn btn-primary" type="submit">Save changes</button>
          <button class="btn btn-ghost" type="button" data-action="copy-password">Copy password</button>
        </div>
      </form>
    </div>
  `;
}

function bindEntryClicks() {
  document.querySelectorAll('[data-action="select-entry"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedId = btn.dataset.id;
      state.showPassword = false;
      render();
    });
  });
}

function bindDetailHandlers(entry) {
  const form = document.getElementById('entry-form');
  const passwordInput = document.getElementById('password');
  const length = document.getElementById('gen-length');
  const lengthLabel = document.getElementById('gen-length-label');

  length.addEventListener('input', () => {
    lengthLabel.textContent = length.value;
  });

  passwordInput.addEventListener('input', () => {
    document.getElementById('entry-strength').innerHTML = strengthMarkup(passwordInput.value);
    resetLockTimer();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const idx = state.vault.entries.findIndex((item) => item.id === entry.id);
    if (idx < 0) return;

    state.vault.entries[idx] = {
      ...state.vault.entries[idx],
      title: String(data.get('title') || '').trim(),
      username: String(data.get('username') || '').trim(),
      password: String(data.get('password') || ''),
      url: String(data.get('url') || '').trim(),
      notes: String(data.get('notes') || ''),
      tags: String(data.get('tags') || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      updatedAt: now(),
    };

    await persistVault();
    showToast('Entry saved');
    render();
  });

  form.addEventListener('input', resetLockTimer);
}

function bindGlobalActions() {
  document.querySelectorAll('[data-action]').forEach((el) => {
    if (el.dataset.bound === '1') return;
    el.dataset.bound = '1';
    el.addEventListener('click', onAction);
  });

  const importInput = document.getElementById('import-file');
  if (importInput && importInput.dataset.bound !== '1') {
    importInput.dataset.bound = '1';
    importInput.addEventListener('change', onImportFile);
  }
}

async function onAction(event) {
  const action = event.currentTarget.dataset.action;
  resetLockTimer();

  switch (action) {
    case 'toggle-theme':
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      render();
      break;
    case 'toggle-auth-visibility': {
      const input = document.getElementById('master');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      event.currentTarget.innerHTML = showing ? icons.eye : icons.eyeOff;
      break;
    }
    case 'import-vault':
      document.getElementById('import-file').click();
      break;
    case 'export-locked':
    case 'export-vault':
      downloadExport();
      break;
    case 'lock':
      lockVault('Vault locked');
      break;
    case 'new-entry':
      await createEntry();
      break;
    case 'filter':
      state.filter = event.currentTarget.dataset.filter;
      render();
      break;
    case 'toggle-password':
      state.showPassword = !state.showPassword;
      render();
      break;
    case 'copy-password': {
      const entry = selectedEntry();
      if (entry) await copyText(document.getElementById('password')?.value || entry.password, 'Password copied');
      break;
    }
    case 'copy-username': {
      const entry = selectedEntry();
      if (entry) await copyText(document.getElementById('username')?.value || entry.username, 'Username copied');
      break;
    }
    case 'open-url': {
      const url = document.getElementById('url')?.value?.trim();
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      break;
    }
    case 'generate': {
      const password = generatePassword({
        length: Number(document.getElementById('gen-length').value),
        lower: document.getElementById('gen-lower').checked,
        upper: document.getElementById('gen-upper').checked,
        digits: document.getElementById('gen-digits').checked,
        symbols: document.getElementById('gen-symbols').checked,
        avoidAmbiguous: document.getElementById('gen-ambiguous').checked,
      });
      const input = document.getElementById('password');
      input.value = password;
      document.getElementById('entry-strength').innerHTML = strengthMarkup(password);
      showToast('Password generated');
      break;
    }
    case 'toggle-favorite': {
      const entry = selectedEntry();
      if (!entry) return;
      entry.favorite = !entry.favorite;
      entry.updatedAt = now();
      await persistVault();
      render();
      break;
    }
    case 'delete-entry':
      confirmDelete();
      break;
    case 'open-settings':
      openSettings();
      break;
    case 'close-modal':
      document.querySelector('.modal-backdrop')?.remove();
      break;
    default:
      break;
  }
}

async function onAuthSubmit(event) {
  event.preventDefault();
  state.authError = '';
  const form = event.currentTarget;
  const master = form.master.value;
  const exists = hasVault();

  if (!exists) {
    const confirm = form.confirm.value;
    if (master !== confirm) {
      state.authError = 'Passwords do not match.';
      render();
      return;
    }
    if (master.length < 8) {
      state.authError = 'Use at least 8 characters for your master password.';
      render();
      return;
    }
  }

  state.busy = true;
  render();

  try {
    if (!exists) {
      const salt = randomBytes(16);
      const key = await deriveKey(master, salt);
      const vault = emptyVault();
      const encrypted = await encryptJson(key, vault);
      saveVaultEnvelope(createVaultEnvelope(salt, encrypted));
      state.key = key;
      state.vault = vault;
    } else {
      const envelope = loadVaultEnvelope();
      const key = await deriveKey(master, parseSalt(envelope));
      const vault = await decryptJson(key, envelope);
      state.key = key;
      state.vault = {
        entries: Array.isArray(vault.entries) ? vault.entries : [],
        updatedAt: vault.updatedAt || now(),
      };
    }
    state.busy = false;
    state.authError = '';
    render();
    showToast(exists ? 'Vault unlocked' : 'Vault created');
  } catch {
    state.busy = false;
    state.key = null;
    state.vault = null;
    state.authError = 'Could not unlock. Check your master password.';
    render();
  }
}

async function createEntry() {
  const entry = {
    id: uid(),
    title: 'New entry',
    username: '',
    password: generatePassword({ length: 20 }),
    url: '',
    notes: '',
    tags: [],
    favorite: false,
    createdAt: now(),
    updatedAt: now(),
  };
  state.vault.entries.unshift(entry);
  state.selectedId = entry.id;
  state.showPassword = true;
  await persistVault();
  render();
}

function confirmDelete() {
  const entry = selectedEntry();
  if (!entry) return;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
      <h3 id="delete-title">Delete entry?</h3>
      <p>Remove <strong>${escapeHtml(entry.title || 'Untitled')}</strong> permanently from this local vault.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">Cancel</button>
        <button class="btn btn-danger" type="button" id="confirm-delete">Delete</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  backdrop.querySelector('[data-action="close-modal"]').addEventListener('click', () => backdrop.remove());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });
  backdrop.querySelector('#confirm-delete').addEventListener('click', async () => {
    state.vault.entries = state.vault.entries.filter((item) => item.id !== entry.id);
    state.selectedId = null;
    await persistVault();
    backdrop.remove();
    showToast('Entry deleted');
    render();
  });
}

function openSettings() {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <h3 id="settings-title">Vault settings</h3>
      <p>Stored only in this browser. Adjust lock and clipboard hygiene.</p>
      <div class="field">
        <label for="auto-lock">Auto-lock (minutes, 0 = off)</label>
        <input id="auto-lock" type="number" min="0" max="120" value="${state.settings.autoLockMinutes}" />
      </div>
      <div class="field">
        <label for="clip-clear">Clear clipboard after (seconds, 0 = off)</label>
        <input id="clip-clear" type="number" min="0" max="300" value="${state.settings.clipboardClearSeconds}" />
      </div>
      <div class="field">
        <label>Danger zone</label>
        <button class="btn btn-danger" type="button" id="wipe-vault">Delete local vault</button>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">Close</button>
        <button class="btn btn-primary" type="button" id="save-settings">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  backdrop.querySelector('[data-action="close-modal"]').addEventListener('click', () => backdrop.remove());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });
  backdrop.querySelector('#save-settings').addEventListener('click', () => {
    state.settings = {
      autoLockMinutes: Number(backdrop.querySelector('#auto-lock').value) || 0,
      clipboardClearSeconds: Number(backdrop.querySelector('#clip-clear').value) || 0,
    };
    saveSettings(state.settings);
    resetLockTimer();
    backdrop.remove();
    showToast('Settings saved');
  });
  backdrop.querySelector('#wipe-vault').addEventListener('click', () => {
    if (!confirm('Permanently delete the encrypted vault from this browser?')) return;
    clearVaultEnvelope();
    state.key = null;
    state.vault = null;
    state.selectedId = null;
    backdrop.remove();
    render();
    showToast('Local vault deleted');
  });
}

function downloadExport() {
  try {
    const blob = exportVaultBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `keen-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Encrypted vault exported');
  } catch (err) {
    showToast(err.message || 'Export failed');
  }
}

async function onImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    importVaultText(text);
    state.key = null;
    state.vault = null;
    state.selectedId = null;
    state.authError = '';
    render();
    showToast('Vault imported — unlock to continue');
  } catch (err) {
    showToast(err.message || 'Import failed');
  }
}

function render() {
  if (state.key && state.vault) renderApp();
  else renderAuth();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function formatDate(value) {
  if (!value) return 'just now';
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function bindActivity() {
  ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach((evt) => {
    window.addEventListener(evt, () => resetLockTimer(), { passive: true });
  });
}

initTheme();
bindActivity();
render();
