# Kiểm thử chăm sóc gia đình

## Môi trường

- Chạy backend có Flyway V14. Máy chủ và MySQL dùng UTC. Báo cáo dùng múi giờ hồ sơ người cao tuổi.
- Dùng cùng một backend cho cả hai thiết bị. Kênh SSE hiện lưu danh sách kết nối trong tiến trình. Nếu triển khai nhiều bản sao cần thêm cơ chế phát sự kiện giữa các tiến trình.
- Bật `MIMAMORI_PUSH_ENABLED=true` ở backend và cấp Application Default Credentials có quyền gửi FCM cho đúng dự án Firebase. Có thể đặt `GOOGLE_APPLICATION_CREDENTIALS` trỏ tới tệp riêng ngoài kho mã. Không đưa khóa vào app.
- Cài bản Expo development build mới có expo-location, expo-audio và Firebase. Cấp quyền nhận thông báo trên hai máy. Với iOS cần cấu hình APNs. Kiểm tra riêng khi màn hình khóa. Trạng thái kết nối trên trang chủ chỉ phản ánh SSE.
- Dùng dữ liệu giả. Tạo tài khoản người cao tuổi A và giám sát B. Tạo thêm giám sát C để kiểm tra quyền. Chỉ chấp nhận liên kết A và B trong lần thử đầu.

## Kịch bản

1. Mở trang chủ trên hai máy. A điểm danh. B thấy cập nhật mà không cần kéo làm mới. Khóa B rồi xác nhận một cữ thuốc từ A. Kiểm tra thông báo chung và dữ liệu sau khi mở lại. Mất mạng lúc xác nhận phải giữ hàng đợi. Chỉ cập nhật B sau khi máy chủ nhận xác nhận.
2. Gửi SOS từ A, từ chối vị trí. B vẫn nhận cảnh báo. Để hơn 60 giây, kiểm tra có một yêu cầu nhắc lại cho B. Máy chủ quét mỗi 10 giây, thời gian nhận còn phụ thuộc hàng đợi và nhà cung cấp. Khi B nhận gọi, A thấy trạng thái. Nhận gọi trước 60 giây phải chặn nhắc lại.
3. Chấp nhận thêm C. Gửi SOS mới, chọn chia sẻ và xác nhận gửi vị trí sau khi máy chủ ghi nhận SOS. B và C xem vị trí trong Cảnh báo. Khi mở Google Maps tọa độ được chuyển tới Google. Đánh dấu đã liên lạc, xác minh liên kết bản đồ biến mất. Vị trí hết quyền đọc sau tối đa một giờ.
4. B ghi lời nhắn 5 giây, hủy. A không nhận được. Ghi lần nữa, dừng và gửi. A nghe rồi trả lời. C không xem được cuộc trò chuyện A–B. Thử từ chối quyền mic, khóa máy khi ghi, gửi lại khi mất mạng. Hủy liên kết A–B sẽ xóa các bản ghi giữa hai tài khoản. Hộp thư hiện 10 tin gần nhất trong 7 ngày.
5. Kiểm tra báo cáo 7 ngày trên B với 3 ngày điểm danh. Giao diện báo thiếu mẫu. Thử tiếp với 25 ngày trước có một ngày đáng chú ý và 7 ngày gần nhất có 5 ngày đáng chú ý. Giao diện phải nêu mức tăng và cả hai số liệu. Lặp lại với ngày chủ động bỏ qua cữ thuốc. Ngày thiếu dữ liệu không được coi là đã bỏ thuốc.
6. Lặp lại bằng tiếng Nhật, phóng to chữ, kiểm tra nút SOS và nút hủy ghi âm không bị che.

## Cách diễn giải báo cáo

Mỗi tín hiệu được tính riêng theo ngày. Mô hình Beta–Binomial dùng phân phối tiên nghiệm Beta(1,1) và 28 ngày liền trước tuần báo cáo. Cần ít nhất 10 ngày có dữ liệu nền và 4 ngày trong tuần. Cảnh báo xu hướng khi có ít nhất hai ngày đáng chú ý và xác suất dự báo có số ngày bằng hoặc cao hơn quan sát dưới 5%. Đây là ngưỡng sản phẩm dùng để gợi ý hỏi thăm. Báo cáo không tự kích hoạt SOS. Không gửi âm thanh, tọa độ hay lịch sử sức khỏe sang Groq để tính kết quả.
