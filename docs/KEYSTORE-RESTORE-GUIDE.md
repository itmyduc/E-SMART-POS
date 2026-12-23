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
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD` *(với định dạng PKCS12, đặt giống `ANDROID_KEYSTORE_PASSWORD`)*

*(Tùy chọn nâng cao)* Có thể thêm biến Repository Variable `EXPECTED_CERT_SHA256` để workflow bắt buộc đối chiếu SHA-256 chứng chỉ ký trước khi biên dịch Gradle.

## 3. Phát hành phiên bản mới v2.5.2 (Build 13)
1. Đẩy mã nguồn mới lên repository `E-SMART-POS` trên GitHub.
2. Vào tab **Actions** → chọn workflow **Build & Sign E-SMART POS Release APK** → **Run workflow** với:
   - `app_name`: `E-SMART POS`
   - `app_id`: `com.esmartpos.app`
   - `version_name`: `2.5.2`
   - `version_code`: `13`
   - `signing_mode`: `secrets`
   *(Hoặc đẩy tag `v2.5.2-b13` để workflow tự động chạy.)*
3. Workflow sẽ tự kiểm tra `versionCode > prev`, giải mã Keystore gốc, build Release APK, ký chuẩn **V1/V2/V3**, xác minh bằng `apksigner` & `aapt2`, tính SHA-256 và tạo **GitHub Release** đính kèm APK.

## 4. Lưu ý bảo toàn dữ liệu người dùng
- Toàn bộ lịch sử hóa đơn, ảnh, cấu hình tài xế, danh bạ người đi và bản sao lưu được giữ nguyên khi cài đè cùng `com.esmartpos.app` và cùng chữ ký gốc.
- Không chạy Clear Data, không reset cơ sở dữ liệu hay đổi tên khóa `localStorage`.
