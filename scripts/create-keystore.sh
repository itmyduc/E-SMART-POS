#!/usr/bin/env bash
set -euo pipefail

# Tao Android Keystore moi cho E-SMART POS (RSA 2048-bit, PKCS12, han 25 nam).
# LUU Y: Khong dua file .jks hoac mat khau len GitHub! Sao luu an toan o noi rieng tu.

KEYSTORE_PATH="${1:-./android-upload.keystore}"
KEY_ALIAS="${2:-esmartpos}"
BACKUP_DIR="./keystore-backup"
BACKUP_PATH="${BACKUP_DIR}/android-upload.keystore.bak"
# LUU Y QUAN TRONG: Chi dung khi khoi tao app moi hoac du an chua phat hanh.
# TUYET DOI KHONG chay script nay de thay the Keystore co dinh dang duoc su dung!
DNAME="${3:-CN=E-SMART POS, OU=Development, O=E-SMART POS, L=My Duc, ST=Ha Noi, C=VN}"

if ! command -v keytool >/dev/null 2>&1; then
  echo "Loi: Chua cai dat keytool (co san trong Java JDK 17)."
  exit 1
fi

if [ -f "$KEYSTORE_PATH" ]; then
  echo "Canh bao: File $KEYSTORE_PATH da ton tai! Huy thao tac de tranh ghi de mat khoa ky cu."
  exit 1
fi

keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore "$KEYSTORE_PATH" \
  -alias "$KEY_ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "$DNAME"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
if [ ! -f "$BACKUP_PATH" ]; then
  cp -n "$KEYSTORE_PATH" "$BACKUP_PATH"
  chmod 400 "$BACKUP_PATH"
fi

echo ""
echo "Da tao Keystore thanh cong tai: $KEYSTORE_PATH (alias: $KEY_ALIAS)"
echo "Da tao ban sao luu chi doc tai: $BACKUP_PATH"
echo "HAY SAO LUU NGAY file $KEYSTORE_PATH, $BACKUP_PATH va mat khau!"
echo "De dung trong GitHub Actions Secret ANDROID_KEYSTORE_BASE64, chay:"
echo "  base64 -w 0 \"$KEYSTORE_PATH\" | tr -d '\\n'"
