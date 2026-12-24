# Hướng dẫn ký APK E-SMART POS (Bắt buộc dùng Keystore cố định)

Quy trình đóng gói tại `scripts/build-and-sign-apk.sh` và `.github/workflows/build-release-apk.yml` đã khóa chế độ ký cố định để bảo vệ chứng chỉ ứng dụng và dữ liệu người dùng khi cập nhật đè.

## 1. Quy tắc bắt buộc
- **Không tự tạo Keystore mới** để phát hành bản cập nhật cho `com.esmartpos.app`.
- **Dừng phát hành ngay** nếu không tìm thấy Keystore gốc hoặc chứng chỉ SHA-256 không khớp với phiên bản trước.
- Giữ cố định:
  - `appName`: `E-SMART POS`
  - `applicationId` / `packageName`: `com.esmartpos.app`
  - `android:allowBackup="true"`
  - Không thêm lại quyền `READ_CONTACTS`.

## 2. Cấu hình 4 GitHub Secrets cố định (`SIGNING_MODE=secrets`)
Thiết lập tại **GitHub Repository → Settings → Secrets and variables → Actions → Secrets**:
- `ANDROID_KEYSTORE_BASE64` *(toàn bộ file `e-smart-pos-release.jks` mã hóa Base64)*
- `ANDROID_KEYSTORE_PASSWORD` *(mật khẩu Keystore — xem trong `keystore-backup/E-SMART-POS-KEYSTORE-CONFIG.txt`)*
- `ANDROID_KEY_ALIAS` (`E-SMART-POS`)
- `ANDROID_KEY_PASSWORD` *(mật khẩu Key riêng — xem trong `keystore-backup/E-SMART-POS-KEYSTORE-CONFIG.txt`)*

**Repository Variable khuyến nghị (`Settings → Secrets and variables → Actions → Variables`):**
- `EXPECTED_CERT_SHA256`: `1ce21cac73b4849b6589e50ea178c4d1efdb6afdd17fbf67844f9cf8502c3b12`
  *(Định dạng `JKS`, `RSA 4096-bit`, `SHA256withRSA`, hiệu lực 10.000 ngày đến `2054-05-11`.)*

## 3. Phát hành phiên bản mới v2.5.3 (Build 14)
1. Đẩy mã nguồn mới lên repository `E-SMART-POS` trên GitHub.
2. Vào tab **Actions** → chọn workflow **Build & Sign E-SMART POS Release APK** → **Run workflow** với:
   - `app_name`: `E-SMART POS`
   - `app_id`: `com.esmartpos.app`
   - `version_name`: `2.5.3`
   - `version_code`: `14`
   - `signing_mode`: `secrets`
   *(Hoặc đẩy tag `v2.5.3-b14` để workflow tự động chạy.)*
3. Workflow sẽ tự kiểm tra `versionCode > prev`, giải mã Keystore gốc, kiểm tra `EXPECTED_CERT_SHA256`, build Release APK, ký chuẩn **V1/V2/V3**, xác minh bằng `apksigner` & `aapt2`, tính SHA-256 và tạo **GitHub Release** đính kèm APK.

## 4. Lưu ý bảo toàn dữ liệu người dùng
- Toàn bộ lịch sử hóa đơn, ảnh, cấu hình tài xế, danh bạ người đi và bản sao lưu được giữ nguyên khi cài đè cùng `com.esmartpos.app` và cùng chữ ký gốc.
- Không chạy Clear Data, không reset cơ sở dữ liệu hay đổi tên khóa `localStorage`.
- **Lưu ý chuyển đổi lần đầu:** Nếu thiết bị đang cài bản cũ ký bằng chứng chỉ khác (khóa tạm thời), phải **Sao lưu JSON** trước khi gỡ bản cũ rồi cài APK ký bằng Keystore gốc mới và **Khôi phục JSON**. Từ các bản cập nhật sau cùng Keystore gốc `1ce21cac…c3b12`, Android sẽ cho phép cài đè trực tiếp không mất dữ liệu.
