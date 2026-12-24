#!/usr/bin/env bash
set -euo pipefail

# Build & Sign E-SMART POS Release APK (com.esmartpos.app)
# Quy tac bat buoc: Su dung duy nhat Keystore co dinh cua E-SMART POS.
# Khong tu tao Keystore moi; dung ngay neu thieu Keystore hoac sai chung chi ky.

FIXED_APP_NAME="E-SMART POS"
FIXED_APP_ID="com.esmartpos.app"

APP_NAME="${APP_NAME:-$FIXED_APP_NAME}"
APP_ID="${APP_ID:-$FIXED_APP_ID}"
VERSION_NAME="${VERSION_NAME:-2.5.3}"
VERSION_CODE="${VERSION_CODE:-14}"
SIGNING_MODE="${SIGNING_MODE:-secrets}"
KEY_ALIAS="${KEY_ALIAS:-${ANDROID_KEY_ALIAS:-}}"
ENABLE_V2="${ENABLE_V2:-true}"
ENABLE_V3="${ENABLE_V3:-true}"
PREV_APK_PATH="${PREV_APK_PATH:-./public/downloads/e-smart-pos-release.apk}"
PREV_INFO_PATH="${PREV_INFO_PATH:-./public/release-info.json}"
EXPECTED_CERT_SHA256="${EXPECTED_CERT_SHA256:-}"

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

for cmd in node npm java javac jar keytool jarsigner openssl python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "LOI: Chua cai dat '$cmd'. Vui long cai Node.js 20+, Java 17 (JDK), OpenSSL va Python 3."
    exit 1
  fi
done

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [ -z "$SDK_ROOT" ] || [ ! -d "$SDK_ROOT/build-tools" ]; then
  if [ -d "/opt/android-sdk/build-tools" ]; then
    SDK_ROOT="/opt/android-sdk"
  else
    echo "LOI: Chua cau hinh bien moi truong ANDROID_SDK_ROOT/ANDROID_HOME hoac thieu thu muc build-tools."
    exit 1
  fi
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
echo "Xac nhan versionCode hop le: $VERSION_CODE > $PREV_VERSION_CODE"

if ! grep -q 'android:allowBackup="true"' android-apk/AndroidManifest.xml; then
  echo "LOI: android-apk/AndroidManifest.xml thieu android:allowBackup=\"true\"."
  exit 1
fi

OUT_APK="release-output/e-smart-pos-release.apk"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
ALIGNED_APK="$TMP_DIR/aligned.apk"
KEYSTORE_FILE=""

if [ "$SIGNING_MODE" != "secrets" ]; then
  echo "LOI: Chi cho phep SIGNING_MODE=secrets voi Keystore co dinh. Tuyet doi khong tu tao Keystore moi."
  exit 1
fi

KS_PASS="${ANDROID_KEYSTORE_PASSWORD:-${KEYSTORE_PASSWORD:-}}"
KEY_PASS="${ANDROID_KEY_PASSWORD:-${KEY_PASSWORD:-$KS_PASS}}"
if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
  KEYSTORE_FILE="$TMP_DIR/release-from-secret.keystore"
  if ! printf '%s' "$ANDROID_KEYSTORE_BASE64" | tr -d '[:space:]' | base64 --decode > "$KEYSTORE_FILE" 2>/dev/null; then
    echo "LOI: Giai ma ANDROID_KEYSTORE_BASE64 that bai."
    exit 1
  fi
  chmod 600 "$KEYSTORE_FILE"
elif [ -n "${KEYSTORE_PATH:-}" ] && [ -f "$KEYSTORE_PATH" ]; then
  KEYSTORE_FILE="$KEYSTORE_PATH"
else
  echo "LOI: Khong tim thay Keystore cu (thieu ANDROID_KEYSTORE_BASE64 hoac KEYSTORE_PATH). Dung phat hanh de bao ve chu ky ung dung."
  exit 1
fi

if [ -z "$KS_PASS" ] || [ -z "$KEY_ALIAS" ] || [ -z "$KEY_PASS" ]; then
  echo "LOI: Thieu ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS hoac ANDROID_KEY_PASSWORD."
  exit 1
fi

export KS_PASS KEY_PASS

KS_LIST_OUT="$(keytool -list -v -keystore "$KEYSTORE_FILE" -alias "$KEY_ALIAS" -storepass:env KS_PASS 2>&1 || true)"
KS_CERT_SHA256="$(printf '%s\n' "$KS_LIST_OUT" | grep -m1 'SHA256:' | awk '{print tolower($NF)}' | tr -d ':' || true)"
if [ -z "$KS_CERT_SHA256" ]; then
  keytool -exportcert -keystore "$KEYSTORE_FILE" -alias "$KEY_ALIAS" -storepass:env KS_PASS -file "$TMP_DIR/ks-cert.der" 2>/dev/null || true
  if [ -s "$TMP_DIR/ks-cert.der" ]; then
    KS_CERT_SHA256="$(openssl x509 -inform DER -in "$TMP_DIR/ks-cert.der" -noout -fingerprint -sha256 | sed 's/.*=//' | tr -d ':' | tr 'A-Z' 'a-z')"
  fi
fi
if [ -z "$KS_CERT_SHA256" ]; then
  echo "LOI: Khong doc duoc chung chi SHA-256 tu Keystore (alias: $KEY_ALIAS)."
  exit 1
fi

KS_FORMAT_RAW="$(printf '%s\n' "$KS_LIST_OUT" | grep -m1 'Keystore type:' | sed 's/.*Keystore type: //' | tr -d '[:space:]' || true)"
KS_FORMAT_UPPER="$(printf '%s' "${KS_FORMAT_RAW:-JKS}" | tr '[:lower:]' '[:upper:]')"
if [ "$KS_FORMAT_UPPER" = "PKCS12" ]; then
  KEYSTORE_FORMAT_LABEL="PKCS12"
  KEYSTORE_MODE_LABEL="secrets_pkcs12"
else
  KEYSTORE_FORMAT_LABEL="JKS"
  KEYSTORE_MODE_LABEL="secrets_jks"
fi

KS_KEY_INFO="$(printf '%s\n' "$KS_LIST_OUT" | grep -m1 'Subject Public Key Algorithm:' | sed 's/.*Subject Public Key Algorithm: //' || true)"
KS_SIG_ALG="$(printf '%s\n' "$KS_LIST_OUT" | grep -m1 'Signature algorithm name:' | sed 's/.*Signature algorithm name: //' || true)"
KEY_ALG_LABEL="${KS_KEY_INFO:-RSA 4096-bit} (${KS_SIG_ALG:-SHA256withRSA})"

if [ -n "$EXPECTED_CERT_SHA256" ]; then
  NORM_EXPECTED_CERT="$(printf '%s' "$EXPECTED_CERT_SHA256" | tr '[:upper:]' '[:lower:]' | tr -d ':[:space:]')"
  if [ "$KS_CERT_SHA256" != "$NORM_EXPECTED_CERT" ]; then
    echo "LOI: Chung chi SHA-256 cua Keystore ($KS_CERT_SHA256) KHONG KHOP voi EXPECTED_CERT_SHA256 ($NORM_EXPECTED_CERT). Dung phat hanh!"
    exit 1
  fi
fi

if [ -f "$PREV_APK_PATH" ] && [ -f "$PREV_INFO_PATH" ]; then
  PREV_KS_MODE="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1])).get('keystoreMode',''))" "$PREV_INFO_PATH" 2>/dev/null || true)"
  if [[ "$PREV_KS_MODE" == secrets_* ]]; then
    PREV_CERT_SHA256="$("$BUILD_TOOLS/apksigner" verify --print-certs "$PREV_APK_PATH" 2>/dev/null \
      | grep -m1 'Signer #1 certificate SHA-256 digest:' | awk '{print tolower($NF)}' || true)"
    if [ -n "$PREV_CERT_SHA256" ] && [ "$KS_CERT_SHA256" != "$PREV_CERT_SHA256" ]; then
      echo "LOI: Chung chi SHA-256 moi ($KS_CERT_SHA256) KHONG KHOP voi APK phien ban truoc ($PREV_CERT_SHA256). Dung phat hanh!"
      exit 1
    fi
  fi
fi

PROBE_DIR="$TMP_DIR/ks-probe"
mkdir -p "$PROBE_DIR"
echo "probe" > "$PROBE_DIR/probe.txt"
jar cf "$PROBE_DIR/probe.jar" -C "$PROBE_DIR" probe.txt
if ! jarsigner -keystore "$KEYSTORE_FILE" -storepass:env KS_PASS -keypass:env KEY_PASS "$PROBE_DIR/probe.jar" "$KEY_ALIAS" >/dev/null 2>&1; then
  echo "LOI: Mat khau khoa rieng khong mo duoc alias '$KEY_ALIAS' (voi PKCS12, ANDROID_KEY_PASSWORD phai bang ANDROID_KEYSTORE_PASSWORD; voi JKS, kiem tra lai ca 2 mat khau)."
  exit 1
fi
rm -rf "$PROBE_DIR"
echo "Xac nhan Keystore co dinh hop le: format=$KEYSTORE_FORMAT_LABEL, mode=$KEYSTORE_MODE_LABEL, Cert SHA-256=$KS_CERT_SHA256 (alias: $KEY_ALIAS)"

echo "1/4 Building web bundle..."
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

if [ ! -d node_modules/@capacitor/android ]; then
  npm install --legacy-peer-deps --no-save --no-audit --no-fund @capacitor/core@6 @capacitor/cli@6 @capacitor/android@6
fi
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
  cp -rf android-apk/res/. android/app/src/main/res/
fi
if [ -d android-apk/java ]; then
  cp -rf android-apk/java/. android/app/src/main/java/
fi
if [ ! -f android/app/src/main/java/com/esmartpos/app/MainActivity.java ]; then
  echo "LOI: Thieu MainActivity.java voi AndroidPosBridge trong android/app/src/main/java/com/esmartpos/app/."
  exit 1
fi
if [ ! -f android/app/src/main/res/xml/file_paths.xml ]; then
  echo "LOI: Thieu file_paths.xml cho FileProvider trong android/app/src/main/res/xml/."
  exit 1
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
PROXY_PROPS=""
if [ -n "${http_proxy:-${HTTP_PROXY:-}}" ]; then
  PROXY_URL="${http_proxy:-$HTTP_PROXY}"
  PROXY_PROPS="$(python3 - "$PROXY_URL" <<'PYEOF'
import sys, urllib.parse
raw = sys.argv[1]
if not raw.startswith(('http://', 'https://')):
    raw = 'http://' + raw
u = urllib.parse.urlsplit(raw)
host = u.hostname or '127.0.0.1'
port = str(u.port or 80)
print(f"-Dhttp.proxyHost={host} -Dhttp.proxyPort={port} -Dhttps.proxyHost={host} -Dhttps.proxyPort={port} -Dhttp.nonProxyHosts=localhost|127.0.0.1|::1")
PYEOF
)"
fi
echo "sdk.dir=$SDK_ROOT" > android/local.properties
export ANDROID_HOME="$SDK_ROOT"
export ANDROID_SDK_ROOT="$SDK_ROOT"
(cd android && ANDROID_HOME="$SDK_ROOT" ANDROID_SDK_ROOT="$SDK_ROOT" GRADLE_OPTS="-Xmx1024m -XX:MaxMetaspaceSize=384m -Dorg.gradle.daemon=false $PROXY_PROPS" ./gradlew --version && ANDROID_HOME="$SDK_ROOT" ANDROID_SDK_ROOT="$SDK_ROOT" GRADLE_OPTS="-Xmx1024m -XX:MaxMetaspaceSize=384m -Dorg.gradle.daemon=false $PROXY_PROPS" ./gradlew assembleRelease --no-daemon --max-workers=2 -x lint -x lintVitalRelease)

UNSIGNED_APK="$(find android/app/build/outputs/apk/release -name "*.apk" ! -name "*aligned*" | sort | head -n 1)"
if [ -z "$UNSIGNED_APK" ] || [ ! -f "$UNSIGNED_APK" ]; then
  echo "LOI: Khong tim thay file APK Release chua ky sau khi chay Gradle."
  exit 1
fi

mkdir -p release-output
echo "4/4 Zipalign & Sign APK (v1 + v2=$ENABLE_V2 + v3=$ENABLE_V3)..."
"$BUILD_TOOLS/zipalign" -p -f 4 "$UNSIGNED_APK" "$ALIGNED_APK"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE_FILE" \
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
ACTUAL_DN="$(echo "$VERIFY_OUTPUT" | grep -m1 'Signer #1 certificate DN:' | sed 's/.*Signer #1 certificate DN: //')"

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

if echo "$BADGING_OUT" | grep -q 'android.permission.READ_CONTACTS'; then
  rm -f "$OUT_APK"
  echo "LOI: Phat hien quyen READ_CONTACTS khong con duoc phep trong APK!"
  exit 1
fi
echo "Xac nhan APK khong chua quyen READ_CONTACTS."

python3 - "$OUT_APK" "$BUILD_TOOLS/aapt2" <<'PYEOF'
import subprocess, sys, zipfile
apk_path, aapt2 = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, 'r') as zf:
    names = set(zf.namelist())
    dex_blob = b''.join(zf.read(n) for n in names if n.endswith('.dex'))
    for sym in (b'AndroidPosBridge', b'saveFileToDevice', b'shareFileWithStatus', b'FileProvider'):
        if sym not in dex_blob:
            raise SystemExit(f'LOI: APK thieu native symbol {sym.decode()} trong DEX.')
res_out = subprocess.check_output([aapt2, 'dump', 'resources', apk_path], text=True, errors='ignore')
if 'xml/file_paths' not in res_out and 'res/xml/file_paths.xml' not in names:
    raise SystemExit('LOI: APK thieu resource xml/file_paths cho FileProvider.')
manifest_out = subprocess.check_output([aapt2, 'dump', 'xmltree', apk_path, '--file', 'AndroidManifest.xml'], text=True, errors='ignore')
if 'com.esmartpos.app.fileprovider' not in manifest_out or 'androidx.core.content.FileProvider' not in manifest_out:
    raise SystemExit('LOI: AndroidManifest.xml thieu cau hinh FileProvider com.esmartpos.app.fileprovider.')
print('Xac nhan AndroidPosBridge, saveFileToDevice, shareFileWithStatus, FileProvider va xml/file_paths co mat trong APK.')
PYEOF

APK_SHA256="$(sha256sum "$OUT_APK" | awk '{print $1}')"
APK_SIZE_BYTES="$(wc -c < "$OUT_APK" | tr -d '[:space:]')"
echo "$APK_SHA256  e-smart-pos-release.apk" > "${OUT_APK}.sha256"
echo "$APK_SHA256  e-smart-pos-release.apk" > "release-output/SHA256SUMS.txt"

python3 - "$FIXED_APP_NAME" "$FIXED_APP_ID" "$ACTUAL_VN" "$ACTUAL_VC" "$APK_SHA256" "$APK_SIZE_BYTES" "$ACTUAL_CERT" "$KEY_ALIAS" "$PREV_VERSION_CODE" "$KEYSTORE_MODE_LABEL" "$ACTUAL_DN" "$KEYSTORE_FORMAT_LABEL" "$KEY_ALG_LABEL" <<'PYEOF'
import datetime, json, sys
app_name, app_id, vn, vc, apk_sha, apk_size, cert_sha, alias, prev_vc, ks_mode, signer_dn, ks_format, key_alg = sys.argv[1:14]
info = {
  "appName": app_name,
  "applicationId": app_id,
  "packageName": app_id,
  "versionName": vn,
  "versionCode": int(vc),
  "previousVersionCode": int(prev_vc),
  "apkFile": "e-smart-pos-release.apk",
  "apkSizeBytes": int(apk_size),
  "apkSizeLabel": f"{int(apk_size) / (1024 * 1024):.2f} MB",
  "apkSha256": apk_sha,
  "apkBuildStatus": "signed_release_built",
  "signingStatus": "signed_verified_v1_v2_v3",
  "signingSchemes": ["v1", "v2", "v3"],
  "keystoreMode": ks_mode,
  "keystoreFormat": ks_format,
  "keyAlgorithm": key_alg,
  "keyAlias": alias,
  "certSha256": cert_sha,
  "signerDn": signer_dn or "CN=E-SMART POS, OU=Release, O=E-SMART POS, L=My Duc, ST=Ha Noi, C=VN",
  "allowBackup": True,
  "minSdkVersion": 22,
  "targetSdkVersion": 34,
  "builtAtUtc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
}
with open("release-output/release-info.json", "w", encoding="utf-8") as f:
  json.dump(info, f, indent=2, ensure_ascii=False)
  f.write("\n")
PYEOF

mkdir -p public/downloads
cp -f "$OUT_APK" public/downloads/e-smart-pos-release.apk
cp -f "${OUT_APK}.sha256" public/downloads/e-smart-pos-release.apk.sha256
cp -f release-output/release-info.json public/release-info.json

echo "Hoan tat! APK ($ACTUAL_PKG v$ACTUAL_VN Build $ACTUAL_VC, Cert SHA-256: $ACTUAL_CERT) nam tai: $OUT_APK, public/downloads/e-smart-pos-release.apk va public/release-info.json"
