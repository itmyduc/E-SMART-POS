## Phiên bản phát hành: E-SMART POS v2.5.18 (Build 29)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Thiết kế lại nút NEW – LATEST (Modern iOS):** Đồng bộ hai badge trạng thái trong cả mục **Tải lại** và **Lịch sử phiên bản**, hỗ trợ đầy đủ Sáng/Tối và hiển thị rõ ràng ngay trên màn hình Android nhỏ từ 320px.
- **Nút NEW màu cam nổi bật:** Badge hình vuông bo góc nhẹ kèm hiệu ứng Pulse & Glow tối ưu GPU (`transform`/`opacity`), chỉ hiển thị khi có phiên bản mới chưa xem và tự động ẩn ngay sau khi xem hoặc tải xuống.
- **Nút LATEST xanh lá ngọc:** Badge nhỏ gọn kèm icon dấu tích `✓` và hiệu ứng Fade-in & Scale-in một lần (không nhấp nháy liên tục), tôn trọng tùy chọn Accessibility / Reduce Motion.
- **Tách biệt & chống trùng lặp tuyệt đối:** Không hiển thị đồng thời `NEW` và `LATEST` trên cùng một phiên bản; chỉ gắn `LATEST` lên duy nhất một phiên bản phát hành chính thức (loại trừ pre-release và các phiên bản cũ), không phát sinh `NEW` giả khi mất mạng hoặc bị Rate Limit.
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.18`, `versionCode 29`).
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp mà không mất dữ liệu hóa đơn, hình ảnh, danh bạ người đi hay cấu hình sao lưu.

> **Lưu ý phát hành APK nhị phân:** Môi trường đóng gói web không có JDK/Android SDK nên gói WebAPK và mã nguồn dự án Android đã được nâng cấp đồng bộ lên `v2.5.18 (Build 29)`. Để xuất tệp `.apk` đã ký số mới, chạy `scripts/build-and-sign-apk.sh` (hoặc GitHub Actions) với JDK 17, Android SDK và Keystore cố định; `public/release-info.json` và tệp APK sẵn có hiện vẫn được giữ chính xác ở bản đã ký gần nhất (`v2.5.14`, Build `25`).
