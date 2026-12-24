## Phiên bản phát hành: E-SMART POS v2.5.13 (Build 24)

Ngày phát hành: 2026-12-24  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Đồng bộ trực tiếp GitHub Releases:** Lấy link tải APK và thông tin phiên bản trực tiếp từ GitHub Releases repo `itmyduc/E-SMART-POS`, hỗ trợ cache thông minh 5 phút và ETag (`If-None-Match`), tuyệt đối không đưa `GITHUB_TOKEN` vào mã nguồn frontend hay APK.
- **Trạng thái đồng bộ & kiểm tra Release nghiêm ngặt:** Phân biệt rõ ràng các trạng thái đồng bộ, phân tách Release trống vs chỉ có bản nháp Draft, kiểm tra file `.apk` hợp lệ (> 0 byte) và loại bỏ hoàn toàn yêu cầu cấu hình máy chủ phụ bên ngoài.
- **Đồng bộ Android WebView & WebAPK v2.5.13 (Build 24):** Sửa mã trả về quyền cài đặt APK (`INSTALL_PERMISSION_REQUIRED`), kết nối trực tiếp GitHub Releases và nâng cấp WebAPK lên `v2.5.13` (Build `24`).

### Bảo toàn dữ liệu & tương thích nâng cấp
- Tuyệt đối không lưu hay làm lộ `GITHUB_TOKEN` ở mã nguồn giao diện, trình duyệt, APK hay thông báo lỗi.
- Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, `android:windowSoftInputMode="adjustResize"`.
- Cài đặt cập nhật đè trực tiếp lên các phiên bản trước (`v2.5.12` Build 23 trở về trước) mà **không mất dữ liệu** (lịch sử hóa đơn, hình ảnh hóa đơn, danh bạ người đi, cài đặt cá nhân, IndexedDB và `localStorage`).
