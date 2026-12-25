export interface ChangelogEntry {
  versionName: string;
  buildNumber: number;
  releaseDate: string; // YYYY-MM-DD
  title: string;
  highlights: string[];
  packageId?: string;
}

export const CURRENT_APP_VERSION_NAME = '2.5.19';
export const CURRENT_APP_BUILD_NUMBER = 30;

export const BUNDLED_CHANGELOG: ChangelogEntry[] = [
  {
    versionName: '2.5.19',
    buildNumber: 30,
    releaseDate: '2026-12-25',
    title: 'Sửa liên kết thư mục hệ thống Android SAF, tối ưu bảng Sẵn sàng cài đặt & đồng bộ v2.5.19',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Khắc phục toàn diện lỗi chưa liên kết thư mục hệ thống trên Android 13–16 và Xiaomi HyperOS bằng Storage Access Framework (ACTION_OPEN_DOCUMENT_TREE + takePersistableUriPermission) kèm kiểm tra tạo/đọc/ghi/xóa tệp thật.',
      'Đồng bộ tức thì trạng thái liên kết thư mục giữa Android Native và WebView ngay sau khi chọn thư mục hoặc quay lại ứng dụng (không cần tải lại, không hỏi cấp quyền lặp lại, giữ nguyên liên kết cũ khi hủy chọn).',
      'Nâng cấp giao diện quản lý thư mục sao lưu theo 3 trạng thái rõ ràng (Đã liên kết / Chưa liên kết / Mất quyền truy cập) với các nút Cấp quyền đọc/ghi, Chọn thư mục lưu trữ, Kiểm tra quyền, Cấp lại quyền và Thay đổi thư mục.',
      'Thay thế hai nhãn chữ trong bảng Sẵn sàng cài đặt APK bằng hai icon trực quan (FileCheck2 & ShieldCheck) có màu sắc phân biệt, tooltip và nhãn hỗ trợ tiếp cận.',
      'Đóng gói đồng bộ WebAPK (PWA) cùng tài nguyên và cấu hình dự án Android lên v2.5.19 (Build 30), giữ nguyên mã gói com.esmartpos.app, GitHub Releases (itmyduc/E-SMART-POS) và toàn bộ dữ liệu người dùng.',
    ],
  },
  {
    versionName: '2.5.18',
    buildNumber: 29,
    releaseDate: '2026-12-25',
    title: 'Thiết kế lại nút NEW – LATEST phong cách Modern iOS & đồng bộ WebAPK / Android (v2.5.18)',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại đồng bộ hai badge trạng thái NEW và LATEST trong mục Tải lại và Lịch sử phiên bản theo phong cách Modern iOS tối giản, hỗ trợ đầy đủ chế độ Sáng/Tối và màn hình Android nhỏ từ 320px.',
      'Nút NEW dạng vuông bo góc nhẹ màu cam nổi bật kèm hiệu ứng Pulse & Glow tối ưu GPU (chỉ hiển thị cho phiên bản mới chưa xem và tự động ẩn khi đã xem).',
      'Nút LATEST màu xanh lá ngọc kèm icon dấu tích ✓ với hiệu ứng Fade-in & Scale-in một lần (không nhấp nháy liên tục), tôn trọng tùy chọn Reduce Motion.',
      'Đảm bảo phân tách tuyệt đối NEW và LATEST theo một phiên bản phát hành chính thức duy nhất (không gắn nhầm pre-release/bản cũ, không trùng lặp badge) và đóng gói đồng bộ WebAPK (PWA) cùng dự án Android lên v2.5.18 (Build 29).',
    ],
  },
  {
    versionName: '2.5.17',
    buildNumber: 28,
    releaseDate: '2026-12-25',
    title: 'Tối ưu Lịch sử phiên bản một dòng gọn gàng & đồng bộ WebAPK / Android (v2.5.17)',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Tinh gọn mục Lịch sử phiên bản: ẩn toàn bộ ghi chú dài trên giao diện chính, chỉ hiển thị icon, số phiên bản, ngày phát hành, nhãn NEW / LATEST / trạng thái tải và mũi tên mở rộng.',
      'Giới hạn mặc định tối đa 4 phiên bản mới nhất (mới nhất lên đầu), mỗi phiên bản trên đúng một dòng ngang duy nhất tối ưu cho màn hình Android nhỏ, kèm nút Xem tất cả / Thu gọn khi có hơn 4 phiên bản.',
      'Chạm vào từng phiên bản để mở rộng mượt mà toàn bộ ghi chú phân loại (Tính năng mới, Cải tiến hiệu suất & bảo mật, Các lỗi đã sửa, Nội dung thay đổi) kèm nút Thu gọn rõ ràng bên trong.',
      'Đóng gói đồng bộ WebAPK (PWA) cùng tài nguyên dự án Android lên v2.5.17 (Build 28), giữ nguyên mã gói com.esmartpos.app, kết nối GitHub Releases và toàn bộ dữ liệu người dùng.',
    ],
  },
  {
    versionName: '2.5.16',
    buildNumber: 27,
    releaseDate: '2026-12-25',
    title: 'Thiết kế lại Popup tải/cài APK, đồng bộ nhãn NEW & sắp xếp Lịch sử phiên bản (v2.5.16)',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại hai cửa sổ Popup tải APK từ GitHub Releases và xác nhận cài đặt theo phong cách Glassmorphism hiện đại, gom chung một khung hiển thị duy nhất để tránh chồng lấn và tự động chuyển tiếp mượt mà.',
      'Hoàn thiện nhãn NEW hình vuông có hiệu ứng Pulse & Glow nhẹ đồng bộ hai chiều theo Release ID bền vững (mới, đã xem, đang tải, thành công, lỗi), không tái xuất hiện sau khi khởi động lại.',
      'Thiết kế lại mục Tải lại với đủ 8 trạng thái thực tế, thanh tiến trình tải trực tiếp và các nút Kiểm tra / Tải APK / Cài đặt tối ưu cho màn hình điện thoại Android.',
      'Di chuyển toàn bộ mục Lịch sử phiên bản xuống cuối Tab Cài đặt APK, sắp xếp mới nhất lên đầu, mặc định hiển thị tối đa 4 phiên bản kèm nút Xem tất cả / Thu gọn, hiển thị đầy đủ tiêu đề, tóm tắt, ngày phát hành, dung lượng, trạng thái và chi tiết phân nhóm mở rộng mượt mà.',
      'Giữ toàn bộ bản phát hành đã tải về từ GitHub API (bỏ giới hạn cắt 6 bản) và khắc phục lỗi registerDevSW trong môi trường phát triển tắt HMR.',
      'Đóng gói đồng bộ WebAPK (PWA) cùng tài nguyên dự án Android lên v2.5.16 (Build 27), giữ nguyên mã gói com.esmartpos.app và toàn bộ dữ liệu người dùng.',
    ],
  },
  {
    versionName: '2.5.15',
    buildNumber: 26,
    releaseDate: '2026-12-25',
    title: 'Thiết kế lại khu vực Nhà phát triển & Đồng bộ WebAPK / Android (v2.5.15)',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại toàn diện khu vực Nhà phát triển trong Tab Tổng quan theo phong cách iOS hiện đại: Developer Profile Card thương hiệu Trung Thông, trạng thái Đang hoạt động và phiên bản động từ hệ thống.',
      'Chuẩn hóa danh sách Kênh liên hệ & Thông tin chỉ hiển thị các mục đã cấu hình thực tế (Thông tin nhà phát triển, Website chính thức nếu có, Email hỗ trợ, GitHub Repository và Lịch sử cập nhật phiên bản).',
      'Bổ sung trạng thái đang tải, báo lỗi và nút thử lại trực tiếp ngay trên mục lịch sử cập nhật phiên bản.',
      'Tinh chỉnh đồng bộ giao diện Tab Tổng quan và đồng bộ tài nguyên WebAPK (PWA) cùng dự án Android (Build 26), bảo toàn 100% dữ liệu hóa đơn, danh bạ và cấu hình khi cập nhật đè.',
    ],
  },
  {
    versionName: '2.5.14',
    buildNumber: 25,
    releaseDate: '2026-12-25',
    title: 'Nâng cấp giao diện Tab Tổng quan & Thay thế chữ bằng icon Tab Cài APK (v2.5.14)',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thay thế toàn bộ nhãn chữ trong mục Cài APK bằng icon tối giản 18–20px chuẩn iOS & Material Design 3 (Smartphone xanh dương cho "Đang sử dụng", BadgeCheck xanh lá cho "Phiên bản mới nhất", ShieldCheck xanh lá cho "Bảo mật") kèm tooltip khi chạm / nhấn giữ.',
      'Tái thiết kế toàn diện Tab Tổng quan: Developer Profile Card cao cấp, phím tắt gọi điện, nhắn Zalo, email, GitHub và bộ 9 tiện ích hỗ trợ (Hướng dẫn sử dụng 5 bước, FAQ thường gặp, Hỗ trợ kỹ thuật 24/7, Báo lỗi, Điều khoản và Chính sách).',
      'Đồng bộ hoàn toàn cơ chế GitHub Releases trung gian bảo mật (itmyduc/E-SMART-POS), kiểm tra phiên bản mới và tải APK chính thức.',
      'Bảo toàn 100% dữ liệu lịch sử hóa đơn, danh bạ người đi, cấu hình in nhiệt và an toàn tuyệt đối khi cập nhật đè.',
    ],
  },
  {
    versionName: '2.5.13',
    buildNumber: 24,
    releaseDate: '2026-12-24',
    title: 'Fix toàn diện GitHub Private API trung gian cho Web & APK (v2.5.13)',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Chuẩn hóa kiến trúc kết nối GitHub Releases lấy nguồn trực tiếp từ itmyduc/E-SMART-POS, hỗ trợ cả repository Public và Private, tuyệt đối không đưa GITHUB_TOKEN bí mật vào frontend hay đóng gói trong APK.',
      'Hiển thị rõ các trạng thái đồng bộ GitHub Releases (Đang kết nối, Xác thực thành công, Repository không tồn tại, Không có quyền truy cập, Chưa có Release/Draft, Không tìm thấy APK, Hết hạn mức API), hỗ trợ làm mới cache và chẩn đoán kết nối.',
      'Khắc phục mã trả về quyền cài đặt APK Android (INSTALL_PERMISSION_REQUIRED), chuyển toàn bộ hệ thống sang GitHub Releases không cần máy chủ phụ, đồng bộ WebAPK cùng Android APK lên v2.5.13 (Build 24), giữ nguyên 100% dữ liệu người dùng.',
    ],
  },
  {
    versionName: '2.5.6',
    buildNumber: 17,
    releaseDate: '2026-12-24',
    title: 'Nâng cấp đồng bộ GitHub Releases (Public/Private, ETag, Rate Limit) & WebAPK v2.5.6',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Khắc phục triệt để lỗi đồng bộ GitHub Releases: hỗ trợ chuẩn cả repository Public lẫn Private qua GITHUB_TOKEN bảo mật trên máy chủ, tối ưu ETag / If-None-Match và kiểm soát Rate Limit thông minh.',
      'Bổ sung bộ nhớ đệm lưu phiên bản phát hành gần nhất kèm thời gian đồng bộ, nút Thử lại đồng bộ và công cụ Kiểm tra kết nối GitHub hiển thị hướng dẫn xử lý chi tiết cho từng mã lỗi 401/403/404/429.',
      'Nâng cấp WebAPK (PWA) và Android APK lên cùng phiên bản đồng bộ cao nhất v2.5.6 (Build 17), làm mới bộ nhớ đệm tài nguyên an toàn và bảo toàn 100% hóa đơn, danh bạ và dữ liệu sao lưu.',
    ],
  },
  {
    versionName: '2.5.5',
    buildNumber: 16,
    releaseDate: '2026-12-24',
    title: 'Thu gọn cửa sổ xuất báo cáo PNG / PDF & tối ưu quy trình phát hành',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại cửa sổ xuất báo cáo PNG / PDF hiển thị chính giữa màn hình theo phong cách Apple iOS phẳng, giảm chiều cao và kích thước popup để thao tác nhanh gọn trên điện thoại Android.',
      'Bố trí cân đối hai nút xuất PNG và PDF kèm biểu tượng trực quan, giữ nguyên chất lượng ảnh, định dạng PDF và toàn bộ dữ liệu hóa đơn.',
      'Gỡ bỏ mục sửa lỗi 7.8 khỏi quy trình đóng gói, giữ nguyên cơ chế ký số cố định bằng 4 GitHub Secrets và phát hành tự động qua GitHub Releases.',
      'Giữ cố định mã gói com.esmartpos.app, chữ ký Keystore gốc và bảo toàn toàn bộ lịch sử hóa đơn, danh bạ người đi, ảnh và sao lưu.',
    ],
  },
  {
    versionName: '2.5.4',
    buildNumber: 15,
    releaseDate: '2026-12-24',
    title: 'Thiết kế lại trang Sao lưu & Quản lý sao lưu iOS 28, bổ sung nút Quay lại Xem JSON',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại trang Dữ liệu → Sao lưu dữ liệu → Sao lưu theo phong cách Apple iOS 28 Flat UI với 2 nút chính Sao lưu / Khôi phục nổi bật, thanh tác vụ nhanh dạng icon đồng đều và công tắc gạt kiểu iOS.',
      'Thiết kế lại cửa sổ Quản lý sao lưu (Dữ liệu → Quản lý sao lưu → Quản lý) gọn gàng với thẻ danh sách phẳng, ô tìm kiếm nhanh, nút Dọn cũ và 5 nút icon thao tác đồng nhất kèm xác nhận xóa an toàn.',
      'Bổ sung nút Quay lại (chevron-left) ở góc trên bên trái cửa sổ Xem JSON và sửa lỗi điều hướng lịch sử khi quay về từ popup con trên cả trình duyệt lẫn APK Android.',
      'Nâng cấp quy trình GitHub Actions hỗ trợ phát hành tự động theo tag vX.X.X, kiểm tra versionCode an toàn và giữ cố định chữ ký Keystore gốc cùng toàn bộ dữ liệu người dùng.',
    ],
  },
  {
    versionName: '2.5.3',
    buildNumber: 14,
    releaseDate: '2026-12-24',
    title: 'Kiểm tra nâng cấp an toàn, đồng bộ Manifest bàn phím & cấu hình phát hành',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Bảo toàn android:windowSoftInputMode="adjustResize" khi đồng bộ AndroidManifest.xml để cửa sổ Popup nhập liệu không bị che khuất bởi bàn phím ảo.',
      'Kiểm tra toàn diện khả năng tương thích nâng cấp: giữ cố định mã gói com.esmartpos.app, IndexedDB schema v1, localStorage và quyền lưu trữ Android 6–15+.',
      'Cập nhật versionCode 14 (2.5.3) và đồng bộ quy trình đóng gói, ký số V1/V2/V3 chuẩn hóa trên GitHub Actions.',
    ],
  },
  {
    versionName: '2.5.2',
    buildNumber: 13,
    releaseDate: '2026-12-23',
    title: 'Nâng cấp Popup iOS hiện đại, Danh bạ người đi & Quay lại xem trước',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại toàn bộ cửa sổ Popup căn giữa phong cách Apple iOS Flat UI cho mục Sao lưu → Quản lý và Thông tin & Hỗ trợ (tự động điều chỉnh khi bật bàn phím Android).',
      'Thiết kế lại trang Danh bạ người đi dạng Popup/Modal căn giữa màn hình, hỗ trợ tìm kiếm theo tên, nút thêm (+), sửa/xóa bằng icon và chọn nhanh trực tiếp.',
      'Sắp xếp lại khu vực Người đi trong từng thẻ Lịch sử hóa đơn với ô nhập trực tiếp, gợi ý nhanh và nút mở Danh bạ ngay bên cạnh.',
      'Bổ sung nút Quay lại (<) bo tròn ở góc trên bên trái giao diện Xem trước hóa đơn, quay về đúng màn hình trước và giữ nguyên dữ liệu đã nhập.',
      'Giữ cố định mã gói com.esmartpos.app và bảo toàn toàn bộ dữ liệu người dùng khi cập nhật.',
    ],
  },
  {
    versionName: '2.5.1',
    buildNumber: 12,
    releaseDate: '2026-12-23',
    title: 'Nâng cấp Danh bạ người đi trong Lịch sử hóa đơn → Biểu đồ cột',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Bổ sung tính năng Danh bạ người đi ngay trong mục Lịch sử hóa đơn → Biểu đồ cột với nút biểu tượng gọn nhẹ theo phong cách Apple iOS 28.',
      'Cho phép thêm nhanh, tìm kiếm, chỉnh sửa đổi tên, ghi chú và xóa tên người đi bằng hộp thoại hiện đại (tuyệt đối không xóa dữ liệu hóa đơn cũ).',
      'Hỗ trợ gán hoặc chọn nhanh tên người đi trực tiếp cho từng hóa đơn, tự động đồng bộ tên khi cập nhật danh bạ và lọc biểu đồ/lịch sử theo từng người đi.',
      'Lưu trữ danh bạ người đi lâu dài và tích hợp đồng bộ vào hệ thống Sao lưu/Khôi phục JSON (giữ nguyên toàn bộ lịch sử hóa đơn và cấu hình khi cập nhật đè).',
    ],
  },
  {
    versionName: '2.5.0',
    buildNumber: 11,
    releaseDate: '2026-12-22',
    title: 'Sửa triệt để tải sao lưu, chia sẻ hóa đơn APK & Lịch sử cập nhật',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Tích hợp cầu nối Android gốc (AndroidPosBridge) cùng FileProvider và MediaStore tương thích Android 6–15+.',
      'Khắc phục triệt để lỗi không tải được tệp sao lưu JSON và ảnh hóa đơn trong mục Sao lưu → Lịch sử sao lưu trên APK Android (lưu trực tiếp vào Download/E-SMART_POS/Backup và Pictures/E-SMART_POS).',
      'Khắc phục lỗi chia sẻ hóa đơn qua Zalo, Mail và trình chia sẻ Android bằng content:// URI an toàn kèm FLAG_GRANT_READ_URI_PERMISSION.',
      'Nâng cấp hệ thống Lịch sử cập nhật phiên bản: tự động tải mới khi mở, gộp lịch sử không ghi đè dữ liệu cũ, có trạng thái tải, báo lỗi và nút Thử tải lại.',
      'Sửa lỗi đọc tệp khôi phục JSON trên Android WebView và lỗi kiểm tra trạng thái khi xuất báo cáo PNG/PDF.',
    ],
  },
  {
    versionName: '2.4.0',
    buildNumber: 10,
    releaseDate: '2026-12-21',
    title: 'Chuẩn hóa thuật ngữ Km vận doanh & gỡ bỏ quyền danh bạ',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Xóa hoàn toàn chức năng và quyền đọc danh bạ điện thoại (READ_CONTACTS), giữ nguyên nhập tên người đi thủ công và toàn bộ lịch sử hóa đơn.',
      'Đổi tên hiển thị "Kilomet vận doanh" thành "Km vận doanh" đồng bộ trên toàn bộ ứng dụng (báo cáo, biểu đồ, thống kê, bộ lọc).',
      'Tối ưu giao diện cho điện thoại Android, chuẩn hóa các tab điều hướng và kích thước nút bấm một tay.',
      'Giữ cố định mã gói com.esmartpos.app và bảo toàn dữ liệu người dùng khi cập nhật đè.',
    ],
  },
  {
    versionName: '2.3.2',
    buildNumber: 9,
    releaseDate: '2026-12-20',
    title: 'Cập nhật liên kết phát hành Production & chuẩn ký V1/V2/V3',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Cập nhật liên kết tải APK chính thức sang HTTPS Production, loại bỏ hoàn toàn liên kết localhost.',
      'Đóng gói bản cập nhật mới ký chuẩn V1/V2/V3 hỗ trợ cài đè trực tiếp không xung đột và không mất dữ liệu.',
    ],
  },
  {
    versionName: '2.3.1',
    buildNumber: 8,
    releaseDate: '2026-12-19',
    title: 'Thu gọn mục mã nguồn đóng gói & ổn định PWA offline',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Bổ sung chế độ Ẩn/Hiện mặc định thu gọn theo phong cách Apple Design cho mục Mã nguồn đóng gói & Ký số lại APK.',
      'Khắc phục lỗi khởi chạy PWA Service Worker trong chế độ tắt HMR, đảm bảo ứng dụng vận hành ổn định.',
      'Đóng gói bản cập nhật mới tương thích cài đè trực tiếp từ bản 2.3.0 (Build 7).',
    ],
  },
  {
    versionName: '2.3.0',
    buildNumber: 7,
    releaseDate: '2026-12-18',
    title: 'Hệ thống Điều khoản dịch vụ & Thông báo miễn phí chính thức',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Bổ sung hệ thống Điều khoản dịch vụ chính thức và Thông báo dịch vụ miễn phí – phi lợi nhuận ngay khi khởi chạy ứng dụng.',
      'Lưu trạng thái xác nhận điều khoản theo phiên bản, bảo toàn toàn bộ lịch sử hóa đơn, cấu hình và dữ liệu sao lưu hiện có.',
      'Chuẩn hóa quy trình đóng gói & ký số cho gói com.esmartpos.app để nâng cấp đè an toàn không mất dữ liệu.',
    ],
  },
  {
    versionName: '2.2.0',
    buildNumber: 6,
    releaseDate: '2026-12-15',
    title: 'Thiết kế Apple iOS 28 / Liquid Glass & thư mục E-SMART_POS',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Thiết kế lại hệ thống biểu tượng tối giản phong cách Apple iOS hỗ trợ Light & Dark Mode.',
      'Chuẩn hóa logo thương hiệu E-SMART POS trên ứng dụng, màn hình khởi động và biểu tượng cài đặt Android.',
      'Đồng bộ thư mục lưu trữ mới E-SMART_POS nhưng vẫn đọc và bảo toàn dữ liệu cũ trong XanhSM_POS.',
      'Giữ nguyên màu gốc logo V XANH SM khi xem trước, tối ưu đơn sắc 1-bit khi in nhiệt K57/K80 và đồng bộ nhận diện khi chia sẻ hóa đơn.',
    ],
  },
  {
    versionName: '2.1.0',
    buildNumber: 5,
    releaseDate: '2026-12-10',
    title: 'Tối ưu giao diện tiếng Việt & phản hồi trạng thái kết nối',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Tối ưu ngôn ngữ tiếng Việt ngắn gọn, dễ đọc theo phong cách Apple iOS.',
      'Đồng bộ icon Lucide, chấm trạng thái kết nối trực tiếp kèm chú thích khi chạm.',
      'Cải thiện hiển thị responsive, tránh tràn chữ trên điện thoại màn hình nhỏ.',
      'Đóng gói, căn chỉnh zipalign và ký số V1/V2/V3 hợp lệ.',
    ],
  },
  {
    versionName: '2.0.0',
    buildNumber: 4,
    releaseDate: '2026-12-05',
    title: 'Chuẩn hóa thương hiệu E-SMART POS',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Chuẩn hóa nhận diện thương hiệu E-SMART POS và mã gói com.esmartpos.app.',
      'Thiết kế lại trang Thông tin nhà phát triển hỗ trợ Dark Mode tự động.',
    ],
  },
  {
    versionName: '1.2',
    buildNumber: 3,
    releaseDate: '2026-11-28',
    title: 'Phiên bản nền tảng K57/K80 & Sao lưu JSON',
    packageId: 'com.esmartpos.app',
    highlights: [
      'Tối ưu dashboard phân tích doanh thu và sao lưu/khôi phục JSON.',
      'Hỗ trợ in nhiệt K57/K80 qua RawBT, Bluetooth và xuất ảnh PNG.',
    ],
  },
];
