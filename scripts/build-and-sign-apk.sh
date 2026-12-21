#!/usr/bin/env bash
set -euo pipefail

# Build & Sign E-SMART POS Release APK (com.esmartpos.app)
# Che do ky: Tao khoa tam thoi RSA 2048-bit (PKCS12) cho moi lan dong goi.
# Khong luu mat khau hoac file Keystore tam thoi sau khi ket thuc build.
# LUU Y: APK ky bang khoa tam thoi khac chu ky ban cu se KHONG cai de truc tiep;
# hay sao luu du lieu trong ung dung truoc khi go cai dat ban cu.

FIXED_APP_NAME="E-SMART POS"
FIXED_APP_ID="com.esmartpos.app"

APP_NAME="${APP_NAME:-$FIXED_APP_NAME}"
APP_ID="${APP_ID:-$FIXED_APP_ID}"
VERSION_NAME="${VERSION_NAME:-2.4.0}"
VERSION_CODE="${VERSION_CODE:-10}"
KEY_ALIAS="${KEY_ALIAS:-esmartpos-temp}"
ENABLE_V2="${ENABLE_V2:-true}"
ENABLE_V3="${ENABLE_V3:-true}"
PREV_APK_PATH="${PREV_APK_PATH:-./public/downloads/e-smart-pos-release.apk}"

if [ "$APP_ID" != "$FIXED_APP_ID" ]; then
  echo "LOI: Package ID phai giu co dinh la '$FIXED_APP_ID' (nhan duoc '$APP_ID')."
  exit 1
fi

if [ "$APP_NAME" != "$FIXED_APP_NAME" ]; then
  echo "LOI: App Name phai giu co dinh la '$FIXED_APP_NAME' (nhan duoc '$APP_NAME')."
  exit 1
fi

if ! [[ "$VERSION_CODE" =~ ^[0-9]+$ ]]; then
  echo "LOI: VERSION_CODE khong hop le ('$VERSION_CODE')."
  exit 1
fi

for cmd in node npm java keytool openssl python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Loi: Chua cai dat '$cmd'. Vui long cai Node.js 20+, Java 17 (JDK), OpenSSL va Python 3."
    exit 1
  fi
done

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [ -z "$SDK_ROOT" ] || [ ! -d "$SDK_ROOT/build-tools" ]; then
  echo "Loi: Chua cau hinh bien moi truong ANDROID_SDK_ROOT/ANDROID_HOME hoac thieu thu muc build-tools."
  exit 1
fi
BUILD_TOOLS="$(ls -d "$SDK_ROOT/build-tools/"* | sort -V | tail -n 1)"

PREV_VERSION_CODE=0
if [ -f "$PREV_APK_PATH" ]; then
  PREV_BADGING="$("$BUILD_TOOLS/aapt2" dump badging "$PREV_APK_PATH" 2>/dev/null || true)"
  PREV_VC="$(echo "$PREV_BADGING" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -n 1)"
  if [ -n "$PREV_VC" ]; then
    PREV_VERSION_CODE="$PREV_VC"
  fi
fi

if [ "$VERSION_CODE" -le "$PREV_VERSION_CODE" ]; then
  echo "LOI: versionCode moi ($VERSION_CODE) phai lon hon phien ban truoc ($PREV_VERSION_CODE)."
  exit 1
fi

OUT_APK="release-output/e-smart-pos-release.apk"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
TEMP_KS="$TMP_DIR/temp-release.keystore"
ALIGNED_APK="$TMP_DIR/aligned.apk"
KS_PASS="$(openssl rand -hex 24)"
KEY_PASS="$KS_PASS"
export KS_PASS KEY_PASS

echo "0/4 Tao Keystore tam thoi RSA 2048-bit (PKCS12, alias: $KEY_ALIAS)..."
keytool -genkeypair -noprompt \
  -storetype PKCS12 \
  -keystore "$TEMP_KS" \
  -alias "$KEY_ALIAS" \
  -storepass "$KS_PASS" \
  -keypass "$KEY_PASS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "CN=${APP_NAME}, OU=Mobile POS, O=${APP_NAME}, L=My Duc, ST=Ha Noi, C=VN"

TEMP_CERT_SHA256="$(keytool -list -v -keystore "$TEMP_KS" -alias "$KEY_ALIAS" -storepass "$KS_PASS" 2>/dev/null | grep -m1 'SHA256:' | awk '{print tolower($NF)}' | tr -d ':' || true)"
echo "Chung chi tam thoi SHA-256: $TEMP_CERT_SHA256"

echo "1/4 Building web bundle..."
npm install --legacy-peer-deps --no-audit --no-fund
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

npm install --legacy-peer-deps --no-save @capacitor/core@6 @capacitor/cli@6 @capacitor/android@6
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

mkdir -p release-output
echo "4/4 Zipalign & Sign APK bang khoa tam thoi (v1 + v2=$ENABLE_V2 + v3=$ENABLE_V3)..."
"$BUILD_TOOLS/zipalign" -p -f 4 "$UNSIGNED_APK" "$ALIGNED_APK"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$TEMP_KS" \
  --ks-pass env:KS_PASS \
  --key-pass env:KEY_PASS \
  --ks-key-alias "$KEY_ALIAS" \
  --v1-signing-enabled true \
  --v2-signing-enabled "$ENABLE_V2" \
  --v3-signing-enabled "$ENABLE_V3" \
  --out "$OUT_APK" \
  "$ALIGNED_APK"

VERIFY_OUTPUT="$("$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT_APK")"
echo "$VERIFY_OUTPUT"
ACTUAL_CERT="$(echo "$VERIFY_OUTPUT" | grep -m1 'Signer #1 certificate SHA-256 digest:' | awk '{print tolower($NF)}')"

BADGING_OUT="$("$BUILD_TOOLS/aapt2" dump badging "$OUT_APK")"
echo "$BADGING_OUT" | head -n 10
ACTUAL_PKG="$(echo "$BADGING_OUT" | sed -n "s/.*package: name='\([^']*\)'.*/\1/p" | head -n 1)"
ACTUAL_VC="$(echo "$BADGING_OUT" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -n 1)"
ACTUAL_VN="$(echo "$BADGING_OUT" | sed -n "s/.*versionName='\([^']*\)'.*/\1/p" | head -n 1)"

if [ "$ACTUAL_PKG" != "$FIXED_APP_ID" ] || [ "$ACTUAL_VC" != "$VERSION_CODE" ] || [ "$ACTUAL_VN" != "$VERSION_NAME" ]; then
  rm -f "$OUT_APK"
  echo "LOI: Thong tin APK ($ACTUAL_PKG / $ACTUAL_VN / $ACTUAL_VC) khong khop yeu cau ($FIXED_APP_ID / $VERSION_NAME / $VERSION_CODE)."
  exit 1
fi

APK_SHA256="$(sha256sum "$OUT_APK" | awk '{print $1}')"
echo "$APK_SHA256  e-smart-pos-release.apk" > "${OUT_APK}.sha256"
echo "$APK_SHA256  e-smart-pos-release.apk" > "release-output/SHA256SUMS.txt"

python3 - "$FIXED_APP_NAME" "$FIXED_APP_ID" "$ACTUAL_VN" "$ACTUAL_VC" "$APK_SHA256" "$ACTUAL_CERT" "$KEY_ALIAS" <<'PYEOF'
import datetime, json, sys
app_name, app_id, vn, vc, apk_sha, cert_sha, alias = sys.argv[1:8]
info = {
  "appName": app_name,
  "applicationId": app_id,
  "versionName": vn,
  "versionCode": int(vc),
  "apkFile": "e-smart-pos-release.apk",
  "apkSha256": apk_sha,
  "signingStatus": "signed_with_temporary_key_v1_v2_v3",
  "keystoreMode": "ephemeral_temporary",
  "keystoreFormat": "PKCS12",
  "keyAlgorithm": "RSA 2048-bit (SHA256withRSA)",
  "keyAlias": alias,
  "certSha256": cert_sha,
  "builtAtUtc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
}
with open("release-output/release-info.json", "w", encoding="utf-8") as f:
  json.dump(info, f, indent=2, ensure_ascii=False)
  f.write("\n")
PYEOF

echo "Hoan tat! APK ky bang khoa tam thoi (Cert SHA-256: $ACTUAL_CERT) nam tai: $OUT_APK"
