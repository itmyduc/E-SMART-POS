# Hướng dẫn ký APK E-SMART POS (Khóa tạm thời mới / GitHub Secrets)

Cấu hình ký cũ đã được gỡ bỏ khỏi `scripts/build-and-sign-apk.sh` và `.github/workflows/build-release-apk.yml`. Quy trình hiện hỗ trợ hai chế độ:

## 1. Chế độ mặc định: Khóa tạm thời mới (`SIGNING_MODE=temporary`)
- Tự động tạo Keystore mới định dạng **PKCS12**, thuật toán **RSA 2048-bit**, thời hạn **10.000 ngày**, alias `esmartpos-temp-YYYYMMDD`.
- Kiểm tra khóa bằng `keytool` và `jarsigner` trước khi biên dịch Gradle.
- Ký APK chuẩn **V1/V2/V3** bằng `zipalign` + `apksigner` và xác minh lại bằng `apksigner verify --verbose --print-certs`.
- Tự động xóa file Keystore tạm thời ngay sau khi ký xong; không lưu mật khẩu vào mã nguồn hay log.

## 2. Chế độ lưu cố định: GitHub Secrets (`SIGNING_MODE=secrets`)
Thiết lập 4 Secrets tại **GitHub Repository → Settings → Secrets and variables → Actions**:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD` *(với định dạng PKCS12, đặt giống `ANDROID_KEYSTORE_PASSWORD`)*

## 3. Lưu ý dữ liệu & cập nhật trên Android
- Giữ nguyên `applicationId = com.esmartpos.app`, `appName = E-SMART POS`, và `android:allowBackup="true"`.
- Khi cài APK ký bằng khóa tạm thời mới lên máy đang cài bản có chứng chỉ cũ khác nhau, hãy **sao lưu dữ liệu trong ứng dụng trước** (lịch sử hóa đơn, ảnh sao lưu, cấu hình) trước khi gỡ bản cũ để cài bản mới.
