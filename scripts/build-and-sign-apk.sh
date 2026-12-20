#!/usr/bin/env bash
set -euo pipefail

# Build & Sign E-SMART POS Release APK (com.esmartpos.app)
# Khong luu mat khau trong ma nguon — nhap mat khau an toan qua bien moi truong hoac terminal.

APP_NAME="${APP_NAME:-E-SMART POS}"
APP_ID="${APP_ID:-com.esmartpos.app}"
VERSION_NAME="${VERSION_NAME:-2.4.2}"
VERSION_CODE="${VERSION_CODE:-10}"
KEYSTORE_PATH="${KEYSTORE_PATH:-./esmart-pos-release.jks}"
KEY_ALIAS="${KEY_ALIAS:-esmartpos}"
ENABLE_V2="${ENABLE_V2:-true}"
ENABLE_V3="${ENABLE_V3:-true}"

if [ -f ".env.signing" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env.signing"
  set +a
fi

SAFE_PREFIX="$(echo "$APP_NAME" | tr -cd '[:alnum:] ._-' | tr ' ' '-' | tr -s '-')"
OUT_APK="release-output/${SAFE_PREFIX}-v${VERSION_NAME}-b${VERSION_CODE}-release.apk"

for cmd in node npm java keytool python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Loi: Chua cai dat '$cmd'. Vui long cai Node.js 20+, Java 17 (JDK) va Python 3."
    exit 1
  fi
done

if [ ! -f "$KEYSTORE_PATH" ]; then
  echo "Chua tim thay file Keystore tai: $KEYSTORE_PATH"
  echo "Hay chay ./scripts/create-keystore.sh de tao Keystore moi hoac truyen KEYSTORE_PATH=/duong-dan/file.jks"
  exit 1
fi

if [ -z "${KS_PASS:-}" ]; then
  read -r -s -p "Nhap Keystore Password: " KS_PASS
  echo ""
fi
if [ -z "${KEY_PASS:-}" ]; then
  read -r -s -p "Nhap Key Password (Enter neu giong Keystore Password): " KEY_PASS
  echo ""
  KEY_PASS="${KEY_PASS:-$KS_PASS}"
fi
export KS_PASS KEY_PASS

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [ -z "$SDK_ROOT" ] || [ ! -d "$SDK_ROOT/build-tools" ]; then
  echo "Loi: Chua cau hinh bien moi truong ANDROID_SDK_ROOT/ANDROID_HOME hoac thieu thu muc build-tools."
  exit 1
fi
BUILD_TOOLS="$(ls -d "$SDK_ROOT/build-tools/"* | sort -V | tail -n 1)"

echo "1/4 Building web bundle..."
npm install --no-audit --no-fund
npm run build
rm -rf dist/downloads

echo "2/4 Syncing Capacitor 6 Android project ($APP_ID - $APP_NAME)..."
python3 - "$APP_ID" "$APP_NAME" <<'PYEOF'
import json, sys
app_id, app_name = sys.argv[1], sys.argv[2]
with open('capacitor.config.json', 'r', encoding='utf-8') as f:
    cfg = json.load(f)
cfg['appId'] = app_id
cfg['appName'] = app_name
with open('capacitor.config.json', 'w', encoding='utf-8') as f:
    json.dump(cfg, f, indent=2, ensure_ascii=False)
    f.write('\n')
PYEOF

npm install --no-save @capacitor/core@6 @capacitor/cli@6 @capacitor/android@6
if [ ! -d android ]; then
  npx cap add android
fi
npx cap sync android
python3 scripts/merge-android-manifest.py android-apk/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
if [ -d android-apk/res ]; then
  echo "Syncing unified E-SMART POS Android icons & splash screen resources..."
  cp -rf android-apk/res/. android/app/src/main/res/
fi

python3 - "$APP_NAME" "$APP_ID" "$VERSION_NAME" "$VERSION_CODE" <<'PYEOF'
import sys, re, os
from xml.sax.saxutils import escape
app_name, app_id, vname, vcode = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
s_path = 'android/app/src/main/res/values/strings.xml'
if os.path.exists(s_path):
    t = open(s_path, 'r', encoding='utf-8').read()
    esc = escape(app_name)
    t = re.sub(r'<string name="app_name">.*?</string>', f'<string name="app_name">{esc}</string>', t)
    t = re.sub(r'<string name="title_activity_main">.*?</string>', f'<string name="title_activity_main">{esc}</string>', t)
    open(s_path, 'w', encoding='utf-8').write(t)
g_path = 'android/app/build.gradle'
if os.path.exists(g_path):
    t = open(g_path, 'r', encoding='utf-8').read()
    t = re.sub(r'applicationId\s+"[^"]*"', f'applicationId "{app_id}"', t)
    t = re.sub(r'versionCode\s+\d+', f'versionCode {vcode}', t)
    t = re.sub(r'versionName\s+"[^"]*"', f'versionName "{vname}"', t)
    open(g_path, 'w', encoding='utf-8').write(t)
PYEOF

echo "3/4 Building unsigned Release APK with Gradle..."
chmod +x android/gradlew
(cd android && ./gradlew assembleRelease --no-daemon)

UNSIGNED_APK="$(find android/app/build/outputs/apk/release -name "*.apk" ! -name "*aligned*" | head -n 1)"
if [ -z "$UNSIGNED_APK" ] || [ ! -f "$UNSIGNED_APK" ]; then
  echo "Loi: Khong tim thay file APK Release chua ky sau khi chay Gradle."
  exit 1
fi
ALIGNED_APK="$(mktemp --suffix=.apk)"
trap 'rm -f "$ALIGNED_APK"' EXIT

mkdir -p release-output
echo "4/4 Zipalign & Sign APK (v1 + v2=$ENABLE_V2 + v3=$ENABLE_V3)..."
"$BUILD_TOOLS/zipalign" -p -f 4 "$UNSIGNED_APK" "$ALIGNED_APK"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE_PATH" \
  --ks-pass env:KS_PASS \
  --key-pass env:KEY_PASS \
  --ks-key-alias "$KEY_ALIAS" \
  --v1-signing-enabled true \
  --v2-signing-enabled "$ENABLE_V2" \
  --v3-signing-enabled "$ENABLE_V3" \
  --out "$OUT_APK" \
  "$ALIGNED_APK"

CERT_INFO="$("$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT_APK")"
echo "$CERT_INFO"
"$BUILD_TOOLS/aapt2" dump badging "$OUT_APK" | head -n 10 || true
sha256sum "$OUT_APK" > "${OUT_APK}.sha256"
APK_SHA256="$(awk '{print $1}' "${OUT_APK}.sha256")"
CERT_SHA256="$(echo "$CERT_INFO" | grep -m1 'Signer #1 certificate SHA-256 digest:' | awk '{print $NF}')"
SIGNER_DN="$(echo "$CERT_INFO" | grep -m1 'Signer #1 certificate DN:' | sed 's/.*Signer #1 certificate DN: //')"
APK_SIZE="$(stat -c '%s' "$OUT_APK")"
RELEASE_DATE="$(date -u +%Y-%m-%d)"
OUT_APK_BASENAME="$(basename "$OUT_APK")"
export APP_NAME APP_ID VERSION_NAME VERSION_CODE RELEASE_DATE OUT_APK_BASENAME APK_SIZE APK_SHA256 CERT_SHA256 SIGNER_DN
python3 - <<'PY'
import json, os
manifest = {
    "appName": os.environ["APP_NAME"],
    "packageId": os.environ["APP_ID"],
    "versionName": os.environ["VERSION_NAME"],
    "versionCode": int(os.environ["VERSION_CODE"]),
    "releaseDate": os.environ["RELEASE_DATE"],
    "mandatory": False,
    "downloadUrl": f"/downloads/{os.environ['OUT_APK_BASENAME']}",
    "releaseNotes": [
        "Sửa triệt để lỗi JSON Parsing (\"Unexpected token '<'\") trên cả Web và Android APK.",
        "Chuyển toàn bộ cơ chế kiểm tra phiên bản mới sang giao thức System Release chính thức.",
        "Tách biệt hoàn toàn địa chỉ kiểm tra phiên bản với địa chỉ tải xuống APK."
    ],
    "updateType": "normal",
    "minSupportedVersionCode": 1,
    "apkFileName": os.environ["OUT_APK_BASENAME"],
    "apkUrl": f"/downloads/{os.environ['OUT_APK_BASENAME']}",
    "apkSizeBytes": int(os.environ["APK_SIZE"]),
    "apkSha256": os.environ["APK_SHA256"].lower(),
    "signingCertSha256": os.environ["CERT_SHA256"].lower(),
    "signerDn": os.environ["SIGNER_DN"],
    "sourceLabel": "Giao thức System Release chính thức E-SMART POS",
    "whatsNew": [
        "Sửa triệt để lỗi JSON Parsing (\"Unexpected token '<'\") trên cả Web và Android APK.",
        "Chuyển toàn bộ cơ chế kiểm tra phiên bản mới sang giao thức System Release chính thức.",
        "Tách biệt hoàn toàn địa chỉ kiểm tra phiên bản với địa chỉ tải xuống APK."
    ],
}
for fname in ["release-output/release-manifest.json", "release-output/system-release.json"]:
    with open(fname, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
        f.write("\n")
PY
echo "Hoan tat! File APK Release da ky nam tai: $OUT_APK"
