#!/usr/bin/env bash
set -euo pipefail

# Build & Sign E-SMART POS Release APK (com.esmartpos.app)
# Che do ky: SU DUNG DUY NHAT KEYSTORE CO DINH (PKCS12, RSA 2048-bit, alias: esmartpos).
# Tuyet doi KHONG tu tao Keystore moi, KHONG thay the chung chi ky, KHONG xoa du lieu nguoi dung.

FIXED_APP_NAME="E-SMART POS"
FIXED_APP_ID="com.esmartpos.app"
FIXED_KEY_ALIAS="esmartpos"
EXPECTED_CERT_SHA256="ef58ae292bcb16b5b35822ff01a01a034a51a97456f7905f13f4c5a8df6fdf3b"

APP_NAME="${APP_NAME:-$FIXED_APP_NAME}"
APP_ID="${APP_ID:-$FIXED_APP_ID}"
VERSION_NAME="${VERSION_NAME:-2.4.0}"
VERSION_CODE="${VERSION_CODE:-10}"
KEY_ALIAS="${KEY_ALIAS:-$FIXED_KEY_ALIAS}"
ENABLE_V2="${ENABLE_V2:-true}"
ENABLE_V3="${ENABLE_V3:-true}"
PREV_APK_PATH="${PREV_APK_PATH:-./public/downloads/e-smart-pos-release.apk}"

# Nap cau hinh signing neu co .secrets/production-signing.env va chua set env tu ben ngoai
if [ -f ".secrets/production-signing.env" ] && [ -z "${ANDROID_KEYSTORE_PASSWORD:-${KEYSTORE_PASSWORD:-}}" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".secrets/production-signing.env"
  set +a
fi

KEYSTORE_PATH="${KEYSTORE_PATH:-./android-upload.keystore}"
if [ ! -f "$KEYSTORE_PATH" ] && [ -f "./release-output/E-SMART-POS-KEYSTORE.p12" ]; then
  KEYSTORE_PATH="./release-output/E-SMART-POS-KEYSTORE.p12"
fi

if [ "$APP_ID" != "$FIXED_APP_ID" ]; then
  echo "LOI: Package ID phai giu co dinh la '$FIXED_APP_ID' (nhan duoc '$APP_ID')."
  exit 1
fi

if [ "$APP_NAME" != "$FIXED_APP_NAME" ]; then
  echo "LOI: App Name phai giu co dinh la '$FIXED_APP_NAME' (nhan duoc '$APP_NAME')."
  exit 1
fi

if [ "$KEY_ALIAS" != "$FIXED_KEY_ALIAS" ]; then
  echo "LOI: Key Alias phai giu co dinh la '$FIXED_KEY_ALIAS' (nhan duoc '$KEY_ALIAS')."
  exit 1
fi

if ! [[ "$VERSION_CODE" =~ ^[0-9]+$ ]]; then
  echo "LOI: VERSION_CODE khong hop le ('$VERSION_CODE')."
  exit 1
fi

if [ ! -f "$KEYSTORE_PATH" ]; then
  echo "LOI: Khong tim thay Keystore co dinh tai '$KEYSTORE_PATH'."
  echo "Dung quy trinh phat hanh de bao toan chu ky so. Tuyet doi KHONG tu tao Keystore moi."
  exit 1
fi

KS_PASS="${ANDROID_KEYSTORE_PASSWORD:-${KEYSTORE_PASSWORD:-}}"
KEY_PASS="${ANDROID_KEY_PASSWORD:-${KEY_PASSWORD:-$KS_PASS}}"

if [ -z "$KS_PASS" ]; then
  echo "LOI: Thieu mat khau Keystore (ANDROID_KEYSTORE_PASSWORD hoac KEYSTORE_PASSWORD)."
  echo "Hay nap tu .secrets/production-signing.env hoac bien moi truong truoc khi chay."
  exit 1
fi

export KS_PASS KEY_PASS

for cmd in node npm java jar keytool jarsigner openssl python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "LOI: Chua cai dat '$cmd'. Vui long cai Node.js 20+, Java 17 (JDK), OpenSSL va Python 3."
    exit 1
  fi
done

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [ -z "$SDK_ROOT" ] || [ ! -d "$SDK_ROOT/build-tools" ]; then
  echo "LOI: Chua cau hinh bien moi truong ANDROID_SDK_ROOT/ANDROID_HOME hoac thieu thu muc build-tools."
  exit 1
fi
BUILD_TOOLS="$(ls -d "$SDK_ROOT/build-tools/"* | sort -V | tail -n 1)"

echo "0/4 Xac thuc Keystore co dinh & chung chi ky SHA-256..."
KS_CERT_SHA256="$(keytool -list -v -keystore "$KEYSTORE_PATH" -alias "$KEY_ALIAS" -storepass "$KS_PASS" 2>/dev/null \
  | grep -m1 'SHA256:' | awk '{print tolower($NF)}' | tr -d ':' || true)"

if [ -z "$KS_CERT_SHA256" ]; then
  echo "LOI: Khong doc duoc chung chi SHA-256 tu Keystore '$KEYSTORE_PATH' (alias: $KEY_ALIAS)."
  echo "Kiem tra lai mat khau Keystore/Key (voi dinh dang PKCS12, ANDROID_KEY_PASSWORD phai bang ANDROID_KEYSTORE_PASSWORD)."
  exit 1
fi

if [ "$KS_CERT_SHA256" != "$EXPECTED_CERT_SHA256" ]; then
  echo "LOI: Chung chi SHA-256 cua Keystore KHONG KHOP voi khoa co dinh da luu!"
  echo "  - Ky vong : $EXPECTED_CERT_SHA256"
  echo "  - Thuc te : $KS_CERT_SHA256"
  echo "Dung phat hanh ngay lap tuc. Tuyet doi khong thay the Keystore."
  exit 1
fi

PROBE_DIR="$(mktemp -d)"
trap 'rm -rf "$PROBE_DIR"' EXIT
echo "probe" > "$PROBE_DIR/probe.txt"
jar cf "$PROBE_DIR/probe.jar" -C "$PROBE_DIR" probe.txt
if ! jarsigner -keystore "$KEYSTORE_PATH" -storepass:env KS_PASS -keypass:env KEY_PASS "$PROBE_DIR/probe.jar" "$KEY_ALIAS" >/dev/null 2>&1; then
  echo "LOI: ANDROID_KEY_PASSWORD khong mo duoc khoa rieng cho alias '$KEY_ALIAS' (voi dinh dang PKCS12, ANDROID_KEY_PASSWORD phai bang ANDROID_KEYSTORE_PASSWORD)."
  exit 1
fi
rm -rf "$PROBE_DIR"
trap - EXIT
echo "Xac nhan Keystore co dinh, alias va khoa rieng hop le: $KS_CERT_SHA256 (alias: $KEY_ALIAS)"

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
echo "Xac nhan versionCode hop le: $VERSION_CODE > $PREV_VERSION_CODE"

if ! grep -q 'android:allowBackup="true"' android-apk/AndroidManifest.xml; then
  echo "LOI: android-apk/AndroidManifest.xml thieu android:allowBackup=\"true\"."
  exit 1
fi

OUT_APK="release-output/e-smart-pos-release.apk"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
ALIGNED_APK="$TMP_DIR/aligned.apk"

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
if ! grep -q 'android:allowBackup="true"' android/app/src/main/AndroidManifest.xml; then
  echo "LOI: Manifest sau khi gop thieu android:allowBackup=\"true\"."
  exit 1
fi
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
(cd android && GRADLE_OPTS="-Xmx2048m -Dorg.gradle.daemon=false" ./gradlew assembleRelease --no-daemon)

UNSIGNED_APK="$(find android/app/build/outputs/apk/release -name "*.apk" ! -name "*aligned*" | sort | head -n 1)"
if [ -z "$UNSIGNED_APK" ] || [ ! -f "$UNSIGNED_APK" ]; then
  echo "LOI: Khong tim thay file APK Release chua ky sau khi chay Gradle."
  exit 1
fi

mkdir -p release-output
echo "4/4 Zipalign & Sign APK bang Keystore co dinh (v1 + v2=$ENABLE_V2 + v3=$ENABLE_V3)..."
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

VERIFY_OUTPUT="$("$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT_APK")"
echo "$VERIFY_OUTPUT"
ACTUAL_CERT="$(echo "$VERIFY_OUTPUT" | grep -m1 'Signer #1 certificate SHA-256 digest:' | awk '{print tolower($NF)}')"

if [ "$ACTUAL_CERT" != "$EXPECTED_CERT_SHA256" ]; then
  rm -f "$OUT_APK"
  echo "LOI: Chu ky APK sau khi ky ($ACTUAL_CERT) khong khop Keystore co dinh ($EXPECTED_CERT_SHA256)."
  exit 1
fi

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

python3 - "$FIXED_APP_NAME" "$FIXED_APP_ID" "$ACTUAL_VN" "$ACTUAL_VC" "$APK_SHA256" "$ACTUAL_CERT" "$KEY_ALIAS" "$PREV_VERSION_CODE" <<'PYEOF'
import datetime, json, sys
app_name, app_id, vn, vc, apk_sha, cert_sha, alias, prev_vc = sys.argv[1:9]
info = {
  "appName": app_name,
  "applicationId": app_id,
  "packageName": app_id,
  "versionName": vn,
  "versionCode": int(vc),
  "previousVersionCode": int(prev_vc),
  "apkFile": "e-smart-pos-release.apk",
  "apkSha256": apk_sha,
  "apkBuildStatus": "signed_release_built",
  "signingStatus": "signed_with_fixed_keystore_v1_v2_v3",
  "keystoreMode": "fixed_production_pkcs12",
  "keystoreFile": "E-SMART-POS-KEYSTORE.p12",
  "keystoreFormat": "PKCS12",
  "keyAlgorithm": "RSA 2048-bit (SHA256withRSA)",
  "keyAlias": alias,
  "certSha256": cert_sha,
  "inPlaceUpgradeNote": "Tuong thich cai de voi moi ban E-SMART POS ky bang chung chi ef58ae292bcb16b5b35822ff01a01a034a51a97456f7905f13f4c5a8df6fdf3b. Neu thiet bi dang cai ban cu khac chu ky (edc7843e...), can sao luu du lieu truoc khi chuyen sang khoa co dinh nay.",
  "builtAtUtc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
}
with open("release-output/release-info.json", "w", encoding="utf-8") as f:
  json.dump(info, f, indent=2, ensure_ascii=False)
  f.write("\n")
PYEOF

echo "Hoan tat! APK da ky bang Keystore co dinh (Cert SHA-256: $ACTUAL_CERT) nam tai: $OUT_APK"
