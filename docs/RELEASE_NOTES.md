## Phiên bản phát hành: E-SMART POS v2.5.20 (Build 31)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Nâng cấp Tab Cài đặt:** Đổi tên tab **Cài APK** thành **Cài đặt** đồng bộ trên thanh điều hướng, thẻ truy cập nhanh, tiêu đề trang và hướng dẫn sử dụng, giữ nguyên vị trí và toàn bộ chức năng cập nhật APK qua GitHub Releases.
- **Kiểm tra cập nhật WebAPK & PWA từ máy chủ:** Bổ sung thẻ **CẬP NHẬT ỨNG DỤNG WEB** kết nối độc lập tới `/api/web-update/webapk` và `/api/web-update/pwa`, hiển thị phiên bản máy chủ, ngày phát hành, ghi chú cập nhật, tùy chọn tự kiểm tra khi mở ứng dụng và chỉ cài đặt khi có xác nhận người dùng.
- **Tối ưu ổn định & màn hình nhỏ:** Bảo vệ chống xung đột khi bấm kiểm tra liên tục, xử lý rõ trạng thái ngoại tuyến/lỗi máy chủ/JSON không hợp lệ và tối ưu bố cục cho màn hình Android nhỏ.
- **Đồng bộ bảng “Sẵn sàng cài đặt” & Android SAF:** Duy trì icon tệp APK + icon dấu tích xác nhận kết hợp chữ trên cùng một hàng gọn gàng và đầy đủ cơ chế liên kết thư mục SAF cho Android 13–16 / Xiaomi HyperOS.
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.20`, `versionCode 31`).
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp không mất dữ liệu người dùng.

> **Lưu ý phát hành APK nhị phân:** Môi trường đóng gói web không có JDK/Android SDK nên gói WebAPK và mã nguồn dự án Android đã được nâng cấp đồng bộ lên `v2.5.20 (Build 31)`. Để xuất tệp `.apk` đã ký số mới và xuất bản GitHub Release `v2.5.20`, chạy `scripts/build-and-sign-apk.sh` (hoặc đẩy mã nguồn lên GitHub để GitHub Actions tự động thực thi workflow phát hành) với JDK 17, Android SDK và Keystore cố định; `public/release-info.json` và tệp APK sẵn có hiện vẫn được giữ chính xác ở bản đã ký gần nhất (`v2.5.14`, Build `25`).
