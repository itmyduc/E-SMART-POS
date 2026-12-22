# Hướng dẫn Keystore cố định – E-SMART POS

Quy trình đóng gói (`scripts/build-and-sign-apk.sh` và `.github/workflows/build-release-apk.yml`) đã được khóa cố định vào **duy nhất 1 Keystore phát hành chính thức** (PKCS12, RSA 2048-bit). Hệ thống sẽ **tuyệt đối không** tự tạo Keystore mới và sẽ **dừng phát hành ngay lập tức** nếu thiếu file Keystore, sai mật khẩu, sai alias hoặc chứng chỉ SHA-256 không khớp.

## 1. Thông số cố định (Không mật khẩu)
- **Tên ứng dụng:** `E-SMART POS`
- **Application ID / Package Name:** `com.esmartpos.app`
- **Phiên bản hiện tại:** `2.4.0` (`versionCode: 10`)
- **Tệp Keystore gốc:** `E-SMART-POS-KEYSTORE.p12` (bản sao nội bộ: `android-upload.keystore`, `2.806 bytes`)
- **File SHA-256:** `502dd02d82b952d835de90f5702a7548e50270b7cecf9613c966a208cfd58501`
- **Định dạng:** `PKCS12` (`PBES2`, `PBKDF2`, `AES-256-CBC`, `hmacWithSHA256`)
- **Thuật toán khóa:** `RSA 2048-bit (SHA256withRSA)`
- **Alias cố định (`friendlyName`):** `esmartpos`
- **DN Chứng thư:** `C=VN, ST=Ha Noi, L=My Duc, O=E-SMART POS, OU=Development, CN=E-SMART POS`
- **Hiệu lực:** `10.000 ngày` (đến `09/05/2054 UTC`)
- **Cert SHA-256 (có dấu hai chấm):** `EF:58:AE:29:2B:CB:16:B5:B3:58:22:FF:01:A0:1A:03:4A:51:A9:74:56:F7:90:5F:13:F4:C5:A8:DF:6F:DF:3B`
- **Cert SHA-256 (hex chuẩn apksigner):** `ef58ae292bcb16b5b35822ff01a01a034a51a97456f7905f13f4c5a8df6fdf3b`

## 2. Cấu hình 4 GitHub Actions Secrets
Vào **GitHub Repository → Settings → Secrets and variables → Actions → New repository secret**:
1. `ANDROID_KEYSTORE_BASE64`: Toàn bộ nội dung chuỗi trong tệp `ANDROID_KEYSTORE_BASE64.txt` (3.744 ký tự).
2. `ANDROID_KEYSTORE_PASSWORD`: Giá trị `KEYSTORE_PASSWORD` trong tệp `.secrets/production-signing.env`.
3. `ANDROID_KEY_ALIAS`: `esmartpos`
4. `ANDROID_KEY_PASSWORD`: **Trùng khớp** với `ANDROID_KEYSTORE_PASSWORD` (vì định dạng `PKCS12` bảo vệ cả keystore và private key bằng cùng một mật khẩu).

## 3. Bảo mật & Tương thích nâng cấp trên Android
- **Tuyệt đối không commit** `*.p12`, `*.keystore`, `.secrets/`, `ANDROID_KEYSTORE_BASE64.txt`, `production-signing.env` hoặc các file `.zip` chứa khóa lên GitHub.
- Nếu đã tải xong bản sao lưu ngoại tuyến, hãy **xóa ngay** các tệp bí mật trong `public/downloads/` trước khi xuất bản hoặc chia sẻ ứng dụng web.
- **Lưu ý chuyển từ APK cũ (`v2.3.2` Build 9):** APK cũ trong `public/downloads/e-smart-pos-release.apk` được ký bằng chứng chỉ khác (`edc7843eee7b26644537f3a94f5eea67bea60981635797c266e1dac7ec214f4a`). Do không có khóa riêng của chứng chỉ cũ nên **không thể tạo Proof of Rotation** (`apksigner rotate --lineage`). Người dùng đang cài bản cũ cần **sao lưu dữ liệu trong ứng dụng trước** khi chuyển 1 lần sang bản ký bằng khóa cố định mới (`ef58ae29...`); tất cả các bản cập nhật sau đó ký bằng khóa cố định này sẽ **cài đè trực tiếp không mất dữ liệu**.
