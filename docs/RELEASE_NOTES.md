## Phiên bản phát hành: E-SMART POS v2.5.4 (Build 15)

Ngày phát hành: 2026-12-24  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Tính năng mới
- Thiết kế lại hoàn toàn trang **Dữ liệu → Sao lưu dữ liệu → Sao lưu** theo phong cách **Apple iOS 28 Flat UI**: thẻ tổng quan tinh gọn với 2 nút chính **Sao lưu / Khôi phục** nổi bật, thanh 4 tác vụ nhanh ưu tiên icon (**Chia sẻ, Thư mục, Đồng bộ, Quản lý**), công tắc gạt kiểu iOS và bộ chọn phân đoạn gọn gàng.
- Thiết kế lại cửa sổ **Dữ liệu → Quản lý sao lưu → Quản lý**: danh sách thẻ bo góc phẳng, hiển thị rõ tên tệp, ngày giờ tạo, dung lượng và trạng thái; bổ sung ô tìm kiếm nhanh khi có nhiều bản lưu, nút **Dọn cũ** và hàng 5 nút icon đồng nhất (**Khôi phục, Xem JSON, Chia sẻ, Tải xuống, Xóa**) kèm xác nhận xóa an toàn.
- Bổ sung nút **Quay lại** (`chevron-left`) phong cách Apple iOS 28 ở góc trên bên trái cửa sổ **Xem JSON**, đồng thời tối ưu không gian hiển thị tên tệp dài trên điện thoại nhỏ.

### Lỗi đã sửa
- Sửa lỗi điều hướng lịch sử (`popstate`) khi quay lại từ popup con (**Xem JSON** → **Quản lý sao lưu**), đảm bảo nhấn nút **Quay lại** hoặc phím Quay lại trên Android luôn trở về đúng màn hình trước đó và giữ nguyên bộ lọc, tab đang mở cùng toàn bộ dữ liệu.
- Sửa trạng thái phản hồi của nút **Chia sẻ** và **Tải xuống** để phản ánh chính xác kết quả thực tế (đang xử lý, thành công, hủy bỏ hoặc lỗi) và hiển thị thông báo trực tiếp ngay bên trong cửa sổ **Quản lý sao lưu**.

### Cải tiến & tối ưu hóa
- Nâng cấp workflow GitHub Actions **Build & Sign E-SMART POS Release APK** hỗ trợ tag chuẩn `vX.X.X` (tương thích ngược `vX.X.X-bN`), tự động kiểm tra chống trùng tag / hạ `versionCode` so với các bản GitHub Releases đã phát hành, đính kèm Artifact và Release Notes đầy đủ.
- Kiểm tra tương thích đầy đủ với Android 6–15+ (`minSdkVersion 22`, `targetSdkVersion 34`), giữ nguyên `android:allowBackup="true"`, `android:windowSoftInputMode="adjustResize"`, cầu nối `AndroidPosBridge`, `FileProvider` và không chứa quyền `READ_CONTACTS`.

### Bảo toàn dữ liệu & chữ ký số
- Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (RSA 4096-bit, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và toàn bộ dữ liệu người dùng (lịch sử hóa đơn, chi tiết và hình ảnh hóa đơn, danh bạ người đi, cài đặt cá nhân, IndexedDB & `localStorage`).
- Có thể cài đặt cập nhật đè trực tiếp lên phiên bản trước mà không mất dữ liệu.
