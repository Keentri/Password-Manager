#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="$(node -p "require('./package.json').version")"
OUT="$ROOT/release"
PORTABLE_DIR="$OUT/KEEN-Portable-$VERSION-win-x64"
PORTABLE_ZIP="$OUT/KEEN-Portable-$VERSION-win-x64.zip"
SETUP_EXE="$OUT/KEEN-Setup-$VERSION.exe"

echo "==> Building renderer"
npm run build

echo "==> Packaging Windows app directory"
rm -rf "$OUT/win-unpacked" "$OUT"/*.exe "$OUT"/*.zip "$OUT"/*.nsis.7z "$OUT"/KEEN-Portable-* || true
mkdir -p "$OUT"

# Pack Electron win dir only (no wine/NSIS from electron-builder)
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --win dir --x64

if [[ ! -f "$OUT/win-unpacked/KEEN.exe" ]]; then
  echo "ERROR: win-unpacked/KEEN.exe missing" >&2
  exit 1
fi

echo "==> Creating portable zip (run KEEN.exe inside)"
rm -rf "$PORTABLE_DIR"
mkdir -p "$PORTABLE_DIR"
cp -a "$OUT/win-unpacked/." "$PORTABLE_DIR/"
# Convenience launcher note
cat > "$PORTABLE_DIR/README.txt" <<EOF
KEEN Portable $VERSION
======================

1. Double-click KEEN.exe to run.
2. No install required. Your vault data is stored in your Windows user profile
   (AppData), not inside this folder.
3. You can copy this whole folder anywhere and run it.

For a Start Menu / Desktop install, use KEEN-Setup-$VERSION.exe instead.
EOF

rm -f "$PORTABLE_ZIP"
(cd "$OUT" && zip -r -q "$(basename "$PORTABLE_ZIP")" "$(basename "$PORTABLE_DIR")")

echo "==> Building NSIS installer with makensis"
makensis -V2 "$ROOT/build/installer.nsi"

# Normalize setup name if version macro differs
if [[ -f "$OUT/KEEN-Setup-1.1.0.exe" && "$SETUP_EXE" != "$OUT/KEEN-Setup-1.1.0.exe" ]]; then
  mv -f "$OUT/KEEN-Setup-1.1.0.exe" "$SETUP_EXE"
fi

echo
echo "Windows artifacts ready:"
ls -lah "$SETUP_EXE" "$PORTABLE_ZIP" "$OUT/win-unpacked/KEEN.exe"
file "$SETUP_EXE" "$OUT/win-unpacked/KEEN.exe"
echo
echo "Use KEEN-Setup-*.exe to install, or unzip the portable zip and run KEEN.exe."
