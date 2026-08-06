import './styles.css';
import { desktopCall, isDesktop } from './api.js';
import { generatePassword, scorePassword } from './generator.js';
import { icons } from './icons.js';

const app = document.getElementById('app');

const state = {
  theme: 'dark',
  screen: 'boot',
  accounts: [],
  dataPath: '',
  account: null,
  vault: null,
  selectedId: null,
  query: '',
  filter: 'all',
  toastTimer: null,
  lockTimer: null,
  clipboardTimer: null,
  settings: { autoLockMinutes: 5, clipboardClearSeconds: 20 },
  showPassword: false,
  authError: '',
  busy: false,
  mfaSetup: null,
  backupCodes: null,
  pendingUsername: '',
};

function uid() {
  return crypto.randomUUID();
}

function now() {
  return new Date().toISOString();
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('keen.theme', theme);
  if (isDesktop()) {
    desktopCall('setPrefs', { theme }).catch(() => {});
  }
}

async function initTheme() {
  let theme = localStorage.getItem('keen.theme');
  if (isDesktop()) {
    try {
      const prefs = await desktopCall('getPrefs');
      if (prefs?.theme === 'light' || prefs?.theme === 'dark') theme = prefs.theme;
    } catch {
      /* ignore */
    }
  }
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  applyTheme(theme);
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
  if (!state.vault) return;
  const minutes = Number(state.settings.autoLockMinutes) || 0;
  if (minutes <= 0) return;
  state.lockTimer = setTimeout(() => {
    lockSession('Vault locked after inactivity.');
  }, minutes * 60 * 1000);
}

async function lockSession(message) {
  try {
    if (isDesktop()) await desktopCall('lock');
  } catch {
    /* ignore */
  }
  state.account = null;
  state.vault = null;
  state.selectedId = null;
  state.showPassword = false;
  state.mfaSetup = null;
  state.backupCodes = null;
  state.screen = 'welcome';
  clearTimeout(state.lockTimer);
  await refreshStatus();
  render();
  if (message) showToast(message);
}

async function refreshStatus() {
  const status = await desktopCall('status');
  state.accounts = status.accounts || [];
  state.dataPath = status.dataPath || '';
  return status;
}

async function persistVault() {
  if (!state.vault) return;
  const result = await desktopCall('saveVault', state.vault);
  state.vault.updatedAt = result.updatedAt || now();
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
        /* ignore */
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

function brandBlock(copy) {
  return `
    <div class="rise">
      <div class="brand-mark">
        <div class="glyph">${icons.lock}</div>
      </div>
      <h1 class="brand-word">KEEN<span>.</span></h1>
      <p class="auth-copy">${copy}</p>
    </div>
  `;
}

function renderDesktopRequired() {
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        ${brandBlock('KEEN is a local desktop app with accounts and MFA. Launch it from your machine — not the browser.')}
        <section class="auth-panel rise rise-delay-1">
          <h2>Install & run locally</h2>
          <p>Use the desktop shell so accounts, TOTP MFA, and vault files live in your user data directory.</p>
          <pre class="code-block">npm install
npm run app</pre>
          <p class="hint">Or build an installer with <span class="mono">npm run dist</span>.</p>
        </section>
      </div>
    </main>
  `;
  bindGlobalActions();
}

function renderWelcome() {
  const list = state.accounts
    .map(
      (account) => `
      <button class="account-chip" type="button" data-action="login-as" data-username="${escapeAttr(account.username)}">
        <span class="account-chip-name">${escapeHtml(account.username)}</span>
        <span class="account-chip-meta">MFA on</span>
      </button>
    `,
    )
    .join('');

  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        ${brandBlock('Local accounts. Encrypted vaults. Authenticator MFA. Installed on your machine — nothing leaves this device.')}
        <section class="auth-panel rise rise-delay-1">
          <h2>${state.accounts.length ? 'Welcome back' : 'Create your first account'}</h2>
          <p>${state.accounts.length
            ? 'Sign in to an existing local account, or create another one on this device.'
            : 'Set up a username, password, and authenticator app. Your vault is encrypted on disk.'}</p>
          ${state.accounts.length ? `<div class="account-list">${list}</div>` : ''}
          <div class="auth-actions">
            <button class="btn btn-primary" type="button" data-action="go-login">${icons.lock}<span>Sign in</span></button>
            <button class="btn btn-ghost" type="button" data-action="go-register">${icons.plus}<span>Create account</span></button>
          </div>
          ${state.dataPath ? `<p class="hint">Data folder: <span class="mono">${escapeHtml(state.dataPath)}</span></p>` : ''}
        </section>
      </div>
    </main>
  `;
  bindGlobalActions();
}

function renderRegister() {
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        ${brandBlock('Create a local account. Next you will enroll an authenticator for MFA.')}
        <section class="auth-panel rise rise-delay-1 ${state.busy ? 'unlocking' : ''}">
          <h2>Create account</h2>
          <form id="register-form" autocomplete="off">
            <div class="field">
              <label for="username">Username</label>
              <input id="username" name="username" type="text" required minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]+" placeholder="e.g. pasha" />
            </div>
            <div class="field">
              <label for="password">Password</label>
              <div class="field-row">
                <input class="mono" id="password" name="password" type="password" required minlength="8" autocomplete="new-password" />
                <button class="btn-icon" type="button" data-action="toggle-field" data-target="password" aria-label="Toggle password">${icons.eye}</button>
              </div>
            </div>
            <div class="field">
              <label for="confirm">Confirm password</label>
              <input class="mono" id="confirm" name="confirm" type="password" required minlength="8" autocomplete="new-password" />
            </div>
            <div id="auth-strength">${strengthMarkup('')}</div>
            ${state.authError ? `<p class="error">${escapeHtml(state.authError)}</p>` : ''}
            <div class="auth-actions">
              <button class="btn btn-primary" type="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Working…' : 'Continue to MFA'}</button>
              <button class="btn btn-ghost" type="button" data-action="go-welcome">Back</button>
            </div>
          </form>
        </section>
      </div>
    </main>
  `;

  const password = document.getElementById('password');
  password.addEventListener('input', () => {
    document.getElementById('auth-strength').innerHTML = strengthMarkup(password.value);
  });
  bindGlobalActions();
}

function renderMfaSetup() {
  const setup = state.mfaSetup;
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell wide">
        ${brandBlock('Scan with Google Authenticator, 1Password, Authy, or any TOTP app.')}
        <section class="auth-panel rise rise-delay-1 ${state.busy ? 'unlocking' : ''}">
          <h2>Set up MFA</h2>
          <div class="mfa-grid">
            <div class="qr-wrap">
              <img src="${setup.qrDataUrl}" alt="MFA QR code" width="220" height="220" />
            </div>
            <div class="mfa-copy">
              <p>Account <strong>${escapeHtml(setup.username)}</strong> requires authenticator MFA.</p>
              <div class="field">
                <label>Manual key</label>
                <div class="field-row">
                  <input class="mono" id="mfa-secret" type="text" readonly value="${escapeAttr(formatSecret(setup.secret))}" data-secret="${escapeAttr(setup.secret)}" />
                  <button class="btn-icon" type="button" data-action="copy-secret" aria-label="Copy secret">${icons.copy}</button>
                </div>
                <p class="hint">Letters A–Z and digits 2–7 only. Codes refresh every 30 seconds.</p>
              </div>
              <form id="mfa-setup-form" autocomplete="off">
                <div class="field">
                  <label for="mfa-code">Enter 6-digit code</label>
                  <input class="mono" id="mfa-code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="123456" />
                </div>
                ${state.authError ? `<p class="error">${escapeHtml(state.authError)}</p>` : ''}
                <div class="auth-actions">
                  <button class="btn btn-primary" type="submit" ${state.busy ? 'disabled' : ''}>Verify & create</button>
                  <button class="btn btn-ghost" type="button" data-action="cancel-register">Cancel</button>
                </div>
              </form>
            </div>
          </div>
        </section>
      </div>
    </main>
  `;
  document.getElementById('mfa-setup-form').addEventListener('submit', onMfaSetupSubmit);
  bindGlobalActions();
}

function renderBackupCodes() {
  const codes = state.backupCodes || [];
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        ${brandBlock('Save these backup codes. Each one works once if you lose your authenticator.')}
        <section class="auth-panel rise rise-delay-1">
          <h2>Backup codes</h2>
          <div class="backup-grid">
            ${codes.map((code) => `<code>${escapeHtml(code)}</code>`).join('')}
          </div>
          <div class="auth-actions">
            <button class="btn btn-ghost" type="button" data-action="copy-backup-codes">${icons.copy}<span>Copy codes</span></button>
            <button class="btn btn-primary" type="button" data-action="finish-backup">I've saved them</button>
          </div>
        </section>
      </div>
    </main>
  `;
  bindGlobalActions();
}

function renderLogin() {
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        ${brandBlock('Sign in with your local KEEN account, then confirm with MFA.')}
        <section class="auth-panel rise rise-delay-1 ${state.busy ? 'unlocking' : ''}">
          <h2>Sign in</h2>
          <form id="login-form" autocomplete="off">
            <div class="field">
              <label for="username">Username</label>
              <input id="username" name="username" type="text" required value="${escapeAttr(state.pendingUsername)}" />
            </div>
            <div class="field">
              <label for="password">Password</label>
              <div class="field-row">
                <input class="mono" id="password" name="password" type="password" required autocomplete="current-password" />
                <button class="btn-icon" type="button" data-action="toggle-field" data-target="password" aria-label="Toggle password">${icons.eye}</button>
              </div>
            </div>
            ${state.authError ? `<p class="error">${escapeHtml(state.authError)}</p>` : ''}
            <div class="auth-actions">
              <button class="btn btn-primary" type="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Checking…' : 'Continue'}</button>
              <button class="btn btn-ghost" type="button" data-action="go-welcome">Back</button>
            </div>
          </form>
        </section>
      </div>
    </main>
  `;
  document.getElementById('login-form').addEventListener('submit', onLoginSubmit);
  bindGlobalActions();
}

function renderMfaVerify() {
  app.innerHTML = `
    ${atmosphere()}
    ${themeButton()}
    <main class="auth-screen">
      <div class="auth-shell">
        ${brandBlock(`Approve sign-in for <strong>${escapeHtml(state.pendingUsername)}</strong> with your authenticator.`)}
        <section class="auth-panel rise rise-delay-1 ${state.busy ? 'unlocking' : ''}">
          <h2>MFA verification</h2>
          <form id="mfa-login-form" autocomplete="off">
            <div class="field">
              <label for="mfa-code">Authenticator or backup code</label>
              <input class="mono" id="mfa-code" name="code" required placeholder="123456 or ABCD-EFGH" />
            </div>
            ${state.authError ? `<p class="error">${escapeHtml(state.authError)}</p>` : ''}
            <div class="auth-actions">
              <button class="btn btn-primary" type="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Unlocking…' : 'Unlock vault'}</button>
              <button class="btn btn-ghost" type="button" data-action="go-login">Back</button>
            </div>
          </form>
        </section>
      </div>
    </main>
  `;
  document.getElementById('mfa-login-form').addEventListener('submit', onMfaLoginSubmit);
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
          <div>
            <strong>KEEN</strong>
            <div class="topbar-user">${escapeHtml(state.account?.username || '')}</div>
          </div>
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
              <h2>Signed in locally</h2>
              <p>Account <strong>${escapeHtml(state.account?.username || '')}</strong> is unlocked with MFA. Add entries — they encrypt to disk automatically.</p>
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
    case 'go-welcome':
      state.authError = '';
      state.screen = 'welcome';
      render();
      break;
    case 'go-register':
      state.authError = '';
      state.screen = 'register';
      render();
      break;
    case 'go-login':
      state.authError = '';
      state.screen = 'login';
      render();
      break;
    case 'login-as':
      state.pendingUsername = event.currentTarget.dataset.username || '';
      state.authError = '';
      state.screen = 'login';
      render();
      break;
    case 'toggle-field': {
      const input = document.getElementById(event.currentTarget.dataset.target);
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      event.currentTarget.innerHTML = showing ? icons.eye : icons.eyeOff;
      break;
    }
    case 'copy-secret': {
      const secretEl = document.getElementById('mfa-secret');
      await copyText(secretEl?.dataset.secret || secretEl?.value?.replace(/\s+/g, '') || '', 'MFA key copied');
      break;
    }
    case 'copy-backup-codes':
      await copyText((state.backupCodes || []).join('\n'), 'Backup codes copied');
      break;
    case 'finish-backup':
      state.backupCodes = null;
      state.screen = 'app';
      render();
      showToast('Account ready');
      break;
    case 'cancel-register':
      try {
        await desktopCall('cancelRegister');
      } catch {
        /* ignore */
      }
      state.mfaSetup = null;
      state.authError = '';
      state.screen = 'welcome';
      render();
      break;
    case 'import-vault':
      document.getElementById('import-file').click();
      break;
    case 'export-vault':
      await downloadExport();
      break;
    case 'lock':
      await lockSession('Signed out');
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

async function submitRegister(username, password, confirm) {
  state.authError = '';
  state.busy = true;
  render();
  try {
    const mfaSetup = await desktopCall('beginRegister', { username, password, confirm });
    state.mfaSetup = mfaSetup;
    state.pendingUsername = mfaSetup.username;
    state.busy = false;
    state.screen = 'mfa-setup';
    render();
  } catch (error) {
    state.busy = false;
    state.authError = error.message;
    state.screen = 'register';
    render();
  }
}

// Fix register form handler to capture values before re-render
function bindRegisterForm() {
  const form = document.getElementById('register-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    await submitRegister(
      String(data.get('username') || ''),
      String(data.get('password') || ''),
      String(data.get('confirm') || ''),
    );
  });
}

async function onMfaSetupSubmit(event) {
  event.preventDefault();
  const code = new FormData(event.currentTarget).get('code');
  state.authError = '';
  state.busy = true;
  const setup = state.mfaSetup;
  render();
  try {
    const result = await desktopCall('confirmRegister', { code: String(code || '') });
    state.account = result.account;
    state.vault = result.vault;
    state.settings = result.account.settings;
    state.backupCodes = result.backupCodes;
    state.mfaSetup = null;
    state.busy = false;
    state.screen = 'backup-codes';
    await refreshStatus();
    render();
  } catch (error) {
    state.busy = false;
    state.mfaSetup = setup;
    state.authError = error.message;
    state.screen = 'mfa-setup';
    render();
  }
}

async function onLoginSubmit(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const username = String(data.get('username') || '');
  const password = String(data.get('password') || '');
  state.authError = '';
  state.busy = true;
  state.pendingUsername = username;
  render();
  try {
    await desktopCall('beginLogin', { username, password });
    state.busy = false;
    state.screen = 'mfa-verify';
    render();
  } catch (error) {
    state.busy = false;
    state.authError = error.message;
    state.screen = 'login';
    render();
  }
}

async function onMfaLoginSubmit(event) {
  event.preventDefault();
  const code = String(new FormData(event.currentTarget).get('code') || '');
  state.authError = '';
  state.busy = true;
  render();
  try {
    const result = await desktopCall('verifyLoginMfa', { code });
    state.account = result.account;
    state.vault = result.vault;
    state.settings = result.account.settings;
    state.busy = false;
    state.screen = 'app';
    render();
    showToast(result.usedBackupCode ? 'Unlocked with backup code' : 'Vault unlocked');
  } catch (error) {
    state.busy = false;
    state.authError = error.message;
    state.screen = 'mfa-verify';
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
    <div class="modal" role="dialog" aria-modal="true">
      <h3>Delete entry?</h3>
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
    <div class="modal" role="dialog" aria-modal="true">
      <h3>Account settings</h3>
      <p>Signed in as <strong>${escapeHtml(state.account?.username || '')}</strong>. MFA is required for this local account.</p>
      <div class="field">
        <label for="auto-lock">Auto-lock (minutes, 0 = off)</label>
        <input id="auto-lock" type="number" min="0" max="120" value="${state.settings.autoLockMinutes}" />
      </div>
      <div class="field">
        <label for="clip-clear">Clear clipboard after (seconds, 0 = off)</label>
        <input id="clip-clear" type="number" min="0" max="300" value="${state.settings.clipboardClearSeconds}" />
      </div>
      <div class="field">
        <label>Backup</label>
        <div class="field-row">
          <button class="btn btn-ghost" type="button" id="settings-export">${icons.download}<span>Export</span></button>
          <button class="btn btn-ghost" type="button" id="settings-import">${icons.upload}<span>Import</span></button>
        </div>
      </div>
      <div class="field">
        <label>Danger zone</label>
        <button class="btn btn-danger" type="button" id="wipe-account">Delete this account</button>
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
  backdrop.querySelector('#settings-export').addEventListener('click', async () => {
    await downloadExport();
  });
  backdrop.querySelector('#settings-import').addEventListener('click', () => {
    document.getElementById('import-file')?.click();
  });
  backdrop.querySelector('#save-settings').addEventListener('click', async () => {
    const settings = {
      autoLockMinutes: Number(backdrop.querySelector('#auto-lock').value) || 0,
      clipboardClearSeconds: Number(backdrop.querySelector('#clip-clear').value) || 0,
    };
    const account = await desktopCall('updateSettings', settings);
    state.settings = account.settings;
    state.account = account;
    resetLockTimer();
    backdrop.remove();
    showToast('Settings saved');
  });
  backdrop.querySelector('#wipe-account').addEventListener('click', async () => {
    if (!confirm('Permanently delete this local account and its vault from this device?')) return;
    await desktopCall('deleteAccount');
    state.account = null;
    state.vault = null;
    state.selectedId = null;
    backdrop.remove();
    await refreshStatus();
    state.screen = 'welcome';
    render();
    showToast('Account deleted');
  });
}

async function downloadExport() {
  try {
    const envelope = await desktopCall('exportVault');
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `keen-${state.account?.username || 'vault'}-${new Date().toISOString().slice(0, 10)}.json`;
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
    const envelope = JSON.parse(text);
    const result = await desktopCall('importVault', envelope);
    state.vault = result.vault;
    state.selectedId = null;
    document.querySelector('.modal-backdrop')?.remove();
    render();
    showToast('Vault imported');
  } catch (err) {
    showToast(err.message || 'Import failed');
  }
}

function render() {
  if (!isDesktop()) {
    renderDesktopRequired();
    return;
  }
  if (state.screen === 'app' && state.vault && state.account) {
    renderApp();
    return;
  }
  switch (state.screen) {
    case 'register':
      renderRegister();
      bindRegisterForm();
      break;
    case 'mfa-setup':
      renderMfaSetup();
      break;
    case 'backup-codes':
      renderBackupCodes();
      break;
    case 'login':
      renderLogin();
      break;
    case 'mfa-verify':
      renderMfaVerify();
      break;
    case 'welcome':
    default:
      renderWelcome();
      break;
  }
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

function formatSecret(secret) {
  return String(secret || '')
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim();
}

function bindActivity() {
  ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach((evt) => {
    window.addEventListener(evt, () => resetLockTimer(), { passive: true });
  });
}

async function boot() {
  await initTheme();
  bindActivity();
  if (!isDesktop()) {
    state.screen = 'web';
    render();
    return;
  }
  try {
    await refreshStatus();
    state.screen = 'welcome';
  } catch (error) {
    state.authError = error.message;
    state.screen = 'welcome';
  }
  render();
}

boot();
