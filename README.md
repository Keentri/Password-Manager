# KEEN — Local Password Vault

Installable desktop password manager with **local accounts**, **TOTP MFA**, and **on-disk encryption**. No cloud. No browser extension. No remote server.

## Windows install (recommended)

Build the installer and portable package:

```bash
npm install
npm run dist:win
```

Artifacts are written to `release/`:

| File | What it is |
| --- | --- |
| `KEEN-Setup-1.1.0.exe` | Windows installer (Start Menu + Desktop shortcuts) |
| `KEEN-Portable-1.1.0-win-x64.zip` | Portable folder — unzip and run `KEEN.exe` |

### Installer
1. Double-click `KEEN-Setup-1.1.0.exe`
2. Choose an install folder (default: `%LOCALAPPDATA%\Programs\KEEN`)
3. Launch **KEEN** from the Start Menu or Desktop

### Portable
1. Unzip `KEEN-Portable-1.1.0-win-x64.zip`
2. Open the folder and run `KEEN.exe`  
   (needs the whole folder — not just the exe alone)

Vault data is stored in your Windows user profile AppData, not inside the install/portable folder.

## Development

```bash
npm install
npm run app
```

## Features

- Local account creation (username + password, scrypt-hashed)
- Required authenticator MFA (TOTP) + one-time backup codes
- AES-256-GCM vault encryption (PBKDF2-SHA256, 310k iterations)
- Per-account vault files under the OS user data directory
- Password generator, strength meter, search, favorites, weak filter
- Encrypted import / export
- Auto-lock + clipboard auto-clear
- Dark & light themes

## Other packages

```bash
npm run dist:linux   # AppImage + deb
```

## Verify crypto/auth smoke tests

```bash
npm run test:smoke
```

## Security model

| Piece | Storage |
| --- | --- |
| Account password | scrypt hash only |
| MFA secret | local account file (user data dir) |
| Backup codes | SHA-256 hashes (single use) |
| Vault secrets | AES-GCM ciphertext on disk |

Losing the account password or MFA (without backup codes) means the vault cannot be recovered.
