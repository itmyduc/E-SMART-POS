# Chế độ ký khóa tạm thời – E-SMART POS

Keystore cố định cũ (`android-upload.keystore` / `esmartpos-release.jks`) đã được xóa theo yêu cầu. Quy trình đóng gói hiện tại (`scripts/build-and-sign-apk.sh` và `.github/workflows/build-release-apk.yml`) tự động tạo **khóa tạm thời RSA 2048-bit (PKCS12)** ở mỗi lần build và tự xóa ngay sau khi ký xong APK.

## Thông số phát hành hiện tại
- **Tên ứng dụng:** `E-SMART POS`
- **Application ID / Package Name:** `com.esmartpos.app`
- **Phiên bản:** `2.4.0` (`versionCode: 10`)
- **Định dạng đầu ra:** `release-output/e-smart-pos-release.apk`, `SHA256SUMS.txt`, `release-info.json`
- **GitHub Secrets:** Không yêu cầu cấu hình Secrets Keystore khi dùng chế độ khóa tạm thời.

## Lưu ý quan trọng khi cập nhật trên Android
- Do mỗi lần build bằng khóa tạm thời sẽ tạo một chứng chỉ ký khác nhau, **Android sẽ không cho cài đè trực tiếp** lên bản APK ký bằng khóa khác.
- Hãy **sao lưu toàn bộ dữ liệu trong ứng dụng** (lịch sử hóa đơn, ảnh sao lưu, cấu hình) trước khi gỡ bản cũ để cài bản mới.
- Nếu sau này muốn quay lại chế độ khóa cố định để cập nhật đè liền mạch, hãy chạy `bash ./scripts/create-keystore.sh` trên máy cá nhân an toàn, sao lưu file `.keystore` + mật khẩu vào trình quản lý mật khẩu và nạp lại 4 GitHub Secrets.
