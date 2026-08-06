# KEEN — Local Password Vault

Installable desktop password manager with **local accounts**, **TOTP MFA**, and **on-disk encryption**. No cloud. No browser extension. No remote server.

## Features

- Local account creation (username + password, scrypt-hashed)
- Required authenticator MFA (TOTP) + one-time backup codes
- AES-256-GCM vault encryption (PBKDF2-SHA256, 310k iterations)
- Per-account vault files stored under the OS user data directory
- Password generator, strength meter, search, favorites, weak filter
- Encrypted import / export
- Auto-lock + clipboard auto-clear
- Dark & light themes

## Install & run (development)

```bash
npm install
npm run app
```

This starts Vite and opens the Electron shell.

## Build an installer

```bash
npm run dist
```

Artifacts land in `release/` (AppImage/deb on Linux, dmg on macOS, NSIS on Windows).

## Security model

| Piece | Storage |
| --- | --- |
| Account password | scrypt hash only |
| MFA secret | local account file (user data dir, mode 600) |
| Backup codes | SHA-256 hashes (single use) |
| Vault secrets | AES-GCM ciphertext on disk |

Losing the account password or MFA (without backup codes) means the vault cannot be recovered.

## Aesthetic

Forest/chartreuse palette, Bricolage Grotesque + Source Sans 3, atmospheric mesh background.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run app` | Dev desktop app |
| `npm run build` | Build renderer |
| `npm run dist` | Package installers |
| `npm run dev` | Renderer only (shows desktop launch instructions) |
