#!/usr/bin/env bash
# Builds the desktop packages from this one web build:
#   dist/SilentVector-Linux-x64.tar.gz       Electron
#   dist/SilentVector-Windows-x64.zip        Electron
# Needs: node_modules in pc/. The signed APK is published in the release; its
# sources live in the v2.0 tag.
cd "$(dirname "$0")/.." || exit 1
VERSION="2.0"

echo "== electron"
bash pc/sync-webapp.sh || exit 1
rm -rf dist/pack
(cd pc && npx @electron/packager . "Silent Vector" --platform=linux --arch=x64 \
  --out=../dist/pack --icon=icon.png --app-version="$VERSION.0" --overwrite) || exit 1
(cd pc && npx @electron/packager . "Silent Vector" --platform=win32 --arch=x64 \
  --out=../dist/pack --app-version="$VERSION.0" --overwrite) || exit 1
(cd pc && node set-win-icon.js "../dist/pack/Silent Vector-win32-x64/Silent Vector.exe") || exit 1

echo "== archives"
python3 - "$VERSION" <<'PY' || exit 1
import os, sys, tarfile, zipfile
linux_dir = 'dist/pack/Silent Vector-linux-x64'
win_dir = 'dist/pack/Silent Vector-win32-x64'
with tarfile.open('dist/SilentVector-Linux-x64.tar.gz', 'w:gz') as tar:
    tar.add(linux_dir, arcname=os.path.basename(linux_dir))
with zipfile.ZipFile('dist/SilentVector-Windows-x64.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(win_dir):
        for f in files:
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, 'dist/pack'))
PY

echo "== result"
ls -lh dist/SilentVector-*.tar.gz dist/SilentVector-*.zip
