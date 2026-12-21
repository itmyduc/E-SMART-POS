# Hướng dẫn Sao lưu & Khôi phục Keystore – E-SMART POS

> **BẢO MẬT:** Tuyệt đối **KHÔNG** đưa tệp `android-upload.keystore`, thư mục `keystore-backup/`, tệp `.secrets/android-signing.env` hoặc mật khẩu khóa lên GitHub Repository.

## 1. Thông tin khóa ký số chính thức cố định
- **Tệp Keystore:** `android-upload.keystore`
- **Bản sao lưu:** `keystore-backup/android-upload.keystore.bak` (quyền chỉ đọc `chmod 400`)
- **Định dạng:** `PKCS12` (`PBES2 / AES-256-CBC / hmacWithSHA256`)
- **Thuật toán:** `RSA 2048-bit` (`SHA256withRSA`)
- **Alias cố định:** `esmartpos`
- **Thời hạn:** `10.000 ngày` (`21/12/2026` → `08/05/2054`)
- **Cert SHA-256:** `b397004cb33e0a95d94be58e128e237a3adfc4882cbffce40369576c9cbcc6e3`
- **Cert SHA-1:** `96:EF:6A:BA:29:79:6F:86:58:59:D9:20:3E:6D:A5:3A:CB:A1:CF:0A`
- **Keystore File SHA-256:** `f1a7cd9fcb5dfef14868cc2ac670aaa57df134f4e54b256d2fe07bd17c9328b4`
- **Application ID:** `com.esmartpos.app`

## 2. Cấu hình GitHub Actions Secrets
Vào **GitHub Repository → Settings → Secrets and variables → Actions → New repository secret**, thêm đúng 4 khóa sau:

1. `ANDROID_KEYSTORE_BASE64`: đầu ra chuỗi 1 dòng của lệnh:
   ```bash
   base64 -w 0 android-upload.keystore | tr -d '\n'
   ```
2. `ANDROID_KEYSTORE_PASSWORD`: giá trị `ANDROID_KEYSTORE_PASSWORD` trong tệp `.secrets/android-signing.env`
3. `ANDROID_KEY_ALIAS`: `esmartpos`
4. `ANDROID_KEY_PASSWORD`: giá trị `ANDROID_KEY_PASSWORD` trong tệp `.secrets/android-signing.env`

## 3. Khôi phục Keystore khi đổi máy Build hoặc môi trường mới
1. Chép `android-upload.keystore` từ bản sao lưu an toàn (hoặc từ `keystore-backup/android-upload.keystore.bak`) vào thư mục gốc dự án với tên `android-upload.keystore`.
2. Phân quyền bảo mật:
   ```bash
   chmod 600 android-upload.keystore
   ```
3. Kiểm tra tính toàn vẹn tệp & chứng chỉ trước khi build:
   ```bash
   sha256sum android-upload.keystore
   # Phải khớp: f1a7cd9fcb5dfef14868cc2ac670aaa57df134f4e54b256d2fe07bd17c9328b4

   keytool -list -v -keystore android-upload.keystore -alias esmartpos
   # SHA256 phải khớp: B3:97:00:4C:B3:3E:0A:95:D9:4B:E5:8E:12:8E:23:7A:3A:DF:C4:88:2C:BF:FC:E4:03:69:57:6C:9C:BC:C6:E3
   ```
4. Không chạy lại `scripts/create-keystore.sh` khi đã có khóa cố định này.

## 4. Lưu ý quan trọng về Android Signing Key Rotation / Cập nhật đè
- Android **không cho phép cài đè trực tiếp** lên ứng dụng đã cài nếu chứng chỉ ký APK mới khác chứng chỉ APK cũ.
- Cơ chế **Android Signing Key Rotation (Proof of Rotation / `apksigner rotate --lineage`)** yêu cầu **phải có khóa riêng tư (private key) của Keystore cũ** để ký xác nhận chuỗi chuyển đổi (`lineage`).
- Nếu không còn giữ Keystore cũ, không thể tạo Proof of Rotation. Trong trường hợp đó, cần thông báo rõ ràng trước khi phát hành và hướng dẫn người dùng **sao lưu toàn bộ dữ liệu trong ứng dụng** (lịch sử hóa đơn, ảnh sao lưu, cấu hình) trước khi thực hiện chuyển đổi khóa.
- Kể từ khi người dùng cài bản ký bằng `android-upload.keystore` cố định này (`b397004c...`), mọi phiên bản tăng `versionCode` tiếp theo dùng chung khóa sẽ **cập nhật đè trực tiếp mà không mất dữ liệu**.
