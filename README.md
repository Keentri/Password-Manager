# KEEN — Local Password Vault

A modern, offline-first password manager that runs entirely in your browser. No server, no account, no extensions.

## Features

- **Local encryption** — AES-256-GCM with PBKDF2-SHA256 (310k iterations)
- **Master password** unlock — vault ciphertext stays in `localStorage`
- **Password generator** with length, charset, and ambiguous-character controls
- **Strength meter** with estimated entropy
- **Search, favorites, and weak-password filter**
- **Encrypted import / export** for backups
- **Auto-lock** and clipboard auto-clear
- **Dark & light themes** with system preference on first visit

## Aesthetic

**KEEN** uses Bricolage Grotesque + Source Sans 3, forest/chartreuse accents, and an atmospheric mesh background — built for a sharp, non-generic security UI.

## Quick start

```bash
npm install
npm run dev
```

Open the local URL Vite prints (default `http://localhost:5173`).

### Production build

```bash
npm run build
npm run preview
```

The `dist/` folder is fully static. You can open it from any static host, or serve the files locally. All data remains in the browser that opens the app.

## Security notes

- Your master password is never stored — only a derived key encrypts the vault in memory while unlocked.
- Losing the master password means the vault cannot be recovered.
- Export backups are still encrypted; store them safely.
- This is a personal local tool, not a multi-device sync product.

## Tech

- Vite (static build)
- Web Crypto API
- Vanilla JS (no framework runtime)
