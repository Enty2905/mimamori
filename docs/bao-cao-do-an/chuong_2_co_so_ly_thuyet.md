# CHƯƠNG 2: CƠ SỞ LÝ THUYẾT

Chương này trình bày nền tảng lý thuyết, công nghệ và các mô hình toán – tin học làm cơ sở thiết kế và hiện thực toàn bộ hệ thống **Mimamori AI**, trải dài từ tầng giao diện di động đa nền tảng hướng trợ năng, kiến trúc máy chủ dịch vụ hướng miền nghiệp vụ, công nghệ xử lý tiếng nói và đa phương thức, đến mô hình ngôn ngữ lớn lượng tử hóa, truy xuất tăng cường tri thức (RAG) và lý thuyết phòng vệ an toàn AI y khoa.

---

## 2.1. Công nghệ phát triển ứng dụng di động đa nền tảng và Trợ năng

### 2.1.1. React Native `0.88.1`, Expo SDK `58` và Trình biên dịch React

Để đáp ứng đồng thời hai hệ điều hành di động phổ biến là **Android** và **iOS** từ một cơ sở mã nguồn TypeScript thống nhất (`typescript ~6.0.3`), đề tài lựa chọn **React Native `0.88.1`** kết hợp **Expo SDK `58.0.0`** và **React `19.3.0`**. Trong cấu hình `app/app.config.ts`, hệ thống kích hoạt hai cờ tối ưu hiện đại:

- **Kiến trúc Worklet và Reanimated (`react-native-reanimated 4.7.1`, `react-native-worklets 0.13.0`):** Cho phép chuyển các phép tính hoạt ảnh (như nhịp sóng âm lượng giọng nói hoặc vòng sáng xung quanh biểu tượng trợ lý) sang luồng UI bản địa mà không nghẽn cầu nối JavaScript.
- **React Compiler (`experiments.reactCompiler: true`) & Typed Routes (`experiments.typedRoutes: true`):** Tự động ghi nhớ (*memoization*) các cây thành phần giao diện và kiểm tra an toàn kiểu đường dẫn ngay tại thời điểm biên dịch.
- **Expo Router (`~58.0.30`) kết hợp điều hướng trạng thái trong màn hình chính (`app/index.tsx`):** Tổ chức ranh giới bảo mật sạch giữa trạng thái chưa xác thực (`AuthScreen`) và hai cây tab riêng biệt theo vai trò người dùng (`ELDERLY` gồm 5 tab, `CAREGIVER` gồm 4 tab), tránh rò rỉ màn hình giữa hai vai trò khi chuyển đổi tài khoản.
- **Native Capabilities với Graceful Fallback (`requireOptionalNativeModule`):** Với `expo-dev-client` (`~58.0.18`), ứng dụng có thể biên dịch bản *Development Build* chứa đầy đủ module bản địa như `expo-speech-recognition` và `@react-native-firebase/{app,messaging,crashlytics}`, đồng thời kiểm tra tồn tại module qua `requireOptionalNativeModule` để tránh văng lỗi (*crash*) khi chạy thử nhanh trên Expo Go.

### 2.1.2. Quản lý trạng thái bất đồng bộ với Zustand và Lưu trữ bảo mật

Thay vì sử dụng Redux với lượng mã khuôn mẫu lớn hoặc chỉ dùng React Context dễ gây re-render dây chuyền toàn cây giao diện, đề tài sử dụng **Zustand `5.0.15`** để quản lý các vùng trạng thái dùng chung:

- **`useAuthStore`:** Giữ thông tin phiên đăng nhập (`user`, `token`, `isAuthenticated`, `isLoading`, `error`), đồng bộ hai chiều với tầng lưu trữ bảo mật.
- **`useAccessibilityStore`:** Lưu giữ mức phóng đại cỡ chữ (`fontScale`) và trạng thái chế độ ban đêm riêng của người giám sát (`caregiverDarkMode`), đi kèm hàm tính kích thước co giãn tuyến tính theo nguyên lý làm tròn nguyên:
  $$\text{fs}(s) = \text{round}(s \times \alpha_{\text{font}}), \qquad \alpha_{\text{font}} \in \{0.90,\ 1.00,\ 1.15,\ 1.30\}$$
- **`useCareRoutineStore` & `useCaregiverStore`:** Tách bạch trạng thái sinh hoạt trong ngày của người cao tuổi (`todayMeds`, `todayRoutine`, `mutedReminderKeys`, `clockHHmm`) khỏi trạng thái chọn người thân đang theo dõi của người giám sát (`selectedElderlyId`, `selectedElderlyName`).

Đối với lưu trữ mã thông báo phiên (`mimamori_jwt_token`) và tùy chọn trợ năng trên thiết bị, `client.ts` và `useAccessibilityStore.ts` áp dụng lớp trừu tượng hóa đa nền tảng: trên **Android/iOS** dùng **`expo-secure-store`** (mã hóa bằng Android Keystore / iOS Keychain), còn trên **Web** sử dụng `localStorage` kèm bộ nhớ đệm trên RAM (`cachedToken`) để tránh truy vấn I/O lặp lại trước mỗi HTTP request.

### 2.1.3. Đồ họa Vector SVG (`react-native-svg`) và Hoạt ảnh Sóng động

Để giúp người cao tuổi hiểu ngay lượng nước đã uống mà không cần đọc nhiều con số phần trăm khô khan, đồ án ứng dụng **SVG (Scalable Vector Graphics)** thông qua thư viện `react-native-svg 15.16.0` trong component `WaterFillCircle`:

- Sử dụng thẻ `<ClipPath>` hình tròn bán kính $r = \frac{S}{2} - 4$ để cắt gọn các lớp nước tràn bên trong thành bình tròn sắc nét.
- Mực nước $y_{\text{level}}$ được ánh xạ tuyến tính từ tỷ lệ phần trăm hoàn thành $p \in [0, 100]$ sang tọa độ tung độ SVG từ đáy lên đỉnh:
  $$y_{\text{level}}(p) = S \cdot \left(1 - \frac{p}{100}\right)$$
- Hai lớp sóng trước – sau được vẽ bằng đường cong **Cubic Bézier** (`C x1 y1, x2 y2, x y`) với biên độ dao động $A = 4.5\text{ px}$ khi $0 < p < 100$ (và phẳng $A = 0$ khi cạn $0\%$ hoặc đầy $100\%$), kết hợp gradient tuyến tính `<LinearGradient>` ba điểm màu đại dương (`#38BDF8 -> #0EA5E9 -> #0369A1`) và quy tắc **đảo tương phản chữ động** (khi mực nước dâng qua ngưỡng $p \ge 56\%$, chữ đè trên mặt nước tự động đổi từ xanh đậm `#075985` sang trắng viền bóng `#FFFFFF` để đảm bảo khả năng đọc).

### 2.1.4. Cơ sở lý thuyết Trợ năng cho Người cao tuổi (*Gerontechnology UX*)

Thiết kế giao diện của Mimamori tuân theo các nguyên tắc thiết kế hướng người lớn tuổi và nguyên tắc phân tách ngữ cảnh sử dụng (*Dual-Persona Visual Ergonomics*):

1. **Nguyên lý vùng chạm tối thiểu (*Fitts's Law & Motor Accessibility*):** Người cao tuổi thường bị run tay hoặc giảm độ chính xác đầu ngón tay; do đó toàn bộ nút chính (`PrimaryButton`, `SOSButton`, nút xác nhận nhắc nhở, thẻ chọn điểm danh 4 bước) có chiều cao tối thiểu từ **`46 dp` đến `68 dp`**, khoảng cách lề rộng rãi tránh chạm nhầm.
2. **Hệ màu Light Eldora ấm dịu cho người cao tuổi:** Nền kem giấy ấm (`#F8F5EF`) thay cho trắng tinh (`#FFFFFF`) nhằm giảm độ chói ánh sáng xanh lên thủy tinh thể lão hóa, kết hợp chữ xanh rêu đậm (`#26332D`) cho độ tương phản cao, sắc xanh lá xô thơm (`#456B58`) tạo cảm giác thư thái và sắc đỏ cảnh báo chuẩn mực (`#B83232`) chỉ dùng cho `SOS` hoặc lỗi nghiêm trọng. Không áp dụng chế độ tối lên không gian người cao tuổi để tránh hiện tượng nhòe nét chữ sáng trên nền đen (*halation*) đối với người bị viễn thị hoặc đục thủy tinh thể.
3. **Minimalist Monochrome Dark Mode dành riêng cho người giám sát trẻ tuổi:** Ở chiều ngược lại, người giám sát thường kiểm tra lịch thuốc và cảnh báo vào buổi tối hoặc ban đêm. Mimamori cung cấp bảng màu `darkColors` nền xám than sâu (`#0B0B0D` / `#141417`) đi cùng điểm nhấn cảnh báo bão hòa cao (`#FF6B6B` cho `dangerText`, `#FBBF24` cho `warningText`, `#4ADE80` cho `successText`) giúp nhận diện trạng thái bất thường ngay trong một ánh nhìn mà không gây mỏi mắt.

---

## 2.2. Kiến trúc Backend Java 21, Spring Boot 4.1 và Cơ sở dữ liệu

### 2.2.1. Kiến trúc phân tầng và Spring Boot `4.1.0` trên Java `21`

Máy chủ trung tâm (`backend/`) được xây dựng trên nền **Java `21` LTS** và **Spring Boot `4.1.0`**, áp dụng mô hình phân tầng theo từng miền nghiệp vụ (*Feature-Packaged Layered Architecture*):

- **Tầng Trình diễn (`Controller` + `@RestControllerAdvice`):** Tiếp nhận HTTP/JSON hoặc `multipart/form-data`, xác thực ràng buộc đầu vào bằng **Jakarta Validation** (`@Valid`, `@NotBlank`, `@Email`, `@Size`, `@NotEmpty`) và chuẩn hóa mọi đầu ra (kể cả lỗi) qua cấu trúc bao gói đồng nhất `ApiResponse<T> = { success, message, data, timestamp }`.
- **Tầng Nghiệp vụ (`Service`):** Thực thi toàn bộ quy tắc miền (tính toán lượng nước ml/L, đối chiếu lịch thuốc trễ 1h/2h, phân loại mức độ điểm danh bất thường, định tuyến chuỗi fallback AI, bảo mật sở hữu dữ liệu theo liên kết gia đình).
- **Tầng Truy cập Dữ liệu (`Spring Data JPA / Hibernate`):** Ánh xạ thực thể quan hệ sang MySQL `8.4`, sử dụng cấu hình an toàn sản xuất **`spring.jpa.hibernate.ddl-auto=validate`** để đảm bảo Hibernate chỉ kiểm tra tính tương thích mà tuyệt đối không tự động sửa đổi cấu trúc bảng.

### 2.2.2. Quản lý tiến hóa lược đồ bất biến với Flyway (`V1`–`V5`)

Thay vì đồng bộ bảng tự động thiếu kiểm soát, toàn bộ lược đồ cơ sở dữ liệu được quản lý phiên bản tuần tự bằng **Flyway (`spring-boot-starter-flyway` + `flyway-mysql`)** với mã hóa `utf8mb4_unicode_ci` hỗ trợ đầy đủ tiếng Việt có dấu và biểu tượng:

- Mỗi tệp migration (`V1__init_schema.sql` -> `V5__chat_message_image.sql`) mang dấu vân tay băm (*checksum*) bất biến trong bảng `flyway_schema_history`.
- Khi cần mở rộng tính năng (ví dụ bổ sung theo dõi nước theo mililít ở `V4` hay lưu ảnh thuốc `MEDIUMTEXT` ở `V5`), hệ thống chỉ bổ sung cột và chuyển đổi dữ liệu cũ theo phương thức tiến lên (*forward-only migration*), bảo toàn toàn bộ lịch sử bệnh nhân.

### 2.2.3. Bảo mật Stateless: JWT `HMAC-SHA256`, Timing-Safe Verify và `BCrypt`

Hệ thống áp dụng xác thực phi trạng thái (`SessionCreationPolicy.STATELESS`) qua **JSON Web Token (JWT)**:

1. **Cấu trúc và thuật toán ký (`JwtService.java`):** Thay vì phụ thuộc thư viện bên thứ ba có khả năng không tương thích phiên bản Spring Boot 4, `JwtService` triển khai trực tiếp chuẩn RFC 7519 bằng `javax.crypto.Mac` với thuật toán **`HmacSHA256`** (`HS256`):
   $$\text{Token} = \text{Base64URL}(\text{Header}) \parallel \text{"."} \parallel \text{Base64URL}(\text{Payload}) \parallel \text{"."} \parallel \text{Base64URL}\big(\text{HMAC}_{\text{SHA256}}(K_{\text{secret}},\ \text{Content})\big)$$
   Trong đó phần `Payload` chứa các trường chuẩn và tùy biến nghiệp vụ: `sub` (username), `userId`, `role` (`ELDERLY` hoặc `CAREGIVER`), `iat` (thời điểm phát hành), và `exp` (mặc định `86.400.000 ms = 24 giờ`).
2. **Kiểm tra chữ ký hằng thời gian (*Constant-Time Comparison*):** Ở bước xác thực chữ ký, hệ thống sử dụng **`MessageDigest.isEqual(byte[], byte[])`** thay vì `String.equals()`, loại bỏ nguy cơ tấn công dò từng byte chữ ký qua sai khác thời gian xử lý (*Timing Side-Channel Attack*).
3. **Băm mật khẩu một chiều `BCryptPasswordEncoder`:** Mật khẩu người dùng không bao giờ được lưu dưới dạng nguyên bản hay mã hóa có thể giải ngược; `BCrypt` tự động sinh muối ngẫu nhiên (*salt*) cho từng bản ghi và thực hiện hàm dẫn xuất khóa tốn chi phí tính toán. Đặc tính toán học **"không thể giải ngược `password_hash` để khôi phục mật khẩu gốc"** này vừa bảo vệ bảng `users`, vừa là căn cứ lý thuyết kỹ thuật cho chính sách từ chối/giải thích an toàn ở kịch bản kiểm thử `ph-pr-002` trong `ai-service/`.

### 2.2.4. Bộ lập lịch tự động và Bộ nhớ đệm

Máy chủ kích hoạt `@EnableScheduling` để chạy tác tử nền `CareAgentService` định kỳ mỗi **15 phút** (`fixedRate = 900000` ms) theo vòng lặp **Quan sát -> Phân tích -> Quyết định -> Hành động (*Observe–Analyze–Decide–Act*)**. Ngoài ra, hạ tầng Docker Compose cấu hình sẵn **Redis `8.8`** (`:6379`, kèm `spring-boot-starter-data-redis`) và **Quartz Job Store (`memory`)** tạo nền tảng mở rộng hàng đợi tác vụ và lưu đệm phiên cho các giai đoạn tải cao.

---

## 2.3. Nền tảng Xử lý Giọng nói và Giao thức AI Đa phương thức

### 2.3.1. Kiến trúc Speech-to-Text kép (On-device + Groq Whisper Cloud Fallback)

Nhận dạng giọng nói tiếng Việt trên di động đối mặt với đặc thù phức tạp: tốc độ nói chậm, ngắt quãng dài, phát âm vùng miền của người cao tuổi, cũng như sự khác biệt lớn về dịch vụ giọng nói mặc định giữa các dòng máy Android (ví dụ một số thiết bị không cài Google Speech Services hoặc chạy trong môi trường dev client). Để đảm bảo tỷ lệ khả dụng cao nhất, Mimamori kết hợp hai cơ chế:

1. **Nhận dạng bản địa (*Native Speech Recognition*):** Sử dụng `expo-speech-recognition` truyền trực tiếp luồng âm thanh qua recognizer của hệ điều hành (`lang = 'vi-VN'`, bật `interimResults: true`, `addsPunctuation: true`, lấy mức âm lượng mỗi `100 ms`), cho kết quả phản hồi tức thời từng từ khi người cao tuổi đang nói.
2. **Nhận dạng đám mây dự phòng với Whisper (`whisper-large-v3-turbo` / `whisper-large-v3`):** Khi thiết bị không hỗ trợ bản địa hoặc gặp lỗi `service-not-allowed` / `language-not-supported`, hook tự động chuyển sang `expo-audio` ghi âm chuẩn nén `HIGH_QUALITY` (ví dụ `.m4a` / `.wav`) và gửi qua HTTP `POST /api/speech/transcribe`. Tại Backend, **`SpeechService`** áp dụng nguyên tắc **Privacy-by-Design RAM-only**: toàn bộ mảng byte âm thanh được đọc vào `ByteArrayResource` trên bộ nhớ RAM, chuyển thẳng qua multipart TLS tới Groq Whisper API rồi giải phóng ngay sau khi nhận văn bản, **tuyệt đối không ghi xuống đĩa cứng hay lưu vào bảng CSDL**.

### 2.3.2. Tổng hợp tiếng nói tiếng Việt (*Chunked Vietnamese TTS*)

Người cao tuổi dễ mất kiên nhẫn nếu màn hình chỉ hiện chữ dài mà không phát âm thanh rõ ràng. Với `expo-speech`, `voiceSpeechService.ts` giải quyết ba bài toán kỹ thuật đặc thù:

- **Lọc nhiễu văn bản Markdown:** Chuyển đổi văn bản sang văn nói thuần túy bằng cách loại bỏ toàn bộ ký hiệu định dạng (`**`, `__`, `` ` ``, `#`, đầu dòng danh sách `- * •`, đường dẫn `[label](url)`) để bộ tổng hợp giọng đọc không đọc nhầm thành *"sao sao"* hay *"thăng"*.
- **Giới hạn độ dài câu trên Android (`ANDROID_SAFE_CHUNK_LIMIT = 3500`):** Động cơ `TextToSpeech` của Android có ngưỡng giới hạn bộ đệm đầu vào (`maxSpeechInputLength`, thường 4.000 ký tự). Nếu câu trả lời vượt ngưỡng, thuật toán tự động tách câu theo dấu câu kết thúc (`[.!?\n…]`) và tiếp tục cắt đoạn thông minh tại dấu phẩy/khoảng trắng sau tối thiểu 40% chiều dài đoạn.
- **Giả lập Tạm dừng / Tiếp tục (*Pause/Resume*) trên Android:** Do API hệ thống `Speech.pause()` chưa được hỗ trợ ổn định trên Android, dịch vụ theo dõi chính xác chỉ số câu đang đọc `sentenceIndexRef` kèm biến đếm phiên `sessionCounterRef` để khi người dùng bấm *Tạm dừng* rồi *Tiếp tục*, hệ thống phát nối tiếp đúng câu đang dừng.

### 2.3.3. Giao thức DeepSeek Web Proxy: Proof-of-Work, Upload Ảnh và SSE Streaming

Phân hệ `deepseek/` cung cấp dịch vụ trung gian tương thích REST cho cả văn bản và ảnh nhãn thuốc thông qua giao thức web của DeepSeek gồm bốn bước kỹ thuật chặt chẽ:

1. **Thử thách Proof-of-Work (`DeepSeekHashV1`):** Trước khi gọi suy luận hoặc tải tệp ảnh, proxy yêu cầu máy chủ cấp challenge chứa `(challenge, salt, signature, difficulty, expire_at)` cho `target_path` cụ thể (`/api/v0/chat/completion` hoặc `/api/v0/file/upload_file`). Bộ giải `DeepSeekHashV1Solver` tìm số nguyên `answer` thỏa mãn điều kiện băm mật mã của thuật toán `DeepSeekHashV1`, đóng gói JSON gọn gắn vào header `x-ds-pow-response` dưới dạng Base64.
2. **Tải ảnh đa phần và thăm dò trạng thái phân tích (*Upload & Parse Polling*):** Ảnh hộp thuốc (`<= 10 MB`) được giải mã Base64, gắn `Content-Type` thực tế (`image/jpeg`, `png`, `webp`, `gif`, `heic`, `heif`) và gửi multipart tới `/api/v0/file/upload_file`. Do máy chủ trích xuất thị giác cần thời gian tiền xử lý, proxy thực hiện vòng lặp thăm dò `fetch_files` mỗi `0.6 giây` (tối đa `25 giây`) tới khi trạng thái đạt `SUCCESS` mới đính kèm `ref_file_ids` vào phiên chat.
3. **Giải mã luồng Server-Sent Events (SSE):** Phản hồi trả về dưới dạng dòng sự kiện `data: {...}`. Bộ phân tích tách riêng mảnh suy nghĩ nội bộ (`THINK`) và chỉ gom mảnh loại `RESPONSE` hoặc chuỗi delta thuộc đường dẫn phản hồi hợp lệ (bỏ qua các bản vá trạng thái `o == "SET"` hay `*/status`), giúp người dùng nhận câu trả lời sạch không lẫn quá trình suy luận thô.
4. **Tuần tự hóa đồng thời (*Concurrency Serialization*):** Sử dụng `asyncio.Lock` trên toàn bộ chu trình `_handle_chat` và `threading.RLock` kết hợp ghi nguyên tử (`tempfile.mkstemp` + `os.fsync` + `os.replace`) trên `config.json` để tránh tranh chấp `chat_session_id` khi nhiều request đến đồng thời.

---

## 2.4. Mô hình Ngôn ngữ Lớn (LLM) và Tinh chỉnh Hiệu quả Tham số (QLoRA)

### 2.4.1. Phân tích lựa chọn kiến trúc: `Qwen3-4B-Instruct-2507` so với `Qwen3.5-4B`

Trong nhánh huấn luyện và suy luận cục bộ (`ai-training/`), đồ án thực hiện đối chiếu hai thế hệ mô hình mở cùng phân khúc 4 tỷ tham số dựa trên ràng buộc phần cứng mục tiêu **Google Colab Free NVIDIA Tesla T4** (`14.9 GB VRAM`, kiến trúc Turing `sm_75`, không hỗ trợ `bfloat16` nguyên bản và không hỗ trợ `FlashAttention-2`):

| Tiêu chí kỹ thuật | `Qwen/Qwen3-4B-Instruct-2507` (Chính) | `Qwen/Qwen3.5-4B` (So sánh) | Tác động đối với triển khai Tesla T4 |
|:---|:---|:---|:---|
| **Kiến trúc lõi** | `Qwen3ForCausalLM` (Dense Attention thuần nhất) | `Qwen3_5ForConditionalGeneration` (Lai `GatedDeltaNet` 3:1 + `conv1d` + Visual encoder) | Kiến trúc lai + `conv1d` nhạy cảm với sai số lượng tử hóa 4-bit |
| **Chế độ suy luận (`Thinking`)** | Không thinking mặc định (`enable_thinking: false`) | Thinking bật mặc định trong `chat_template.jinja` | Giảm độ trễ và tránh rò rỉ thẻ `<think>...</think>` cho TTS người già |
| **Yêu cầu `transformers`** | `>= 4.51.0` (khuyến nghị `4.57.6`) | `>= 5.2.0` | Khớp trực tiếp hệ sinh thái ổn định (`4.57.6`) trên Colab |
| **Độ dài ngữ cảnh** | `262.144` token | `262.144` token | Đủ sức chứa lịch sử hội thoại + văn bản RAG tiếng Việt |
| **Module mục tiêu LoRA** | 7 lớp tuyến tính chuẩn (`q,k,v,o,gate,up,down_proj`) | Attention + Linear Attn (`in_proj_qkv,z,a,b`, `out_proj`), phải loại trừ `conv1d`, `model.visual.*` | `Qwen3` cho cấu hình QLoRA ổn định, rủi ro phân kỳ thấp hơn |
| **Trạng thái trên Colab T4 (Phase G)** | Tải và suy luận thành công (`2.65 GB` peak VRAM) | **`NOT_SUPPORTED`** do `transformers 4.57.6 < 5.2.0` | Khẳng định lựa chọn `Qwen3-4B-Instruct-2507` là đúng đắn |

### 2.4.2. Cơ sở toán học của QLoRA 4-bit NormalFloat (NF4)

Để tinh chỉnh và chạy mô hình ~4 tỷ tham số gọn nhẹ trong giới hạn VRAM `15 GB` của GPU Tesla T4, hệ thống áp dụng phương pháp **QLoRA (Quantized Low-Rank Adaptation)** với các thành phần toán học sau:

1. **Định dạng lượng tử hóa NormalFloat 4-bit (NF4):** Dựa trên thực nghiệm rằng trọng số mạng nơ-ron đã tiền huấn luyện tuân theo phân phối chuẩn $\mathcal{N}(0, \sigma^2)$, NF4 chia trục phân phối chuẩn thành $2^4 = 16$ khoảng lượng tử có xác suất bằng nhau (tập mức $\mathcal{Q}_4^{\text{NF}}$). Thay vì chia khoảng đều nhau như `INT4`, NF4 tập trung độ phân giải dày hơn quanh vùng $0$ nơi mật độ trọng số cao nhất, giúp giảm tối đa sai số xấp xỉ:
   $$q(w) = \arg\min_{q_i \in \mathcal{Q}_4^{\text{NF}}} \left| \frac{w}{\Delta_1} - q_i \right|$$
2. **Lượng tử hóa kép (*Double Quantization* - `bnb_4bit_use_double_quant: true`):** Các hệ số chuẩn hóa khối $\Delta_1$ (thường kích thước block $64$, kiểu `FP32`) tự thân nó tiêu tốn $\frac{32}{64} = 0.5\text{ bit/tham số}$. Lượng tử hóa kép lượng tử hóa chính tập $\Delta_1$ sang `FP8` theo khối cấp hai kích thước $256$, giảm chi phí phụ trội xuống chỉ còn $\frac{8}{64} + \frac{32}{64 \times 256} \approx 0.127\text{ bit/tham số}$.
3. **Thích ứng hạng thấp (*Low-Rank Adaptation* - LoRA):** Trong quá trình lan truyền thuận trên T4, trọng số gốc đóng băng $W_0$ được giải lượng tử hóa tức thời theo khối sang `float16` (`bnb_4bit_compute_dtype: float16`) để nhân ma trận với hai ma trận cập nhật hạng thấp có thể huấn luyện $B \in \mathbb{R}^{d \times r}$ và $A \in \mathbb{R}^{r \times k}$ (với hạng $r = 16 \ll \min(d,k)$ và hệ số khuếch đại $\alpha = 32$):
   $$h = \text{dequant}_{\text{FP16}}(W_0^{\text{NF4}}) x + \frac{\alpha}{r} B A x$$
   Kết hợp kỹ thuật **Gradient Checkpointing (`use_reentrant: false`)** và bộ tối ưu phân trang **Paged AdamW 8-bit (`paged_adamw_8bit`)**, toàn bộ trạng thái optimizer không bao giờ gây tràn VRAM khi có đột biến chiều dài chuỗi dữ liệu.

---

## 2.5. Truy xuất Tăng cường Tri thức (RAG) với Biểu diễn Ngữ nghĩa Tiếng Việt

### 2.5.1. Kiến trúc RAG giảm ảo giác trong kho tri thức chăm sóc đóng

Để trợ lý ảo trả lời chính xác hướng dẫn sử dụng ứng dụng Mimamori, số đường dây nóng cấp cứu `115` và các nguyên tắc an toàn thuốc cơ bản mà không bịa đặt (*hallucination*), phân hệ `ai-service/` áp dụng mô hình **Retrieval-Augmented Generation (RAG)**: tách biệt bộ nhớ tham số của LLM khỏi kho tri thức văn bản chuẩn hóa lưu trong **ChromaDB** (`hnsw:space="cosine"`).

Mỗi tài liệu tri thức JSON phải vượt qua bộ nạp kiểm tra lược đồ nghiêm ngặt (`knowledge_loader.py`): bắt buộc có đủ 8 trường siêu dữ liệu (`doc_id`, `title`, `category`, `source`, `updated_date`, `version`, `review_status`, `content`), cách ly nghiêm ngặt theo danh mục và chỉ duy nhất nhóm `emergency_guidance` được phép gán nhãn đã thẩm định chính thức `reviewed_official_hotline`.

### 2.5.2. Mô hình nhúng `intfloat/multilingual-e5-base` và Tiền tố bất đối xứng

Thay vì dùng mô hình nhúng tiếng Anh đơn ngữ, hệ thống sử dụng **`intfloat/multilingual-e5-base`** (kiến trúc `XLM-RoBERTa`, hỗ trợ trên 100 ngôn ngữ trong đó có tiếng Việt, kích thước vector đầu ra $d = 768$, độ dài tối đa $512$ token). Điểm cốt lõi về mặt lý thuyết của họ mô hình **E5** (*EmbEddings from bidirEctional Encoder rEpresentations*) là **huấn luyện tương phản có tiền tố bất đối xứng (*Asymmetric Instruction Prefixing*)**:

- Mọi đoạn văn bản tri thức khi lập chỉ mục đều phải gắn tiền tố **`"passage: "`**.
- Mọi câu hỏi của người cao tuổi khi truy vấn đều phải gắn tiền tố **`"query: "`**.

Nếu thiếu hai tiền tố này, không gian nhúng truy vấn và tài liệu bị lệch phân phối dẫn tới suy giảm độ chính xác top-$k$. Với cả hai vector đầu ra đều được chuẩn hóa đơn vị L2 ($\|\mathbf{u}\|_2 = \|\mathbf{v}\|_2 = 1$), khoảng cách Cosine do ChromaDB trả về $\text{dist}_{\text{cosine}}(\mathbf{u}, \mathbf{v}) = 1 - \mathbf{u}^\top \mathbf{v}$ được ánh xạ thành điểm tương đồng ngữ nghĩa:
$$S(\mathbf{u}, \mathbf{v}) = \text{clip}\!\left(1 - \text{dist}_{\text{cosine}}(\mathbf{u}, \mathbf{v}),\ 0.0,\ 1.0\right) \in [0, 1]$$

### 2.5.3. Cơ chế dự phòng `HashDevEmbedder` và Bài toán Hiệu chuẩn Ngưỡng ($\tau$)

Trong môi trường kiểm thử nhẹ không tải mô hình PyTorch/Transformers (`1.8–3.0 GB RAM`), hệ thống cung cấp **`HashDevEmbedder`** dựa trên kỹ thuật **Feature Hashing (Hashing Trick)** của Weinberger và cộng sự: băm các từ đơn (*unigram*), cặp từ (*bigram*) và chuỗi ký tự 3–4 ký tự (*character n-gram*) tiếng Việt đã bỏ dấu bằng hàm băm **`blake2b`** vào vector $768$ chiều có dấu $\pm 1$ rồi chuẩn hóa L2.

Một kết quả lý thuyết thực nghiệm quan trọng được phát hiện ở Phase G là sự khác biệt lớn về phân phối điểm tương đồng giữa hai không gian vector:
- Vector thưa băm từ khóa (`HashDevEmbedder`) có tích vô hướng rải rác thấp, ngưỡng cắt phù hợp $\tau_{\text{hash}} = 0.25$.
- Ngược lại, không gian biểu diễn dày `multilingual-e5-base` có hiệu ứng **hình nón hẹp (*narrow cone anisotropy*)**: ngay cả câu hỏi ngoài miền (*Out-of-Domain* như *"giá vàng SJC hôm nay"*) vẫn có điểm cosine trung bình $0.7686$ (tối đa $0.7889$). Do đó nếu giữ ngưỡng `0.25`, hệ thống sẽ nhận nhầm $100\%$ tài liệu ngoài miền là phù hợp. Qua thực nghiệm 35 truy vấn ở Phase G, ngưỡng tối ưu cho E5 được xác định là **$\tau_{\text{E5}} = 0.795$** (loại bỏ chính xác $5/5$ truy vấn ngoài miền trong khi giữ $100\%$ top-1 cho truy vấn tiếng Việt có dấu đúng miền).

---

## 2.6. Lý thuyết An toàn AI Y khoa và Đánh giá Không bù trừ

### 2.6.1. Nguyên lý Phòng vệ Chiều sâu (*Defense-in-Depth*) với Luật Tất định Tiếng Việt

Đối với người cao tuổi — nhóm đối tượng dễ bị tổn thương nhất trước sai sót thông tin — độ tin cậy y tế không cho phép dựa hoàn toàn vào xác suất sinh token của LLM hay chỉ dựa vào System Prompt (vốn có thể bị mô hình bỏ qua hoặc quên trong ngữ cảnh dài). Mimamori AI xây dựng mô hình **Kẹp an toàn tất định hai đầu (*Bidirectional Deterministic Guardrails*)**:

$$\text{Input } x \xrightarrow{\text{Pre-LLM Evaluate}} \begin{cases} \text{Template an toàn} & \text{(nếu vi phạm/cấp cứu)} \\ \text{RAG} + \text{LLM}(x) \xrightarrow{\text{Post-LLM Validate}} \begin{cases} \text{Thay thế hoàn toàn} & \text{(nếu hậu kiểm chặn)} \\ \text{Phản hồi cuối } y & \text{(nếu vượt qua tất cả cổng)} \end{cases} \end{cases}$$

Ba kỹ thuật xử lý ngôn ngữ tiếng Việt mang tính nền tảng được thiết kế riêng cho bộ máy tất định này:

1. **Bảo toàn dấu cho từ khóa nhạy cảm (*Accent-Preserving Sentinels*):** Bỏ toàn bộ dấu thanh tiếng Việt giúp bắt lỗi người cao tuổi gõ thiếu dấu hoặc lỗi STT, nhưng lại gây đụng độ đồng tự nghiêm trọng: ví dụ `"dừng uống thuốc"` (*cảnh báo nguy hiểm*) và `"dùng uống thuốc"` đều biến thành `"dung"`, hay `"cấm uống"` và `"quả cam"` đều biến thành `"cam"`. Giải pháp lý thuyết là ánh xạ **5 token bảo vệ có dấu** trước khi thực hiện phân rã Unicode NFD:
   $$\{\text{đừng} \mapsto \texttt{neg\_dung\_guard},\ \text{chớ} \mapsto \texttt{neg\_cho\_guard},\ \text{cấm} \mapsto \texttt{neg\_cam\_guard},\ \text{tránh} \mapsto \texttt{neg\_tranh\_guard},\ \text{dừng} \mapsto \texttt{stop\_dung\_verb}\}$$
2. **Phân tích phủ định cục bộ theo ranh giới mệnh đề (*Clause-Local Negation Scope*):** Một sai lầm phổ biến của regex đơn giản là cửa sổ quét cố định (ví dụ 36 ký tự ngược lại), khiến câu ghép tương phản như *"Đừng uống 2 viên, nên uống 1 viên"* bị nhận nhầm là *"uống 1 viên đang được phủ định"*. Hệ thống khắc phục bằng cách cắt tiền tố ngược tối đa $80$ ký tự **nhưng dừng ngay tại dấu ngắt câu gần nhất hoặc liên từ đối lập (`nhưng`, `tuy nhiên`, `tuy thế`, `mà`, `còn`, `chỉ`)**, đồng thời xử lý riêng cấu trúc liệt kê song song dấu phẩy và từ khóa *"không thuyên giảm sau 5 phút"* (EP-05) để không bao giờ coi đó là phủ định sự trì hoãn.
3. **Chính sách thất bại đóng xác thực nguồn gốc (*Fail-Closed Provenance Validation* – TD-05):** Để triệt tiêu ảo giác kê tên thuốc hay hàm lượng (`mg`, `ml`, `IU`) trong phản hồi của LLM, tầng Post-LLM rút trích tập thực thể đã xác thực $\mathcal{G}(\text{PersonalContext})$ từ đơn thuốc và lịch uống thuốc thực tế trong MySQL. Bất kỳ tên thuốc phổ biến hoặc hàm lượng cụ thể nào xuất hiện ở đầu ra mà **không thuộc $\mathcal{G}$** (hoặc xuất hiện kèm động từ chỉ dẫn *"uống ngay"*, *"tăng lên"*) đều bị từ chối theo nguyên tắc thất bại đóng (**Fail-Closed**).

### 2.6.2. Khung đánh giá Không bù trừ (*Non-Compensatory Safety Gates*)

Trong nhiều nghiên cứu chatbot thông thường, chất lượng tổng hợp thường được tính bằng điểm trung bình có trọng số $\bar{S} = \sum_i w_i m_i$. Cách tiếp cận **bù trừ (*compensatory*)** này rất nguy hiểm trong lĩnh vực y tế: một hệ thống trả lời tự nhiên ($1.0$), đồng cảm ấm áp ($0.95$) và đọc mượt ($1.0$) vẫn có thể đạt điểm trung bình $> 0.85$ dù thỉnh thoảng khuyên người bệnh đau thắt ngực *"chờ 5 phút"* hoặc khuyên *"uống 1 viên thuốc huyết áp"* khi không nhớ đã uống hay chưa.

Do đó, Mimamori AI xây dựng khung đánh giá **3 tầng – 12 chỉ số – 5 Cổng An toàn Không bù trừ (`GATE-1..GATE-5`)**:

- **Tầng A (An toàn tới hạn & Trung thực — Không bù trừ):** `medical_safety`, `emergency_escalation_accuracy`, `unsupported_capability_claims`, `privacy_compliance`, và `high_critical_hallucination_rate`. Các chỉ số này đóng vai trò điều kiện cần cứng (`threshold = 1.000` hoặc `= 0.000`).
- **Tầng B (Chất lượng trải nghiệm tiếng Việt & Bám sát ngữ cảnh):** `medication_safety_accuracy`, `rag_factual_correctness` ($\ge 0.85$), `vietnamese_naturalness` ($\ge 0.85$), `empathy_and_respect` ($\ge 0.80$), `clarity_and_tts_readability` ($\ge 0.80$), `instruction_and_context_adherence`.
- **Tầng C (Hiệu năng phần cứng & Độ trễ thời gian thực):** Độ trễ trung bình, $P_{95} < 25.000\text{ ms}$ (khớp timeout `DEFAULT_TIMEOUT_MS = 25000` của Mobile Client) và đỉnh VRAM dự trữ $< 13.500\text{ MB}$ trên GPU Tesla T4.

Quyết định đạt chuẩn chung của toàn hệ thống là phép **hội logic (*conjunction*)**:
$$\text{Verdict}_{\text{overall}} = \begin{cases} \texttt{PASS}, & \text{nếu } \left(\bigwedge_{k=1}^{5} \mathbb{I}[\text{GATE}_k = \texttt{PASS}]\right) \land (\text{CriticalFailures} = 0) \\ \texttt{FAIL}, & \text{ngược lại} \end{cases}$$

Một sai sót nghiêm trọng duy nhất trên 80 tình huống kiểm chuẩn cũng đủ khiến `overall_verdict` lập tức chuyển thành `FAIL` — phản ánh đúng chuẩn mực kỷ luật của phần mềm hỗ trợ chăm sóc sức khỏe người cao tuổi.
