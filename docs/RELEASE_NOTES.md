## Phiên bản phát hành: E-SMART POS v2.5.17 (Build 28)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Tinh gọn Lịch sử phiên bản (tối đa 4 dòng ngang):** Ẩn toàn bộ mô tả và ghi chú dài trên giao diện chính, chỉ giữ icon, số phiên bản, ngày phát hành, nhãn `NEW` / `LATEST` / trạng thái tải và mũi tên mở rộng; sắp xếp mới nhất lên đầu và tối ưu hiển thị không tràn/xuống dòng trên màn hình Android nhỏ.
- **Xem chi tiết & Thu gọn mượt mà:** Chạm vào từng phiên bản để mở rộng đầy đủ ghi chú phân loại (**Tính năng mới**, **Cải tiến hiệu suất & bảo mật**, **Các lỗi đã sửa**, **Nội dung thay đổi**) kèm nút **Thu gọn** rõ ràng bên trong, và nút **Xem tất cả / Thu gọn** khi có hơn 4 phiên bản.
- **Giữ nguyên dữ liệu & kết nối GitHub Releases:** Bảo toàn toàn bộ dữ liệu lịch sử phiên bản, cơ chế đồng bộ nhãn `NEW` theo Release ID và quy trình tải/cài đặt APK hiện có.
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.17`, `versionCode 28`).
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp mà không mất dữ liệu hóa đơn, hình ảnh, danh bạ người đi hay cấu hình sao lưu.

> **Lưu ý phát hành APK nhị phân:** Môi trường đóng gói web không có JDK/Android SDK nên gói WebAPK và mã nguồn dự án Android đã được nâng cấp đồng bộ lên `v2.5.17 (Build 28)`. Để xuất tệp `.apk` đã ký số mới, chạy `scripts/build-and-sign-apk.sh` (hoặc GitHub Actions) với JDK 17, Android SDK và Keystore cố định; `public/release-info.json` và tệp APK sẵn có hiện vẫn được giữ chính xác ở bản đã ký gần nhất (`v2.5.14`, Build `25`).
