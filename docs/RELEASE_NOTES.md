## Phiên bản phát hành: E-SMART POS v2.5.21 (Build 32)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Hiển thị đúng nền tảng Web / PWA:** Mục **Cập nhật ứng dụng WebAPK và PWA** trong Tab **Cài đặt** hiển thị đầy đủ trên trình duyệt Web và PWA (WebAPK), hỗ trợ kiểm tra phiên bản máy chủ, ngày phát hành, ghi chú cập nhật và thông báo nâng cấp.
- **Ẩn hoàn toàn trên Android APK:** Tích hợp cơ chế nhận diện nền tảng đa tín hiệu (`AndroidPosBridge`, Capacitor Native Runtime, giao thức nhúng và origin cục bộ — không chỉ dựa vào User-Agent) để ẩn triệt để toàn bộ giao diện, nút, banner và luồng kiểm tra cập nhật WebAPK/PWA khi chạy bên trong Android APK.
- **Giữ nguyên luồng cập nhật APK Android:** Quy trình kiểm tra, tải xuống và cài đặt cập nhật APK từ GitHub Releases cùng lịch sử phiên bản, sao lưu SAF/HyperOS và toàn bộ dữ liệu người dùng giữ nguyên 100%.
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.21`, `versionCode 32`).
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp không mất dữ liệu người dùng.

> **Lưu ý phát hành APK nhị phân:** Môi trường đóng gói web không có JDK/Android SDK nên gói WebAPK và mã nguồn dự án Android đã được nâng cấp đồng bộ lên `v2.5.21 (Build 32)`. Để xuất tệp `.apk` đã ký số mới và xuất bản GitHub Release `v2.5.21`, chạy `scripts/build-and-sign-apk.sh` (hoặc đẩy lên GitHub để GitHub Actions tự động thực thi workflow phát hành) với JDK 17, Android SDK và Keystore cố định; `public/release-info.json` và tệp APK sẵn có hiện vẫn được giữ chính xác ở bản đã ký gần nhất (`v2.5.14`, Build `25`).
