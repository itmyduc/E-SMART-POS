## Phiên bản phát hành: E-SMART POS v2.5.15 (Build 26)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Thiết kế lại khu vực Nhà phát triển (Tab Tổng quan):** Nâng cấp Developer Profile Card theo phong cách iOS hiện đại, đồng bộ 100% thiết kế với toàn ứng dụng, hiển thị thương hiệu **Trung Thông**, trạng thái **Đang hoạt động** và phiên bản động từ hệ thống.
- **Chuẩn hóa danh sách Kênh liên hệ & Thông tin:** Chỉ hiển thị các liên kết đã cấu hình thực tế (Thông tin nhà phát triển, Website chính thức nếu có biến môi trường, Email hỗ trợ, GitHub Repository và Lịch sử cập nhật phiên bản).
- **Trạng thái tải & báo lỗi trực quan:** Hỗ trợ trạng thái đang tải, hiển thị thông báo lỗi và nút thử lại ngay trên mục Lịch sử cập nhật phiên bản.
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.15`, `versionCode 26`).
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp mà **không mất dữ liệu** (lịch sử hóa đơn, hình ảnh, danh bạ người đi, cài đặt cá nhân, IndexedDB và `localStorage`).
