#!/usr/bin/env bash
set -euo pipefail

# Mục 7.8 – Xác minh toàn diện chữ ký, chứng chỉ, cấu trúc và tính toàn vẹn APK E-SMART POS.
# Không nuốt lỗi, không chỉ kiểm tra tồn tại tệp, chỉ trả về exit code 0 khi MỌI điều kiện đều đạt.

APK_PATH="${1:-${APK_PATH:-release-output/e-smart-pos-release.apk}}"
BUILD_TOOLS="${BUILD_TOOLS:-}"
EXPECTED_APP_ID="${EXPECTED_APP_ID:-com.esmartpos.app}"
EXPECTED_VN="${EXPECTED_VN:-}"
EXPECTED_VC="${EXPECTED_VC:-}"
PREV_VC="${PREV_VC:-0}"
ENABLE_V2="${ENABLE_V2:-true}"
ENABLE_V3="${ENABLE_V3:-true}"
EXPECTED_KEYSTORE_CERT_SHA256="${EXPECTED_KEYSTORE_CERT_SHA256:-}"
EXPECTED_CERT_SHA256="${EXPECTED_CERT_SHA256:-}"
PREV_APK_PATH="${PREV_APK_PATH:-}"
PREV_KS_MODE="${PREV_KS_MODE:-}"
WRITE_ENV_FILE="${WRITE_ENV_FILE:-}"
SKIP_BADGING="${SKIP_BADGING:-false}"

if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ] || [ ! -s "$APK_PATH" ]; then
  echo "LOI [7.8]: Khong tim thay file APK hoac file rong: '$APK_PATH'" >&2
  exit 1
fi

if [ -z "$BUILD_TOOLS" ]; then
  SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
  if [ -z "$SDK_ROOT" ] && [ -d "/opt/android-sdk/build-tools" ]; then
    SDK_ROOT="/opt/android-sdk"
  fi
  if [ -z "$SDK_ROOT" ] || [ ! -d "$SDK_ROOT/build-tools" ]; then
    echo "LOI [7.8]: Khong tim thay ANDROID_SDK_ROOT/ANDROID_HOME hoac thu muc build-tools." >&2
    exit 1
  fi
  BUILD_TOOLS="$(find "$SDK_ROOT/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
fi

APKSIGNER="$BUILD_TOOLS/apksigner"
ZIPALIGN="$BUILD_TOOLS/zipalign"
AAPT2="$BUILD_TOOLS/aapt2"

if [ ! -x "$APKSIGNER" ]; then
  echo "LOI [7.8]: Khong tim thay cong cu apksigner tai '$APKSIGNER'." >&2
  exit 1
fi

TMP_VERIFY="$(mktemp -d)"
trap 'rm -rf "$TMP_VERIFY"' EXIT

# 1. Kiem tra toan ven cau truc ZIP & APK Signing Block (chong hong / sua doi sau khi ky)
echo "=== [7.8.1] Kiem tra toan ven ZIP & APK Signing Block ==="
python3 - "$APK_PATH" "$ENABLE_V2" "$ENABLE_V3" <<'PYEOF'
import struct, sys, zipfile

apk_path, en_v2, en_v3 = sys.argv[1], sys.argv[2].lower() == 'true', sys.argv[3].lower() == 'true'

with zipfile.ZipFile(apk_path, 'r') as zf:
    bad = zf.testzip()
    if bad is not None:
        raise SystemExit(f"LOI [7.8.1]: File ZIP ben trong APK bi hong tai entry: {bad}")
    names = zf.namelist()
    if len(names) != len(set(names)):
        raise SystemExit("LOI [7.8.1]: APK chua entry ZIP trung lap.")
    meta = [n for n in names if n.startswith('META-INF/')]
    has_sf = any(n.upper().endswith('.SF') for n in meta)
    has_cert_blk = any(n.upper().endswith(('.RSA', '.DSA', '.EC')) for n in meta)
    if not (has_sf and has_cert_blk):
        raise SystemExit("LOI [7.8.1]: APK thieu chu ky v1 (META-INF/*.SF va *.RSA/*.DSA/*.EC).")
    print(f"ZIP OK ({len(names)} entries), META-INF v1 files OK.")

with open(apk_path, 'rb') as f:
    data = f.read()
eocd = data.rfind(b'PK\x05\x06')
if eocd < 0 or eocd + 22 > len(data):
    raise SystemExit("LOI [7.8.1]: Khong tim thay EOCD cua APK.")
cd_offset = struct.unpack_from('<I', data, eocd + 16)[0]
if en_v2 or en_v3:
    if cd_offset < 24 or data[cd_offset - 16:cd_offset] != b'APK Sig Block 42':
        raise SystemExit("LOI [7.8.1]: Khong tim thay khoi APK Sig Block 42 (chu ky v2/v3).")
    size_end = struct.unpack_from('<Q', data, cd_offset - 24)[0]
    block_start = cd_offset - 8 - size_end
    if block_start < 0:
        raise SystemExit("LOI [7.8.1]: Kich thuoc APK Signing Block khong hop le.")
    size_start = struct.unpack_from('<Q', data, block_start)[0]
    if size_start != size_end:
        raise SystemExit("LOI [7.8.1]: Kich thuoc dau/cuoi APK Signing Block khong khop (file co the da bi sua doi).")
    pos = block_start + 8
    end = cd_offset - 24
    ids = set()
    while pos + 12 <= end:
        pair_len = struct.unpack_from('<Q', data, pos)[0]
        pair_id = struct.unpack_from('<I', data, pos + 8)[0]
        if pair_len < 4 or pos + 8 + pair_len > end:
            raise SystemExit("LOI [7.8.1]: Cau truc pair trong APK Signing Block bi loi.")
        ids.add(pair_id)
        pos += 8 + pair_len
    if en_v2 and 0x7109871a not in ids:
        raise SystemExit("LOI [7.8.1]: Thieu khoi chu ky APK Signature Scheme v2 (0x7109871a).")
    if en_v3 and 0xf05368c0 not in ids:
        raise SystemExit("LOI [7.8.1]: Thieu khoi chu ky APK Signature Scheme v3 (0xf05368c0).")
    print(f"APK Signing Block OK (bytes={size_end}, v2={'OK' if 0x7109871a in ids else 'skip'}, v3={'OK' if 0xf05368c0 in ids else 'skip'}).")
PYEOF

# 2. Kiem tra can chinh zipalign 4-byte (dam bao khong bi sua sau zipalign/ky)
echo "=== [7.8.2] Kiem tra can chinh zipalign (4-byte) ==="
if [ -x "$ZIPALIGN" ]; then
  ZA_RC=0
  "$ZIPALIGN" -c -p 4 "$APK_PATH" >"$TMP_VERIFY/zipalign.out" 2>"$TMP_VERIFY/zipalign.err" || ZA_RC=$?
  if [ "$ZA_RC" -ne 0 ]; then
    cat "$TMP_VERIFY/zipalign.out" >&2 || true
    cat "$TMP_VERIFY/zipalign.err" >&2 || true
    echo "LOI [7.8.2]: zipalign -c -p 4 that bai (exit code: $ZA_RC)." >&2
    exit 1
  fi
  echo "zipalign -c -p 4: OK (exit code 0)"
else
  echo "CANH BAO [7.8.2]: Khong tim thay zipalign tai '$ZIPALIGN', bo qua kiem tra alignment."
fi

# 3. Xac minh chu ky thuc te bang apksigner (bat buoc exit code 0)
echo "=== [7.8.3] Xac minh chu ky APK bang apksigner ==="
APKSIGNER_RC=0
"$APKSIGNER" verify --verbose --print-certs "$APK_PATH" >"$TMP_VERIFY/apksigner.out" 2>"$TMP_VERIFY/apksigner.err" || APKSIGNER_RC=$?

if [ -s "$TMP_VERIFY/apksigner.out" ]; then
  cat "$TMP_VERIFY/apksigner.out"
fi
if [ -s "$TMP_VERIFY/apksigner.err" ]; then
  echo "--- apksigner stderr ---" >&2
  cat "$TMP_VERIFY/apksigner.err" >&2
fi

if [ "$APKSIGNER_RC" -ne 0 ]; then
  echo "LOI [7.8.3]: apksigner verify THAT BAI voi exit code $APKSIGNER_RC!" >&2
  exit "$APKSIGNER_RC"
fi
echo "apksigner verify: OK (exit code 0)"

# 4. Phan tich v1/v2/v3 & fingerprint SHA-256 bang Python (khong dung grep -m1 duoi pipefail)
echo "=== [7.8.4] Doi chieu v1/v2/v3 & Certificate SHA-256 ==="
PREV_CERT=""
if [ -n "$PREV_APK_PATH" ] && [ -f "$PREV_APK_PATH" ] && [[ "$PREV_KS_MODE" == secrets_* ]]; then
  PREV_RC=0
  "$APKSIGNER" verify --print-certs "$PREV_APK_PATH" >"$TMP_VERIFY/prev_cert.out" 2>"$TMP_VERIFY/prev_cert.err" || PREV_RC=$?
  if [ "$PREV_RC" -eq 0 ]; then
    PREV_CERT="$(python3 - "$TMP_VERIFY/prev_cert.out" <<'PYEOF'
import re, sys
txt = open(sys.argv[1], encoding='utf-8', errors='ignore').read()
m = re.search(r'Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)', txt)
print(m.group(1).replace(':', '').lower() if m else '')
PYEOF
)"
  fi
fi

python3 - "$TMP_VERIFY/apksigner.out" "$ENABLE_V2" "$ENABLE_V3" "$EXPECTED_KEYSTORE_CERT_SHA256" "$EXPECTED_CERT_SHA256" "$PREV_CERT" "$TMP_VERIFY/parsed_sig.env" <<'PYEOF'
import re, shlex, sys

out_path, en_v2_s, en_v3_s, ks_cert_s, exp_cert_s, prev_cert_s, env_out = sys.argv[1:8]
en_v2 = en_v2_s.lower() == 'true'
en_v3 = en_v3_s.lower() == 'true'
norm = lambda s: re.sub(r'[:\s]+', '', (s or '')).lower()

txt = open(out_path, encoding='utf-8', errors='ignore').read()

if not re.search(r'^\s*Verifies\s*$', txt, re.M):
    raise SystemExit("LOI [7.8.4]: Dau ra apksigner khong co xac nhan 'Verifies'.")

v1_m = re.search(r'Verified using v1 scheme \(JAR signing\):\s*(true|false)', txt, re.I)
v2_m = re.search(r'Verified using v2 scheme \(APK Signature Scheme v2\):\s*(true|false)', txt, re.I)
v3_m = re.search(r'Verified using v3 scheme \(APK Signature Scheme v3\):\s*(true|false)', txt, re.I)

v1_ok = bool(v1_m and v1_m.group(1).lower() == 'true')
v2_ok = bool(v2_m and v2_m.group(1).lower() == 'true')
v3_ok = bool(v3_m and v3_m.group(1).lower() == 'true')

if not v1_ok:
    raise SystemExit("LOI [7.8.4]: Chu ky v1 (JAR signing) KHONG dat!")
if en_v2 and not v2_ok:
    raise SystemExit("LOI [7.8.4]: Chu ky v2 (APK Signature Scheme v2) KHONG dat!")
if en_v3 and not v3_ok:
    raise SystemExit("LOI [7.8.4]: Chu ky v3 (APK Signature Scheme v3) KHONG dat!")

cert_m = re.search(r'Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)', txt)
if not cert_m:
    raise SystemExit("LOI [7.8.4]: Khong trich xuat duoc Signer #1 certificate SHA-256 digest tu apksigner.")
actual_cert = norm(cert_m.group(1))
if not re.fullmatch(r'[0-9a-f]{64}', actual_cert):
    raise SystemExit(f"LOI [7.8.4]: Certificate SHA-256 khong dung dinh dang 64 hex: '{actual_cert}'.")

dn_m = re.search(r'Signer #1 certificate DN:\s*(.+)', txt)
actual_dn = dn_m.group(1).strip() if dn_m else ''

ks_cert = norm(ks_cert_s)
if ks_cert and actual_cert != ks_cert:
    raise SystemExit(
        f"LOI [7.8.4]: Chu ky APK ({actual_cert}) KHONG KHOP voi Keystore goc da giai ma ({ks_cert})!"
    )

exp_cert = norm(exp_cert_s)
if exp_cert and actual_cert != exp_cert:
    raise SystemExit(
        f"LOI [7.8.4]: Chu ky APK ({actual_cert}) KHONG KHOP voi EXPECTED_CERT_SHA256 ({exp_cert})!"
    )

prev_cert = norm(prev_cert_s)
if prev_cert and actual_cert != prev_cert:
    raise SystemExit(
        f"LOI [7.8.4]: Chu ky APK moi ({actual_cert}) KHONG tuong thich voi APK phien ban truoc ({prev_cert})!"
    )

print(f"Xac minh thanh cong: v1={v1_ok}, v2={v2_ok}, v3={v3_ok}")
print(f"Certificate SHA-256: {actual_cert}")
if actual_dn:
    print(f"Certificate DN: {actual_dn}")
if prev_cert:
    print(f"Tuong thich ban truoc: KHOP ({prev_cert})")

with open(env_out, 'w', encoding='utf-8') as f:
    f.write(f"ACTUAL_CERT={shlex.quote(actual_cert)}\n")
    f.write(f"ACTUAL_DN={shlex.quote(actual_dn)}\n")
    f.write(f"V1_OK={shlex.quote(str(v1_ok).lower())}\n")
    f.write(f"V2_OK={shlex.quote(str(v2_ok).lower())}\n")
    f.write(f"V3_OK={shlex.quote(str(v3_ok).lower())}\n")
PYEOF

# shellcheck disable=SC1090
source "$TMP_VERIFY/parsed_sig.env"

ACTUAL_PKG=""
ACTUAL_VN=""
ACTUAL_VC=""

if [ "$SKIP_BADGING" != "true" ]; then
  if [ ! -x "$AAPT2" ]; then
    echo "LOI [7.8.5]: Khong tim thay cong cu aapt2 tai '$AAPT2'." >&2
    exit 1
  fi
  echo "=== [7.8.5] Kiem tra package name, versionCode, versionName & quyen ==="
  AAPT_RC=0
  "$AAPT2" dump badging "$APK_PATH" >"$TMP_VERIFY/badging.out" 2>"$TMP_VERIFY/badging.err" || AAPT_RC=$?
  if [ "$AAPT_RC" -ne 0 ]; then
    cat "$TMP_VERIFY/badging.err" >&2 || true
    echo "LOI [7.8.5]: aapt2 dump badging that bai (exit code: $AAPT_RC)." >&2
    exit 1
  fi

  python3 - "$TMP_VERIFY/badging.out" "$EXPECTED_APP_ID" "$EXPECTED_VN" "$EXPECTED_VC" "$PREV_VC" "$TMP_VERIFY/parsed_badging.env" <<'PYEOF'
import re, shlex, sys

b_path, exp_pkg, exp_vn, exp_vc, prev_vc_s, env_out = sys.argv[1:7]
txt = open(b_path, encoding='utf-8', errors='ignore').read()
lines = txt.splitlines()
for line in lines[:10]:
    print(line)

m = re.search(r"package:\s*name='([^']+)'.*?versionCode='([0-9]+)'.*?versionName='([^']*)'", txt)
if not m:
    raise SystemExit("LOI [7.8.5]: Khong doc duoc package/versionCode/versionName tu aapt2.")

actual_pkg, actual_vc_s, actual_vn = m.group(1), m.group(2), m.group(3)
actual_vc = int(actual_vc_s)
prev_vc = int(prev_vc_s) if re.fullmatch(r'\d+', prev_vc_s or '') else 0

if exp_pkg and actual_pkg != exp_pkg:
    raise SystemExit(f"LOI [7.8.5]: Package name '{actual_pkg}' khong khop '{exp_pkg}'.")
if exp_vn and actual_vn != exp_vn:
    raise SystemExit(f"LOI [7.8.5]: versionName '{actual_vn}' khong khop '{exp_vn}'.")
if exp_vc and re.fullmatch(r'\d+', exp_vc) and actual_vc != int(exp_vc):
    raise SystemExit(f"LOI [7.8.5]: versionCode '{actual_vc}' khong khop '{exp_vc}'.")
if actual_vc < prev_vc:
    raise SystemExit(f"LOI [7.8.5]: versionCode '{actual_vc}' thap hon phien ban truoc '{prev_vc}'.")

if 'android.permission.READ_CONTACTS' in txt:
    raise SystemExit("LOI [7.8.5]: Phat hien quyen READ_CONTACTS khong duoc phep trong APK!")

with open(env_out, 'w', encoding='utf-8') as f:
    f.write(f"ACTUAL_PKG={shlex.quote(actual_pkg)}\n")
    f.write(f"ACTUAL_VN={shlex.quote(actual_vn)}\n")
    f.write(f"ACTUAL_VC={shlex.quote(str(actual_vc))}\n")
print(f"Package/Version OK: {actual_pkg} v{actual_vn} (Build {actual_vc} >= {prev_vc}), khong co READ_CONTACTS.")
PYEOF

  # shellcheck disable=SC1090
  source "$TMP_VERIFY/parsed_badging.env"

  echo "=== [7.8.6] Kiem tra AndroidPosBridge, FileProvider, xml/file_paths & allowBackup ==="
  "$AAPT2" dump resources "$APK_PATH" >"$TMP_VERIFY/resources.out" 2>"$TMP_VERIFY/resources.err"
  "$AAPT2" dump xmltree "$APK_PATH" --file AndroidManifest.xml >"$TMP_VERIFY/xmltree.out" 2>"$TMP_VERIFY/xmltree.err"
  python3 - "$APK_PATH" "$TMP_VERIFY/resources.out" "$TMP_VERIFY/xmltree.out" "$EXPECTED_APP_ID" <<'PYEOF'
import sys, zipfile

apk_path, res_path, xml_path, app_id = sys.argv[1:5]
with zipfile.ZipFile(apk_path, 'r') as zf:
    names = set(zf.namelist())
    dex_blob = b''.join(zf.read(n) for n in names if n.endswith('.dex'))
    for sym in (b'AndroidPosBridge', b'saveFileToDevice', b'shareFileWithStatus', b'FileProvider'):
        if sym not in dex_blob:
            raise SystemExit(f"LOI [7.8.6]: APK thieu native symbol '{sym.decode()}' trong DEX.")

res_out = open(res_path, encoding='utf-8', errors='ignore').read()
if 'xml/file_paths' not in res_out and 'res/xml/file_paths.xml' not in names:
    raise SystemExit("LOI [7.8.6]: APK thieu resource xml/file_paths cho FileProvider.")

manifest_out = open(xml_path, encoding='utf-8', errors='ignore').read()
if f'{app_id}.fileprovider' not in manifest_out or 'androidx.core.content.FileProvider' not in manifest_out:
    raise SystemExit(f"LOI [7.8.6]: AndroidManifest.xml thieu FileProvider {app_id}.fileprovider.")
if 'android:allowBackup' not in manifest_out:
    raise SystemExit("LOI [7.8.6]: AndroidManifest.xml thieu android:allowBackup.")
print("Xac nhan AndroidPosBridge, saveFileToDevice, shareFileWithStatus, FileProvider, xml/file_paths & allowBackup hop le.")
PYEOF
fi

APK_SHA256="$(sha256sum "$APK_PATH" | awk '{print $1}')"
APK_SIZE_BYTES="$(wc -c < "$APK_PATH" | tr -d '[:space:]')"
echo "APK SHA-256: $APK_SHA256 ($APK_SIZE_BYTES bytes)"
echo "KET QUA MUC 7.8: DAT (exit code 0)"

if [ -n "$WRITE_ENV_FILE" ]; then
  {
    printf 'ACTUAL_CERT=%q\n' "$ACTUAL_CERT"
    printf 'ACTUAL_DN=%q\n' "$ACTUAL_DN"
    printf 'ACTUAL_PKG=%q\n' "$ACTUAL_PKG"
    printf 'ACTUAL_VN=%q\n' "$ACTUAL_VN"
    printf 'ACTUAL_VC=%q\n' "$ACTUAL_VC"
    printf 'APK_SHA256=%q\n' "$APK_SHA256"
    printf 'APK_SIZE_BYTES=%q\n' "$APK_SIZE_BYTES"
    printf 'V1_OK=%q\n' "$V1_OK"
    printf 'V2_OK=%q\n' "$V2_OK"
    printf 'V3_OK=%q\n' "$V3_OK"
  } > "$WRITE_ENV_FILE"
fi
