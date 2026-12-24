# MathScan
Ứng dụng scan tài liệu chạy hoàn toàn trên máy, không gửi ảnh đi đâu.

## Chạy trên máy tính
`python -m http.server 8000`, mở http://localhost:8000

## Triển khai GitHub Pages
1. Giải nén, tạo repo mới, tải toàn bộ nội dung thư mục MathScan lên (index.html nằm ở gốc).
2. Settings > Pages > Deploy from a branch > main > Save.
3. Mở địa chỉ https được cấp. Camera chỉ chạy trên HTTPS hoặc localhost.

## Cài lên điện thoại
- iPhone: mở bằng Safari > Chia sẻ > Thêm vào MH chính.
- Android: mở bằng Chrome > menu > Cài đặt ứng dụng.
- Lần đầu cần mạng và nên đợi tải xong (khoảng 10 MB) trước khi dùng offline.

## Sử dụng
1. **Scan**: chụp bằng camera, bật Tự chụp nếu muốn. **Chọn ảnh**: lấy ảnh có sẵn.
2. Kéo 4 góc, chọn chế độ màu, bấm Chấp nhận hoặc Chụp lại. Phiếu trắc nghiệm nên dùng Màu gốc.
3. Kéo biểu tượng ⠿ hoặc bấm ◀ ▶ để đổi thứ tự. Chạm ảnh để sửa, bấm Xem để phóng to.
4. **Xuất file**: chọn khổ giấy, chất lượng, rồi PDF, JPG hoặc PNG. Đánh dấu trang để chỉ xuất ảnh các trang đó.
5. Menu ⋯: quản lý dự án, độ nhạy, thời gian giữ yên, lưu ảnh không nén.

Bàn gần trắng như giấy thì khó bắt góc: lót nền sẫm màu hoặc kéo góc bằng tay.
Trình duyệt có thể xóa dữ liệu khi máy thiếu dung lượng, nên xuất PDF sau mỗi buổi scan.

## Cấu trúc
js/app.js (giao diện), js/camera, js/image, js/pdf, js/storage, js/vendor (OpenCV.js 4.10).
Sửa mã xong phải đổi tên cache trong sw.js.

## Đã thử / chưa thử
Đã thử trên Chromium giả lập bằng ảnh và video tự tạo. Chưa thử iPhone, Android, giấy thật.
Kết quả chi tiết xem TESTING.md.
