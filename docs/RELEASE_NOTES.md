## Phiên bản phát hành: E-SMART POS v2.5.6 (Build 17)

Ngày phát hành: 2026-12-24  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Sửa triệt để đồng bộ GitHub Releases (Public & Private):** Hỗ trợ đầy đủ biến cấu hình `GITHUB_REPOSITORY`, `GITHUB_REPO`, `VITE_GITHUB_REPOSITORY`, `VITE_GITHUB_REPO` chuẩn `OWNER/REPOSITORY`, dùng `GITHUB_TOKEN` an toàn phía máy chủ, tích hợp `ETag` (`If-None-Match`), kiểm soát Rate Limit, giới hạn số lần thử lại và hiển thị thông báo tiếng Việt chi tiết theo từng mã lỗi (401, 403, 404, 429, mạng).
- **Cache dự phòng & Kiểm tra kết nối GitHub:** Tự động lưu bộ nhớ đệm bản phát hành gần nhất, hiển thị thời điểm đồng bộ và bổ sung nút **Kiểm tra kết nối GitHub** kèm nút **Thử lại đồng bộ**.
- **Đồng bộ WebAPK & Android APK v2.5.6 (Build 17):** Cập nhật đồng thời cả WebAPK (PWA Service Worker + `/version.json`) và Android APK lên phiên bản cao nhất v2.5.6 (Build 17).

### Bảo toàn dữ liệu & tương thích nâng cấp
- Tuyệt đối không lưu hay làm lộ `GITHUB_TOKEN` ở mã nguồn giao diện, trình duyệt hay thông báo lỗi.
- Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, `android:windowSoftInputMode="adjustResize"`.
- Cài đặt cập nhật đè trực tiếp lên các phiên bản trước (Build 16 trở về trước) mà **không mất dữ liệu** (lịch sử hóa đơn, hình ảnh hóa đơn, danh bạ người đi, cài đặt cá nhân, IndexedDB và `localStorage`).
