## Phiên bản phát hành: E-SMART POS v2.5.5 (Build 16)

Ngày phát hành: 2026-12-24  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Thiết kế lại cửa sổ xuất báo cáo PNG / PDF:** Khôi phục giao diện popup phẳng phong cách Apple iOS hiển thị chính giữa màn hình, giảm chiều cao và kích thước cửa sổ, bố trí hai nút **PNG** và **PDF** cân đối cạnh nhau, tối ưu hiển thị trên điện thoại Android mà không che khuất nội dung.
- **Tinh gọn quy trình đóng gói phát hành:** Gỡ bỏ hoàn toàn mục sửa lỗi 7.8 khỏi kịch bản build và workflow, giữ nguyên quy trình đóng gói APK Release, ký số cố định và phát hành qua GitHub Releases.

### Bảo toàn dữ liệu & tương thích nâng cấp
- Không thay đổi chất lượng ảnh PNG, định dạng tài liệu PDF hay nội dung hóa đơn khi xuất báo cáo.
- Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, `android:windowSoftInputMode="adjustResize"`.
- Cài đặt cập nhật đè trực tiếp lên các phiên bản trước (Build 15 trở về trước) mà **không mất dữ liệu** (lịch sử hóa đơn, hình ảnh hóa đơn, danh bạ người đi, cài đặt cá nhân, IndexedDB và `localStorage`).
