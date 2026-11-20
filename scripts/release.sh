#!/usr/bin/env bash
# Build, sign and publish a Reco release. Runs only on the maintainer's Mac:
# the signing key lives in ~/.tauri and its password in the macOS Keychain.
#
#   scripts/release.sh 0.2.0 "Faster replies and a new browser view"
set -euo pipefail

VERSION="${1:?usage: scripts/release.sh <version> [notes]}"
NOTES="${2:-Improvements and fixes}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/apps/desktop"
CONF="$APP/src-tauri/tauri.conf.json"
KEY="$HOME/.tauri/reco-updater.key"

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Version must look like 1.2.3"; exit 1; }
[[ -f "$KEY" ]] || { echo "Signing key not found at $KEY"; exit 1; }
command -v gh >/dev/null || { echo "Install the GitHub CLI: brew install gh"; exit 1; }

REPO="$(python3 -c "import json,re;e=json.load(open('$CONF'))['plugins']['updater']['endpoints'][0];m=re.match(r'https://github.com/([^/]+/[^/]+)/',e);print(m.group(1) if m else '')")"
[[ -n "$REPO" && "$REPO" != RECO_GITHUB_REPO* ]] || { echo "Set the GitHub repo in plugins.updater.endpoints in $CONF first"; exit 1; }

echo "Releasing Reco $VERSION to github.com/$REPO"

# 1. Bump the version everywhere it lives.
python3 - "$VERSION" "$CONF" "$APP/package.json" "$APP/src-tauri/Cargo.toml" <<'PY'
import json, re, sys
v, conf, pkg, cargo = sys.argv[1:]
for p in (conf, pkg):
    d = json.load(open(p)); d["version"] = v; json.dump(d, open(p, "w"), indent=2); open(p, "a").write("\n")
s = open(cargo).read()
s = re.sub(r'(?m)^version = "[^"]+"', f'version = "{v}"', s, count=1)
open(cargo, "w").write(s)
PY

# 2. Build signed bundles. The password is read from the Keychain, never typed or echoed.
export TAURI_SIGNING_PRIVATE_KEY="$(cat "$KEY")"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(security find-generic-password -a reco -s reco-updater-key-password -w)"
source "$HOME/.cargo/env" 2>/dev/null || true
( cd "$APP" && pnpm tauri build --bundles app,dmg )

BUNDLE="$APP/src-tauri/target/release/bundle"
APPDIR="$BUNDLE/macos/Reco.app"
TARBALL="$BUNDLE/macos/Reco.app.tar.gz"
DMG="$(ls "$BUNDLE"/dmg/Reco_"$VERSION"_*.dmg)"

# 2b. A stable signature (bound to the bundle id, not this build's hash), so macOS keeps the
# microphone and speech permissions across updates. Then the update archive and the DMG are
# rebuilt from the re-signed app, and the archive is signed again for the updater.
SIGN=(codesign --force --deep --sign - --identifier app.reco.desktop --entitlements "$APP/src-tauri/Entitlements.plist" -r='designated => identifier "app.reco.desktop"')
"${SIGN[@]}" "$APPDIR"
codesign --verify --deep --strict "$APPDIR"
rm -f "$TARBALL" "$TARBALL.sig"
( cd "$BUNDLE/macos" && COPYFILE_DISABLE=1 tar -czf Reco.app.tar.gz Reco.app )
( cd "$APP" && pnpm tauri signer sign "$TARBALL" >/dev/null )
WORK="$(mktemp -d)"
hdiutil convert "$DMG" -format UDRW -o "$WORK/rw.dmg" -quiet
MNT="$(hdiutil attach "$WORK/rw.dmg" -nobrowse -noverify -noautoopen | grep -o '/Volumes/.*' | head -1)"
"${SIGN[@]}" "$MNT/Reco.app"
hdiutil detach "$MNT" -quiet
hdiutil convert "$WORK/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$WORK/final.dmg" -quiet
mv -f "$WORK/final.dmg" "$DMG"
rm -rf "$WORK"
unset TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PASSWORD
[[ -f "$TARBALL" && -f "$TARBALL.sig" ]] || { echo "Updater artifacts missing"; exit 1; }

# 3. The update feed the installed apps read.
FEED="$BUNDLE/latest.json"
python3 - "$VERSION" "$NOTES" "$REPO" "$TARBALL.sig" "$FEED" <<'PY'
import json, sys, datetime
v, notes, repo, sig, out = sys.argv[1:]
feed = {
  "version": v,
  "notes": notes,
  "pub_date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
  "platforms": {
    "darwin-aarch64": {
      "signature": open(sig).read().strip(),
      "url": f"https://github.com/{repo}/releases/download/v{v}/Reco.app.tar.gz",
    }
  },
}
json.dump(feed, open(out, "w"), indent=2)
PY

# 4. Publish, after a last confirmation.
read -r -p "Publish v$VERSION to github.com/$REPO now? [y/N] " ok
[[ "$ok" == "y" || "$ok" == "Y" ]] || { echo "Built but not published. Files are in $BUNDLE"; exit 0; }
# A copy under a fixed name, so one link always serves the newest DMG:
#   https://github.com/<repo>/releases/latest/download/Reco.dmg  (the site's RECO_DMG_URL on Vercel)
cp -f "$DMG" "$BUNDLE/dmg/Reco.dmg"
gh release create "v$VERSION" "$DMG" "$BUNDLE/dmg/Reco.dmg" "$TARBALL" "$TARBALL.sig" "$FEED" --repo "$REPO" --title "Reco $VERSION" --notes "$NOTES"
echo "Published. Installed apps will offer the update within 6 hours, or right away via Check for updates."
