## Phiên bản phát hành: E-SMART POS v2.5.19 (Build 30)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Khắc phục lỗi chưa liên kết thư mục hệ thống Android SAF:** Triển khai đầy đủ `ACTION_OPEN_DOCUMENT_TREE`, `takePersistableUriPermission`, xử lý đặc thù Xiaomi HyperOS (Android 13–16), tự động khôi phục URI hợp lệ và kiểm tra tạo/đọc/ghi/xóa tệp thật.
- **Đồng bộ thời gian thực Native ↔ WebView:** Đẩy ngay thay đổi quyền thư mục từ `onActivityResult` và `onResume` xuống WebView mà không cần tải lại ứng dụng, không hỏi cấp quyền lặp lại và giữ nguyên liên kết cũ khi người dùng hủy chọn.
- **Giao diện liên kết thư mục 3 trạng thái:** Hiển thị rõ **Đã liên kết / Chưa liên kết / Mất quyền truy cập** kèm đường dẫn và các nút **Cấp quyền đọc/ghi**, **Chọn thư mục lưu trữ**, **Kiểm tra quyền**, **Cấp lại quyền**, **Thay đổi thư mục**.
- **Tinh gọn bảng “Sẵn sàng cài đặt”:** Thay hai dòng chữ “Kiểm tra tập tin” và “Hợp lệ (định dạng APK)” bằng hai icon `FileCheck2` và `ShieldCheck` có màu sắc phân biệt, tooltip và nhãn hỗ trợ tiếp cận (`aria-label`/`title`).
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.19`, `versionCode 30`) và `MainActivity.java`.
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp không mất dữ liệu người dùng.

> **Lưu ý phát hành APK nhị phân:** Môi trường đóng gói web không có JDK/Android SDK nên gói WebAPK và mã nguồn dự án Android đã được nâng cấp đồng bộ lên `v2.5.19 (Build 30)`. Để xuất tệp `.apk` đã ký số mới, chạy `scripts/build-and-sign-apk.sh` (hoặc GitHub Actions) với JDK 17, Android SDK và Keystore cố định; `public/release-info.json` và tệp APK sẵn có hiện vẫn được giữ chính xác ở bản đã ký gần nhất (`v2.5.14`, Build `25`).
