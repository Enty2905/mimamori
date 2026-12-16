# Bạn gần đây

Tính năng dành cho hai tài khoản có vai trò ELDERLY. Vai trò do hệ thống tài khoản cung cấp, không xác minh tuổi hay danh tính ngoài đời. Dùng hai tài khoản thử khác nhau. Không dùng tài khoản giám sát để đóng vai người bạn thứ hai.

## Cách chạy thử

1. Chạy backend với Flyway V16 và bản ứng dụng có màn hình Bạn gần đây. Cả hai thiết bị phải dùng chung backend.
2. Ở Trang chủ, mở Bạn gần đây. Chưa bật tìm kiếm thì ứng dụng không hỏi quyền vị trí. Từ chối quyền trên máy A và kiểm tra vẫn có thể xem bạn cũ.
3. Trên cả hai máy, chọn một sở thích rồi bật tìm bạn trong 1 giờ. Dùng hai máy ở gần nhau. So sánh biệt danh trên từng máy, bấm Cập nhật danh sách hoặc chờ 15 giây. Không dùng thông tin sức khỏe để nhận diện bạn.
4. A gửi lời mời. B có thể từ chối, chặn hoặc đồng ý. Khi B đồng ý, A và B thấy nhau trong danh sách bạn và gửi được một lời chào mỗi chiều trong 24 giờ.
5. A bấm Ẩn ngay. B vẫn là bạn của A. A và B không có quyền xem hồ sơ y tế, lịch thuốc, số điện thoại hoặc vị trí SOS của nhau qua kết bạn.
6. B chặn A. A không còn thấy B hoặc gửi lời chào được. B bỏ chặn không khôi phục quan hệ cũ. Cần bật lại và gửi lời mời mới.
7. Thử mất mạng lúc bấm Ẩn ngay. Cần có phản hồi từ máy chủ mới xác nhận đã ẩn. Kết nối lại, kiểm tra trạng thái và bấm Ẩn ngay nếu cần.

## Dữ liệu và giới hạn

- Ứng dụng lấy một vị trí ở tiền cảnh, làm tròn tọa độ theo ô 0,01 độ trên thiết bị và gửi chỉ số ô, sở thích. Không dùng vị trí SOS. Kích thước ô thay đổi theo vĩ độ. Máy chủ lọc theo khoảng cách giữa tâm ô nên có sai số gần ranh giới.
- Mỗi lần bật có hiệu lực một giờ dù đóng ứng dụng. Máy chủ loại hồ sơ hết hạn ngay khi truy vấn. Tác vụ mỗi phút dọn ô hết hạn. Bấm Ẩn ngay xóa ô khi máy chủ nhận thành công. Biệt danh, sở thích, lời mời và quan hệ đã tạo vẫn được giữ.
- Tối đa 20 gợi ý, ưu tiên cùng sở thích. Danh sách trên màn hình tự tải lại mỗi 15 giây. Đây là tra cứu định kỳ, không gửi thông báo đẩy.
- Biệt danh được tạo từ mã ngẫu nhiên, chỉ dùng để phân biệt trong giao diện. Máy chủ kiểm tra mã đầy đủ. Khoảng cách dựa trên vị trí do thiết bị cung cấp, không bảo đảm người đó đang có mặt tại khu vực.
- Có thể gửi lời chào định sẵn hoặc mở Tin nhắn để trò chuyện riêng sau khi kết bạn.

## Hộp thư (Flyway V17)

1. Sau khi A và B kết bạn, mở Tin nhắn trên thanh điều hướng hoặc bên cạnh biệt danh trong danh sách bạn. Tắt tìm kiếm vẫn nhắn tin được.
2. Liên kết thêm người bảo hộ C với A. Chỉ các liên kết gia đình đã chấp nhận xuất hiện trong nhóm ghim. Gửi tin mới từ B và kiểm tra C vẫn ở trên B. C không đọc được tin giữa A và B.
3. B gửi chữ cho A. A ghi âm tối đa 30 giây, dừng và hủy để kiểm tra B không nhận được. Ghi lại, dừng và gửi. B phát lại bản ghi.
4. Chỉ hiển thị 60 tin gần nhất trong 7 ngày của từng cuộc trò chuyện. Khi đang mở, luồng tin tải lại mỗi 2,5 giây. Hộp thư cập nhật mỗi 4 giây khi ở danh sách. Tin bạn bè không sử dụng kênh cảnh báo gia đình.
5. Với tài khoản thử nghiệm, chặn hoặc hủy kết bạn. Xác nhận cả hai bên không còn truy cập cuộc trò chuyện. Lịch sử của cặp bạn này bị xóa và không phục hồi khi kết bạn lại. Tin gia đình được lưu riêng.

## Gọi video giữa hai người bạn

1. Đăng nhập hai tài khoản đã kết bạn, cùng kết nối đến một tiến trình Spring Boot. Dùng bản native có WebRTC hoặc trình duyệt hỗ trợ WebRTC trên HTTPS hay localhost. Khi thử trên một máy, dùng hai trình duyệt và đặt hai cửa sổ cạnh nhau. Trong Tin nhắn, A chọn bạn B, chạm biểu tượng camera và xác nhận gọi.
2. B kiểm tra mã bạn, thử từ chối rồi gọi lại. Sau khi nhận, chỉ thiết bị đã có quyền và mở được mới tự bật. Khi trình duyệt không hỗ trợ kiểm tra quyền, dùng nút bật thủ công. Thử nhận cuộc gọi với cả hai thiết bị tắt. Bật mic, từ chối quyền camera, kiểm tra mic vẫn hoạt động. Cho phép camera trong cài đặt và bấm Bật camera để thử lại trong cùng cuộc gọi. Nếu webcam đang bận, tắt camera ở cửa sổ kia trước. Thử đưa ứng dụng xuống nền và kiểm tra bên kia thoát cuộc gọi.
3. Thử lại khi B đang bận, khi B không trả lời trong 45 giây và khi quan hệ bạn bè bị thu hồi. Máy chủ kiểm tra quyền mỗi lượt trao đổi. Không gửi lời mời qua thông báo nền.

Máy chủ chỉ giữ trạng thái và mô tả phiên WebRTC tạm thời trong RAM. Khởi động lại máy chủ sẽ ngắt phiên. Không ghi nội dung cuộc gọi hoặc SDP vào nhật ký. Hai thiết bị kết nối trực tiếp nên có thể thấy địa chỉ IP của nhau. Dùng HTTPS cho API. Biến môi trường VIDEO_STUN_URL mặc định là stun:stun.l.google.com:19302. Bản này chưa hỗ trợ chuyển tiếp qua TURN nên một số mạng di động hoặc mạng có tường lửa có thể không kết nối được.
