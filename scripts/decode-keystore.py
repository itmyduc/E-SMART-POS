#!/usr/bin/env python3
"""Safely decode ANDROID_KEYSTORE_BASE64 to a temporary keystore file.

Never prints secret values or raw keystore contents.
Validates strict Base64 syntax, padding, minimum size, and JKS/JCEKS/PKCS12 magic bytes.
"""

from __future__ import annotations

import base64
import binascii
import os
import re
import sys


def detect_keystore_format(data: bytes) -> str:
    if len(data) < 64:
        return ""
    magic4 = data[:4]
    if magic4 == b"\xfe\xed\xfe\xed":
        return "JKS"
    if magic4 == b"\xce\xce\xce\xce":
        return "JCEKS"
    if data[0] == 0x30:
        return "PKCS12"
    return ""


def normalize_b64(raw: str) -> str:
    cleaned = raw.lstrip("\ufeff").strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ("'", '"'):
        cleaned = cleaned[1:-1].strip()
    # Strip optional data URL prefix if accidentally pasted
    cleaned = re.sub(r"^data:[^;]+;base64,", "", cleaned, flags=re.IGNORECASE)
    # Remove all whitespace (spaces, tabs, CR, LF)
    cleaned = re.sub(r"\s+", "", cleaned)
    return cleaned


def main() -> int:
    if len(sys.argv) < 2:
        print("LOI: Thieu duong dan file dau ra cho decode-keystore.py", file=sys.stderr)
        return 1

    out_path = sys.argv[1]
    env_name = sys.argv[2] if len(sys.argv) >= 3 else "ANDROID_KEYSTORE_BASE64"
    raw = os.environ.get(env_name, "")

    if not raw or not raw.strip():
        print(f"LOI: Bien {env_name} dang rong hoac chua duoc thiet lap.", file=sys.stderr)
        return 1

    cleaned = normalize_b64(raw)
    if not cleaned:
        print(f"LOI: Noi dung {env_name} sau khi loai bo khoang trang dang rong.", file=sys.stderr)
        return 1

    if not re.fullmatch(r"[A-Za-z0-9+/=]+", cleaned):
        print(
            f"LOI: {env_name} chua ky tu Base64 khong hop le (kiem tra lai khi copy/paste secret, khong dung dau ngoac kep hoac ky tu dac biet).",
            file=sys.stderr,
        )
        return 1

    if len(cleaned) % 4 != 0:
        print(
            f"LOI: Do dai chuoi Base64 trong {env_name} khong chia het cho 4 (co the bi cat cut khi luu secret).",
            file=sys.stderr,
        )
        return 1

    try:
        decoded = base64.b64decode(cleaned, validate=True)
    except (binascii.Error, ValueError):
        print(
            f"LOI: Giai ma Base64 cho {env_name} that bai (chuoi bi hong hoac sai padding '=').",
            file=sys.stderr,
        )
        return 1

    ks_format = detect_keystore_format(decoded)
    if not ks_format:
        print(
            f"LOI: Du lieu sau giai ma {env_name} ({len(decoded)} bytes) khong phai file Keystore JKS/JCEKS/PKCS12 hop le.",
            file=sys.stderr,
        )
        return 1

    # Write with restrictive 0600 permissions before storing bytes
    fd = os.open(out_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(decoded)
    except Exception:
        if os.path.exists(out_path):
            os.remove(out_path)
        raise

    os.chmod(out_path, 0o600)
    print(f"FORMAT={ks_format}")
    print(f"BYTES={len(decoded)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
