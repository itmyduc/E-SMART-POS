## Phiên bản phát hành: E-SMART POS v2.5.14 (Build 25)

Ngày phát hành: 2026-12-25  
Mã gói (Application ID / Package Name): `com.esmartpos.app`

### Thay đổi chính trong bản cập nhật
- **Nâng cấp giao diện mục Cài APK tối giản:** Thay thế toàn bộ nhãn chữ bằng hệ thống biểu tượng (icon) 18–20px chuẩn Apple iOS & Material Design 3 (Smartphone xanh dương cho "Đang sử dụng", BadgeCheck xanh lá cho "Phiên bản mới nhất", ShieldCheck xanh lá cho "Bảo mật") kèm tính năng chạm / nhấn giữ để hiển thị tooltip giải nghĩa.
- **Tái thiết kế toàn diện Tab Tổng quan:** Tích hợp Thẻ hồ sơ nhà phát triển chuyên nghiệp (Developer Profile Card), phím tắt tương tác 1 chạm (Gọi điện thoại, Nhắn tin Zalo, Gửi Email, Mở GitHub Repository) cùng 9 nhóm tiện ích hỗ trợ người dùng (Hướng dẫn sử dụng 5 bước, FAQ thường gặp, Hỗ trợ kỹ thuật 24/7, Báo lỗi, Lịch sử cập nhật, Điều khoản và Chính sách).
- **Đồng bộ hệ thống phát hành GitHub Releases:** Tự động đồng bộ và xác minh phiên bản từ kho lưu trữ riêng `itmyduc/E-SMART-POS` qua API proxy bảo mật trên máy chủ, tuyệt đối không đưa `GITHUB_TOKEN` vào APK hay frontend.
- **Bảo toàn dữ liệu & tương thích nâng cấp:** Giữ cố định `applicationId = com.esmartpos.app`, chữ ký Keystore gốc (`RSA 4096-bit`, `SHA256withRSA`, alias `E-SMART-POS`, V1/V2/V3) và `android:allowBackup="true"`, cài đặt cập nhật đè trực tiếp mà **không mất dữ liệu** (lịch sử hóa đơn, hình ảnh, danh bạ người đi, cài đặt cá nhân, IndexedDB và `localStorage`).

