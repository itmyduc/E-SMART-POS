## Phiên bản phát hành: E-SMART POS v2.5.13 (Build 24)

Ngày phát hành: 2026-12-24  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Kiến trúc GitHub Private API trung gian dùng chung Web & APK:** Hợp nhất mọi yêu cầu GitHub Releases và tải tệp `.apk` qua `/api/github/*` phía máy chủ sử dụng `GITHUB_TOKEN` runtime (`5.000` lượt/giờ), tuyệt đối không nhúng token vào mã nguồn frontend hay APK.
- **8 trạng thái đồng bộ & kiểm tra Release nghiêm ngặt:** Phân biệt rõ ràng 8 trạng thái đồng bộ, phân tách Release trống vs chỉ có bản nháp Draft, kiểm tra file `.apk` hợp lệ (> 0 byte) và hỗ trợ nhập URL máy chủ HTTPS ngay trên APK khi chưa cấu hình `VITE_API_BASE_URL`.
- **Đồng bộ Android WebView & WebAPK v2.5.13 (Build 24):** Sửa mã trả về quyền cài đặt APK (`INSTALL_PERMISSION_REQUIRED`), cập nhật pipeline truyền `VITE_API_BASE_URL` khi build APK và nâng cấp WebAPK lên `v2.5.13` (Build `24`).

### Bảo toàn dữ liệu & tương thích nâng cấp
- Tuyệt đối không lưu hay làm lộ `GITHUB_TOKEN` ở mã nguồn giao diện, trình duyệt, APK hay thông báo lỗi.
- Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, `android:windowSoftInputMode="adjustResize"`.
- Cài đặt cập nhật đè trực tiếp lên các phiên bản trước (`v2.5.12` Build 23 trở về trước) mà **không mất dữ liệu** (lịch sử hóa đơn, hình ảnh hóa đơn, danh bạ người đi, cài đặt cá nhân, IndexedDB và `localStorage`).
