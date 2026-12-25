## Phiên bản phát hành: E-SMART POS v2.5.16 (Build 27)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Popup tải & xác nhận cài đặt APK (Glassmorphism):** Thiết kế lại hai cửa sổ popup tải tập tin từ GitHub Releases và xác nhận cài đặt theo phong cách hiện đại, gom chung một modal duy nhất để không chồng lấn, hiển thị đầy đủ tiến trình, dung lượng, trạng thái và hỗ trợ chuyển tiếp tự động khi tải hoàn tất.
- **Nhãn NEW hình vuông đồng bộ hai chiều:** Bổ sung lưu trữ trạng thái theo Release ID bền vững (`new` / `viewed` / `downloading` / `success` / `error`), hiệu ứng Pulse & Glow nhẹ tối ưu GPU (`transform`/`opacity`), tự động tôn trọng `prefers-reduced-motion` và không hiện lại sau khi đã xem hoặc khởi động lại.
- **Mục Tải lại hoàn chỉnh (8 trạng thái):** Hiển thị icon ứng dụng, tên E-SMART POS, phiên bản hiện tại/mới nhất, dung lượng APK, ngày phát hành, trạng thái kết nối GitHub Releases, thanh tiến trình inline khi tải và các nút thao tác **Kiểm tra**, **Tải APK / Tải lại**, **Cài đặt**.
- **Sắp xếp lại mục Lịch sử phiên bản:** Di chuyển xuống cuối Tab Cài đặt APK, sắp xếp mới nhất lên đầu, mặc định hiển thị tối đa **4 phiên bản** kèm nút **Xem tất cả / Thu gọn** dễ thao tác bằng một tay; mỗi dòng hiển thị số phiên bản, nhãn **NEW / LATEST**, tiêu đề, tóm tắt thay đổi chính, ngày phát hành, dung lượng, trạng thái và chi tiết phân nhóm mở rộng mượt mà.
- **Giữ đầy đủ lịch sử & sửa lỗi Dev SW:** Bỏ giới hạn cắt 6 bản phát hành từ API GitHub đã tải về (`per_page=10`) và khắc phục lỗi `registerDevSW` khi môi trường phát triển tắt HMR.
- **Đồng bộ WebAPK (PWA) & Android Project:** Biên dịch mới gói WebAPK `dist/` (`manifest.webmanifest`, `sw.js`, `version.json`) và đồng bộ toàn bộ tài nguyên sang `android/app/src/main/assets/public/` cùng `android/app/build.gradle` (`v2.5.16`, `versionCode 27`).
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp mà không mất dữ liệu hóa đơn, hình ảnh, danh bạ người đi hay cấu hình sao lưu.

> **Lưu ý phát hành APK nhị phân:** Môi trường đóng gói web không có JDK/Android SDK nên gói WebAPK và mã nguồn dự án Android đã được nâng cấp đồng bộ lên `v2.5.16 (Build 27)`. Để xuất tệp `.apk` đã ký số mới, chạy `scripts/build-and-sign-apk.sh` (hoặc GitHub Actions) với JDK 17, Android SDK và Keystore cố định; `public/release-info.json` và tệp APK sẵn có hiện vẫn được giữ chính xác ở bản đã ký gần nhất (`v2.5.14`, Build `25`).
