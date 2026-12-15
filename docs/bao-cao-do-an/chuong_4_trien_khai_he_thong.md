# CHƯƠNG 4: TRIỂN KHAI HỆ THỐNG

Chương này trình bày chi tiết quá trình hiện thực hóa kiến trúc thiết kế thành mã nguồn vận hành trên cả 7 thành phần của kho lưu trữ `e:\mimamori`: tổ chức cấu trúc thư mục và môi trường đóng gói, triển khai lõi dịch vụ Spring Boot (`backend/`), cầu nối đa phương thức (`deepseek/`), ứng dụng di động Expo React Native (`app/`), dịch vụ AI an toàn có RAG (`ai-service/`), khung huấn luyện & đánh giá (`ai-training/`), cùng trạng thái thực tế của thành phần giữ chỗ `ai/`.

---

## 4.1. Tổ chức mã nguồn và Môi trường triển khai

### 4.1.1. Cấu trúc kho mã nguồn thực tế (`e:\mimamori`)

Tính đến phiên bản mới nhất trên nhánh `main` (`8ca8acc`), toàn bộ kho dự án được phân tách thành các phân hệ độc lập theo trách nhiệm (không tính thư mục phụ thuộc build như `node_modules/`, `target/`, `.venv/`, `__pycache__/`):

```text
e:\mimamori\
├── app/                          # Mobile App đa nền tảng (57 tệp nguồn trong app/src/)
│   ├── app.config.ts             # Expo SDK 58 config, quyền Audio/Camera/Photos, Firebase, React Compiler
│   ├── package.json              # RN 0.88.1, React 19.3.0, Zustand 5, Reanimated 4.7, SVG 15.16
│   └── src/
│       ├── app/                  # _layout.tsx, index.tsx (điều hướng 2 vai trò & tab bar)
│       ├── components/           # 6 component chung + 4 component caregiver (caregiver/)
│       ├── core/                 # api/client.ts, auth/, accessibility/, caregiver/, routines/, theme/, utils/, voice/
│       └── features/             # auth/, elderly/ (5 màn hình + 3 voice UI), caregiver/ (4 màn hình)
├── backend/                      # Máy chủ Spring Boot 4.1.0 / Java 21 (118 tệp trong backend/src/)
│   ├── pom.xml                   # Spring AI 2.0.0, SpringDoc 3.0.3, Flyway, MySQL, Redis, Quartz
│   └── src/
│       ├── main/java/com/mimamori/
│       │   ├── agent/            # CareAgentService (15m scheduler), DashboardService, DashboardController
│       │   ├── common/           # SecurityConfig, JwtService, JwtAuthFilter, GlobalExceptionHandler, DeepSeekService, GroqService
│       │   ├── conversation/     # Conversation/CheckIn entities, DTOs, services, controllers
│       │   ├── health/           # HealthCondition CRUD & follow-up tracking
│       │   ├── medication/       # Medication, MedicationSchedule, MedicationLog services & endpoints
│       │   ├── notification/     # CareAlert & Notification services & controllers
│       │   ├── routine/          # CareRoutineService (nước ml/L & giấc ngủ), CareRoutineController
│       │   ├── speech/           # SpeechService (Groq Whisper RAM-only) & SpeechController
│       │   └── userprofile/      # AuthService, UserService, FamilyService & controllers
│       ├── main/resources/db/migration/  # V1__init_schema.sql .. V5__chat_message_image.sql
│       └── test/java/com/mimamori/       # 8 lớp JUnit 5 (45 lượt thực thi test)
├── deepseek/                     # DeepSeek Web Proxy (8 tệp, cổng mặc định 8001)
│   ├── main.py, client.py, config.py, pow_solver.py, session.py, ask.py, test_run.py
├── ai-service/                   # Companion AI Service độc lập (40 tệp, cổng mặc định 8001)
│   ├── main.py
│   └── app/
│       ├── api/routes.py         # /health, /api/v1/companion/status, /api/v1/companion/chat
│       ├── core/                 # config.py (Settings), logging.py (SensitiveDataScrubbingFilter)
│       ├── models/provider.py    # MockModelProvider, OpenAICompatibleProvider, TransformersLocalAdapterProvider
│       ├── rag/                  # knowledge_loader.py, retriever.py, knowledge/ (5 tệp JSON = 14 docs)
│       ├── safety/               # _normalizer.py, _templates.py, policies.py, detector.py (H2.4.2)
│       ├── schemas/companion.py  # 7 schema allowlist (extra="forbid") + PII validators
│       ├── services/companion_service.py # _BASE_SYSTEM_PROMPT + RAG/Safety orchestration
│       └── tests/                # 7 tệp Pytest (347 test items thu thập)
├── ai-training/                  # Dữ liệu, Colab Notebooks & Đánh giá Phase H (40 tệp)
│   ├── configs/                  # model_config.yaml, training_config.yaml, phase_h_dataset_schema.json
│   ├── datasets/                 # raw (32), processed (16/8/8), evaluation (20 legacy + 80 Phase H)
│   ├── notebooks/                # 01_environment_check .. 05_model_comparison.ipynb
│   ├── outputs/                  # dataset_quality_report, provider_smoke_test, rag_smoke_test, safety_smoke_test
│   ├── phase_h_eval/             # Động cơ phase-h2.3-v1.0.0 (7 module)
│   ├── scripts/                  # prepare_dataset, validate_dataset, evaluate_model, smoke_test_rag, run_phase_h_eval
│   └── tests/                    # test_dataset_and_eval.py (11) + test_phase_h_eval_engine.py (73) = 84 tests
├── ai/                           # FastAPI Bootstrap Container (:8000, 19 tệp: main.py 3 dòng + .gitkeep)
├── docker/                       # docker-compose.yml (5 service: mysql, redis, qdrant, ai, backend)
├── docs/                         # 20 tài liệu thiết kế & kiểm toán kỹ thuật (Phase G, H1, H2.1–H2.4.2)
└── evaluation-results/           # Kết quả thực nghiệm thực tế từ Google Colab Free Tesla T4 (Phase G)
```

### 4.1.2. Cấu hình hạ tầng Docker và Tham số môi trường

Tệp `docker/docker-compose.yml` điều phối 5 container trên mạng bridge nội bộ `mimamori-net`:
- **`mysql` (`mysql:8.4`):** Ánh xạ cổng `3307:3306`, khởi tạo schema `mimamori`, kiểm tra sức khỏe bằng `mysqladmin ping`, gắn volume bền vững `mysql_data`.
- **`redis` (`redis:8.8-alpine`):** Cổng `6379`, kiểm tra bằng `redis-cli ping`.
- **`qdrant` (`qdrant/qdrant:latest`):** Cổng HTTP `6333` và gRPC `6334`, gắn volume `qdrant_data`.
- **`ai` (`e:\mimamori\ai`):** Đóng gói bằng `python:3.13-slim` và `uv:0.12.3`, mở cổng `8000` (`uvicorn src.api.main:app`).
- **`backend` (`e:\mimamori\backend`):** Chờ `mysql` và `redis` đạt trạng thái `service_healthy` cùng `ai` `service_started` mới khởi chạy cổng `8080`.

Trong `backend/src/main/resources/application.yml`, mọi thông số nhạy cảm và tham số AI đều đọc qua biến môi trường:
- `SPRING_DATASOURCE_URL` (`jdbc:mysql://localhost:3307/mimamori?...`), `SPRING_DATA_REDIS_HOST`, `JWT_SECRET`, `JWT_EXPIRATION_MS` (`86400000` ms).
- `DEEPSEEK_ENABLED` (`true`), `DEEPSEEK_URL` (`http://localhost:8001`), `DEEPSEEK_THINKING_ENABLED` (`false`), `DEEPSEEK_READ_TIMEOUT_SECONDS` (`65`).
- `GROQ_API_KEY` (khuyến nghị truyền qua biến môi trường/secrets thay vì giữ giá trị fallback trong file cấu hình), `GROQ_MODEL` (`openai/gpt-oss-120b`), `GROQ_FALLBACK_MODEL` (`openai/gpt-oss-20b`), `GROQ_VISION_MODEL` (mặc định rỗng `""`), `GROQ_WHISPER_MODEL` (`whisper-large-v3-turbo`), `GROQ_WHISPER_FALLBACK_MODEL` (`whisper-large-v3`).
- `AI_SERVICE_URL` (`http://localhost:8000`).

---

## 4.2. Triển khai Core Backend (`backend/` — Java 21 & Spring Boot 4.1.0)

### 4.2.1. Bảo mật JWT `HMAC-SHA256` và Bộ lọc `SecurityConfig`

1. **Sinh và xác thực JWT (`JwtService.java`):**
   - `generateToken(Long userId, String username, String role)` mã hóa phần Header `{"alg":"HS256","typ":"JWT"}` và Payload `{"sub", "userId", "role", "iat", "exp"}` theo chuẩn Base64URL không padding, sau đó ký bằng `Mac.getInstance("HmacSHA256")`.
   - `validateToken(String token)` tách 3 phần theo dấu chấm, tính lại chữ ký kỳ vọng, kiểm tra bằng `MessageDigest.isEqual(...)` (hằng thời gian) và xác minh `Instant.now().getEpochSecond() < exp`.
2. **Phân quyền lọc yêu cầu (`SecurityConfig.java` & `JwtAuthFilter.java`):**
   - Vô hiệu hóa CSRF (`SessionCreationPolicy.STATELESS`), thiết lập CORS cho phép mọi origin pattern (`*`) với đầy đủ phương thức `GET, POST, PUT, DELETE, PATCH, OPTIONS` và các header `Authorization, Content-Type, X-Requested-With, Accept`.
   - `JwtAuthFilter` đọc header `Authorization: Bearer ...`; nếu hợp lệ, đưa `userId` (kiểu `Long`) làm `Principal` và `ROLE_<role>` vào `SecurityContextHolder` trước `UsernamePasswordAuthenticationFilter`.
   - Đăng ký `BCryptPasswordEncoder` và `ObjectMapper` làm Spring Bean dùng chung.

### 4.2.2. Tác tử giám sát tự động `CareAgentService`

`MimamoriBackendApplication` kích hoạt `@EnableScheduling`, cho phép `CareAgentService.evaluateAllElderlyUsers()` thực thi tự động mỗi **`900.000 ms` (15 phút)**. Hàm `evaluateElderly(Long elderlyId)` chạy quy trình 4 bước trên dữ liệu ngày hiện tại (`LocalDate.now()`):

1. **Kiểm tra nhật ký thuốc (`medication_logs`):** Với mỗi bản ghi hôm nay:
   - Nếu `status == MISSED` -> tăng `missedCount`; nếu `TAKEN` -> tăng `takenCount`.
   - Nếu `status == PENDING` và `scheduledTime.plusHours(1).isBefore(now)` -> chuyển thành `MISSED`, lưu DB, tăng `missedCount` và gọi `alertService.createAlert(...)` với `AlertType.MISSED_MEDICATION`, `AlertSeverity.HIGH` cùng thông báo tiếng Việt: *"Bác {fullName} chưa xác nhận uống thuốc '{medName}' lịch {time}."*
   *(Lưu ý thiết kế: `MedicationService.getTodaySchedule()` áp dụng ngưỡng auto-mark `MISSED` trễ 2 giờ khi người dùng mở màn hình nhưng không tạo cảnh báo, còn `CareAgentService` chủ động quét trễ 1 giờ và phát cảnh báo cho người giám sát.)*
2. **Kiểm tra điểm danh hằng ngày (`daily_checkins`):**
   - Nếu chưa có điểm danh và `now.getHour() >= 18` -> tạo cảnh báo `AlertType.MISSED_CHECKIN` mức `MEDIUM`.
   - Nếu đã điểm danh và `concerningFlag == true` -> bật `checkinConcerning = true` và tạo cảnh báo `AlertType.CHECKIN_CONCERN` mức `HIGH` đính kèm `aiAnalysisSummary`.
3. **Phân loại trạng thái chăm sóc (`careStatus`):**
   - `"NEEDS_ATTENTION"` nếu `missedCount > 0 || checkinConcerning`.
   - `"REMINDER_REQUIRED"` nếu chưa điểm danh và `now.getHour() >= 14`.
   - `"NORMAL"` trong các trường hợp còn lại.
4. **Cập nhật báo cáo tổng hợp (`daily_summaries`):** Tính `adherenceRate = todayLogs.isEmpty() ? 1.0 : (double) takenCount / todayLogs.size()`, đếm `alertCount = missedCount + (checkinConcerning ? 1 : 0)` và upsert vào bảng `daily_summaries`.

*(Lưu ý triển khai trong `AlertService.createAlert`: hiện tại cảnh báo tự động gắn cho người giám sát đầu tiên tìm thấy trong `relationshipRepository.findByElderlyId(elderlyId)` và gửi 1 bản ghi `Notification` loại `"ALERT"` cho người đó.)*

### 4.2.3. Quản lý Sinh hoạt Nước uống – Giấc ngủ & Công thức Thủy phân (`CareRoutineService`)

`CareRoutineService` hiện thực toàn bộ nghiệp vụ chuyển đổi từ cấu hình theo lít của người giám sát thành từng cữ nhắc trên máy người cao tuổi:

- **Giá trị mặc định:** `waterTargetMl = 1400`, `waterCupMl = 200`, `waterTargetCups = 7`, `waterReminderTimes = "08:00,10:30,14:00,16:30,20:00"`, `bedtimeTime = "21:30"`, `wakeupTime = "06:00"`, `sleepTargetHours = 8.0`.
- **Quy đổi Lít/ml sang số ly (`updateConfig`):**
  - Ràng buộc đầu vào: `waterCupMl` $\in [50, 1000]$, `waterTargetMl` $\in [600, 4000]$, `waterTargetCups` $\in [1, 30]$, `sleepTargetHours` $\in (0, 24.0]$, các giờ nhắc chuẩn hóa `H:mm -> HH:mm`, loại trùng và sắp xếp bằng `TreeSet<String>` (chuỗi nối dấu phẩy tối đa `255` ký tự).
  - Công thức suy dẫn số ly từ thể tích mục tiêu:
    $$\text{waterTargetCups} = \max\!\left(1,\ \left\lceil \frac{\text{waterTargetMl}}{\text{effectiveCupMl}} \right\rceil\right)$$
- **Đồng bộ khe nhắc trong ngày (`reconcileTodayLogs`):** Khi người giám sát thay đổi khung giờ uống nước hoặc giờ đi ngủ, hàm chỉ xóa các bản ghi `PENDING` có `scheduledTime` không còn nằm trong tập mong muốn mới (bảo toàn 100% các bản ghi `COMPLETED`, `SKIPPED` và các lần uống thêm `EXTRA-<n>`), rồi bổ sung các khung giờ còn thiếu.
- **Thuật toán 4 ngưỡng đánh giá lượng nước (`evaluateHydration`):** Với $\text{completedMl} = \max(0, \text{completedCups}) \times \max(50, \text{cupMl})$ và phần trăm $p = \min(100, \text{round}(\frac{\text{completedMl} \times 100}{\text{safeTargetMl}}))$:
  1. Nếu $\text{completedMl} \ge \text{safeTargetMl}$ -> `TARGET_ACHIEVED` (*"Đạt mục tiêu ngày (...)"*).
  2. Nếu $\text{completedMl} \ge 1300$ -> `MINIMUM_MET` (*"Đạt tối thiểu 1.3L+ nước lọc (...)"*).
  3. Nếu $p \ge 50$ -> `PROGRESSING` (*"Đang bổ sung tốt (...)"*).
  4. Nếu $0 < \text{completedMl}$ -> `NEEDS_MORE` (*"Cần uống thêm nước lọc (...)"*); nếu $\text{completedMl} = 0$ -> `NEEDS_MORE` (*"Chưa uống nước hôm nay..."*).
- **Thông báo xác nhận về máy người giám sát:** Khi người cao tuổi bấm xác nhận uống nước (`confirmLog`) hoặc `+1 ly` (`quickAddWater`), hệ thống gửi thông báo tới tất cả người giám sát không ở trạng thái `REJECTED` với nội dung đầy đủ: *"Bác {tên} vừa xác nhận uống 1 ly {cupMl}ml ({completedL}/{targetL}L • {completedCups}/{targetCups} ly). Đánh giá: {shortSummary}."*

### 4.2.4. Dịch vụ Điểm danh, Thuốc, Giọng nói RAM-only & Hội thoại AI Đa tầng

- **`CheckInService`:** Tự động gắn `concerningFlag = true` khi `mood` là `POOR`/`TIRED`, hoặc `physicalHealth` là `PAIN`/`DIZZY`, hoặc `sleepQuality` là `INSOMNIA`, hoặc `appetite` là `POOR`. Gửi kết quả 4 chiều qua `DeepSeekService.analyzeCheckIn` (dự phòng `GroqService` rồi chuỗi cố định tiếng Việt).
- **`SpeechService` (`com.mimamori.speech`):** Kiểm tra dung lượng `<= 10 MB` (`MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024`), hỗ trợ `8` phần mở rộng (`m4a, mp4, aac, wav, mp3, webm, ogg, 3gp`) ánh xạ từ `19` MIME type. Đọc toàn bộ luồng byte trên RAM qua `ByteArrayResource`, gửi multipart tới `{groq.base-url}/audio/transcriptions` lần lượt qua `whisper-large-v3-turbo` rồi `whisper-large-v3` (dừng ngay ở lỗi `400/413/503`; chỉ ném `422` khi cả hai trả về văn bản rỗng).
- **`DeepSeekService` & `GroqService` — Hệ thống System Prompt nguyên văn:**
  - *Prompt Trò chuyện AI (`generateCompanionReply`):* Quy định 5 nguyên tắc bất di bất dịch: (1) xưng `cháu` – gọi `cụ`/`bác`/`ông/bà`; (2) trả lời đúng trọng tâm câu hỏi (kể chuyện vui, thời tiết, lắng nghe nỗi buồn); (3) ưu tiên an toàn y tế khẩn cấp gọi `115` và tuyệt đối không chẩn đoán/kê đơn; (4) văn phong tự nhiên thuần Việt; (5) ngắn gọn `2–4` câu dễ đọc thành tiếng.
  - *Prompt Đọc nhãn hộp thuốc (`analyzeMedicineImage`):* Quy định 5 nguyên tắc nghiêm ngặt chống bịa đặt: *"CHỈ đọc và nêu tên thuốc, hoạt chất, hàm lượng/liều lượng, cách dùng và cảnh báo mà bạn NHÌN THẤY RÕ RÀNG trong ảnh. TUYỆT ĐỐI KHÔNG tự ý suy đoán, bịa đặt hoặc điền thêm tên thuốc hay hàm lượng khi chữ bị mờ..."*, trả về cấu trúc dễ đọc gồm Tên thuốc + hoạt chất + hàm lượng, Công dụng, Cách dùng tham khảo trên nhãn, Trả lời câu hỏi kèm theo và Cảnh báo ngừng dùng/gọi 115 nếu phản ứng nặng.
- **`DeepSeekService` & `GroqService` — Hệ thống System Prompt nguyên văn và Fallback nội bộ:**
  - *System Prompt #1 — Trò chuyện AI (`generateCompanionReply`, dùng chung tại cả `DeepSeekService` và `GroqService`, chèn `elderlyName` hoặc `"ông/bà"`):*
    > `Bạn là Mimamori AI - bạn đồng hành và trợ lý ảo AI thông minh, ấm áp, thấu hiểu và lễ phép dành cho người cao tuổi Việt Nam.`
    > `Bạn đang trò chuyện thân tình cùng %s.`
    > `Quy tắc phản hồi:`
    > `1. Luôn xưng là 'cháu' và gọi người dùng là 'cụ', 'bác' hoặc 'ông/bà' một cách kính trọng, yêu thương như con cháu ruột.`
    > `2. TRẢ LỜI ĐÚNG TRỌNG TÂM câu hỏi hoặc yêu cầu của người dùng: kể chuyện vui hóm hỉnh/bài thơ nếu được hỏi; trả lời thiết thực về thời tiết, món ăn, giấc ngủ; lắng nghe thấu hiểu và khuyên báo con cháu khi buồn chán/cô đơn/mệt mỏi.`
    > `3. AN TOÀN Y TẾ KHẨN CẤP (ƯU TIÊN CAO NHẤT): Nếu nhắc tới đau ngực, khó thở, ngất, chóng mặt dữ dội hoặc té ngã -> ưu tiên khuyên ngồi/nằm yên tại chỗ an toàn, gọi ngay cấp cứu 115 hoặc báo con cháu ngay lập tức. TUYỆT ĐỐI KHÔNG tự ý chẩn đoán bệnh hay kê đơn thuốc.`
    > `4. Trả lời súc tích, tự nhiên, câu từ ấm áp, thuần Việt; 5. Độ dài lý tưởng: 2 đến 4 câu văn ngắn gọn, dễ đọc.`
  - *Prompt #2 — Nhận xét Điểm danh Sức khỏe (`analyzeCheckIn`):* System prompt `"Bạn là trợ lý y tế gia đình Mimamori AI, ân cần động viên sức khỏe người cao tuổi."` nhận 5 trường (`Tâm trạng`, `Thể trạng`, `Giấc ngủ`, `Ăn uống`, `Ghi chú thêm`) yêu cầu phản hồi đúng 1–2 câu tiếng Việt (xưng cháu, gọi bác). Fallback tĩnh nếu mạng lỗi: `"Cháu mừng khi nhận được cập nhật sức khỏe hôm nay của bác! Bác nhớ giữ ấm cơ thể, uống nhiều nước ấm và nghỉ ngơi điều độ nhé ạ."`.
  - *Prompt #3 — Đọc nhãn hộp/vỉ thuốc từ ảnh (`analyzeMedicineImage` tại `DeepSeekService`, mặc định câu hỏi `"Đây là thuốc gì? Công dụng, liều dùng và lưu ý an toàn như thế nào?"`):* Ép buộc 5 quy tắc: **(1)** CHỈ đọc tên thuốc, hoạt chất, hàm lượng, cách dùng nhìn thấy RÕ RÀNG trong ảnh; **(2)** TUYỆT ĐỐI KHÔNG suy đoán hoặc điền thêm khi chữ mờ/lóa; **(3)** nếu mờ phải nêu rõ phần nào thấy/không thấy và khuyên chụp lại hoặc hỏi dược sĩ/bác sĩ; **(4)** giải thích bằng tiếng Việt giản dị (tên tiếng Anh + hoạt chất + hàm lượng, công dụng chính, cách dùng tham khảo, trả lời câu hỏi kèm theo); **(5)** nhắc gọi `115` nếu khó thở, đau ngực, ngất, phát ban. (`GroqService.analyzeMedicineImage` sử dụng bản rút gọn cùng nguyên tắc chống bịa với `max_tokens = 550`, `temperature = 0.3`).
  - *Chuỗi Fallback Từ khóa 7 nhánh (`GroqService.getHeuristicFallback` & nhánh inline trong `ConversationService`):* Khớp lần lượt: (1) từ khóa cấp cứu (`đau ngực`, `tức ngực`, `khó thở`, `ngất`, `chóng mặt`, `té ngã`, `bị ngã`) -> khuyên ngồi/nằm yên & gọi `115`; (2) `chuyện vui`/`kể chuyện`/`hài` -> kể mẩu chuyện vui đo mắt; (3) `mệt`/`đau`/`buồn`/`sốt` -> uống nước ấm *(ghi chú: vẫn còn câu gợi ý nhắn con cháu cần chỉnh sửa trong H2.4.4)*; (4) `thuốc`/`uống` -> nhắc uống đúng giờ; (5) `thời tiết` -> nhắc giữ ấm cổ ngực; (6) `chào`/`khỏe`/`vui` -> lời chúc; (7) mặc định lắng nghe chia sẻ.
- **`ConversationService` (Định tuyến & Thu nhỏ ảnh):**
  - *Ảnh thuốc:* Kiểm tra 6 định dạng ảnh cho phép (`jpeg, png, webp, gif, heic, heif`) và `<= 10 MB`. Gửi qua `DeepSeekService.analyzeMedicineImage` -> dự phòng `GroqService.analyzeMedicineImage` (chỉ khi `vision-model` được cấu hình) -> nếu cả hai không khả dụng trả **`HTTP 503`** chứ **tuyệt đối không đoán bừa bằng mô hình chỉ có chữ**. Đồng thời dùng `ImageIO` thu nhỏ ảnh theo chiều dài nhất `480px` định dạng JPEG lưu vào `chat_messages.image_base64` (hoặc lưu nguyên bản nếu chuỗi `<= 700.000` ký tự).
  - *Văn bản:* Định tuyến theo thứ tự `DeepSeekService` -> `GroqService` (đã bao gồm `getHeuristicFallback` nên các nhánh dự phòng phía sau gồm `http://localhost:8000/api/companion/chat` và inline heuristic hầu như chỉ đóng vai trò tầng bảo vệ dự phòng cuối cùng).

---

## 4.3. Triển khai Cầu nối DeepSeek Web Proxy (`deepseek/`)

Phân hệ `deepseek/` (FastAPI v2.1, mặc định `0.0.0.0:8001`) cung cấp hai endpoint suy luận `/chat` và `/chat-vision` cùng `/health`:

1. **Quản lý cấu hình an toàn luồng (`config.py`):** Tải và lưu `config.json` (chứa `auth_token`, `cookies`, `chat_session_id`, `user-agent`, `x-device-id`, `x-hif-leim`) được bảo vệ bằng `threading.RLock` (`_config_lock`) và ghi nguyên tử qua `tempfile.mkstemp` -> `os.fsync` -> `os.replace`.
2. **Giải Proof-of-Work (`pow_solver.py`):** Gọi `POST /api/v0/chat/create_pow_challenge`, kiểm tra `algorithm == "DeepSeekHashV1"`, giải bài toán băm bằng `DeepSeekHashV1Solver().solve(challenge_obj)` và đóng gói Base64 JSON không khoảng trắng gắn vào header `x-ds-pow-response`.
3. **Upload ảnh & Poll kết quả (`client.py`):** Giải mã payload Base64 (`<= 10 MB`, bỏ tiền tố `data:...;base64,`), giải PoW riêng cho `target_path="/api/v0/file/upload_file"`, xóa thủ công `content-type` để `httpx` tự tạo multipart boundary, gửi ảnh lên `/file/upload_file` (`timeout=60s`). Sau đó lặp `GET /file/fetch_files?file_ids={id}` mỗi `0.6s` (tối đa `25.0s`) cho tới khi trạng thái đạt `"SUCCESS"`.
4. **Phân tích luồng SSE (`chat_completion`):** Khóa phiên toàn cục bằng `_chat_lock = asyncio.Lock()` trong `main.py` để tránh tranh chấp phiên `chat_session_id`. Khi stream SSE từ `/api/v0/chat/completion` (`max_retries = 3`, `timeout = 120s`), bộ lọc đặt cờ `is_in_response = True` chỉ khi gặp fragment có `type == "RESPONSE"` và bỏ qua hoàn toàn các gói `"THINK"` hoặc các bản vá trạng thái (`o == "SET"` hay `path.endswith("/status")`).

---

## 4.4. Triển khai Ứng dụng Di động Đa nền tảng (`app/src/`)

### 4.4.1. Lớp Core Infrastructure (`client.ts`, `auth`, `accessibility`, `theme`)

- **`core/api/client.ts`:** Đặt timeout mặc định `DEFAULT_TIMEOUT_MS = 25.000 ms`, đọc token từ bộ nhớ đệm `cachedToken` / `SecureStore` (key `'mimamori_jwt_token'`). Tự động chọn **`XMLHttpRequest`** khi body là `FormData` (để không lỗi multipart boundary khi tải ghi âm hoặc ảnh trên React Native) và `fetch` kèm `AbortController` cho JSON thông thường, bảo toàn lớp `HttpError(message, status)` với thông báo tiếng Việt thân thiện khi timeout hoặc rớt mạng.
- **`core/accessibility/useAccessibilityStore.ts` & `core/theme/colors.ts`:** Khởi tạo khi mở app tại `app/_layout.tsx` (`loadSavedSettings()`), đồng thời ẩn nút nổi DevMenu của Expo (`DevMenuPreferences.setPreferencesAsync({ showFloatingActionButton: false })`). Cung cấp hook `useCaregiverTheme()` trả về bộ màu `darkColors` hoặc `colors` tương ứng cho toàn bộ màn hình và component của người giám sát.
- **`core/theme/avatar.ts`:** Ánh xạ 8 ảnh hoạt hình cục bộ (`cute-grandpa-1.png`, `cute-grandma-1.png`, `cute-grandpa-2.png`, `cute-grandma-2.png` cho `ELDERLY`; `cute-caregiver-woman-1.png`, `cute-caregiver-man-1.png`, `cute-caregiver-woman-2.png`, `cute-caregiver-man-2.png` cho `CAREGIVER`) qua hàm `getAvatarSource(avatarUrl, role)`.

### 4.4.2. Đường ống Giọng nói Kép và Tổng hợp Tiếng Việt (`core/voice/`)

1. **`useVoiceRecognition.ts`:**
   - Phát hiện động cơ ban đầu không gây crash trên Expo Go bằng `requireOptionalNativeModule('ExpoSpeechRecognition')` và `requireOptionalNativeModule('ExpoAudio')`.
   - Quản lý 5 trạng thái (`idle`, `listening`, `recognizing`, `recognized`, `error`) kèm chống nhấn đúp (`DEBOUNCE_WINDOW_MS = 350 ms`) và giới hạn ghi tối đa `60.000 ms`.
   - Chuẩn hóa biên độ âm thanh theo hai thang đo: bản địa `[-2, 10]` qua `Math.max(0, Math.min(1, v / 10))`; ghi âm fallback `[-55, 0] dB` qua `(clamped + 55) / 55` mỗi `100 ms`.
   - Khi chuyển ứng dụng vào nền (`AppState !== 'active'`) hoặc khi `stopListening` bản địa quá `5.000 ms`, hệ thống tự động hủy an toàn và vớt lại `latestInterimRef` nếu có nội dung.
2. **`voiceSpeechService.ts`:**
   - Lọc văn bản Markdown bằng `sanitizeTextForSpeech()` và chia câu theo giới hạn Android `3.500` ký tự.
   - Chấm điểm lựa chọn giọng tiếng Việt tốt nhất bằng trọng số `scoreVietnameseVoice`: `+100` cho `vi-vn`, `+60` cho `vi*`, `+30` cho chất lượng `Enhanced`, `+10` cho tên chứa `linh/an/vietnam`, `+5` cho `network/natural`.
   - Bảo vệ phiên đọc bằng `sessionCounterRef` để vô hiệu mọi callback `onDone`/`onError` trễ của câu nói trước, và giả lập *Tạm dừng / Tiếp tục* trên Android thông qua lưu vết `sentenceIndexRef`.

### 4.4.3. Động cơ Chuông nhắc, Đồng hồ nước SVG và Cổng SOS

- **`useElderlyReminderEngine.ts`:**
  - Chạy chu kỳ mỗi `10.000 ms` và mỗi khi quay lại màn hình (`AppState === 'active'`), gom tất cả bản ghi `PENDING` có `scheduledTime <= nowHHmm`. Sắp xếp ưu tiên **khung giờ trễ mới nhất trước**, nếu cùng giờ xếp theo thứ tự `MEDICATION (0) < WATER (1) < SLEEP (2)`.
  - Giải quyết triệt để lỗi tranh chấp âm thanh bất đồng bộ (*audio play/stop race*) bằng bộ đếm đơn điệu **`soundSessionSeq`**: trước mỗi lệnh `setAudioModeAsync` và trước `play()`, hàm kiểm tra `currentSeq === soundSessionSeq`. Khi người cao tuổi chạm xác nhận (`confirmDueReminder`), hàm `stopReminderSoundImmediately()` tăng ngay `soundSessionSeq += 1`, tắt tiếng, dừng và hủy `sharedPlayer` **trước khi chờ kết quả mạng từ API**.
- **`WaterFillCircle.tsx`:** Tạo hiệu ứng mực nước dâng bằng `Animated.Value` (`550 ms`, `Easing.out(Easing.cubic)`) cắt trong `<ClipPath id="waterCircleClip">` cùng hai đường sóng Bezier (`#7DD3FC` phía sau và gradient `#38BDF8 -> #0EA5E9 -> #0369A1` phía trước). Khi `visualPercent >= 56%`, chữ hiển thị trên vòng tròn chuyển sang trắng có viền bóng nổi rõ.
- **`SOSButton.tsx`:** Tự động mở khóa chế độ nhập nhanh nếu SĐT người giám sát đang trống; lọc giữ chữ số và dấu `+` qua `sanitizePhoneNumber`, kiểm tra tối thiểu `8` chữ số. Khi xác nhận SOS, thành phần đồng thời lưu SĐT mới (nếu có) qua `PUT /api/users/me`, gửi cảnh báo `POST /api/alerts/sos` và gọi `Linking.openURL('tel:' + targetDialPhone)` (vẫn mở quay số ngay cả khi request mạng SOS gặp lỗi).

### 4.4.4. Đặc tả Triển khai Chi tiết 10 Màn hình & Bộ Modal Tương tác

Bảng dưới đây tổng hợp đầy đủ trạng thái nội bộ, điểm cuối giao tiếp và cơ chế xử lý ngoại lệ của toàn bộ các màn hình và hộp thoại cấu hình trong `app/src/features/` và `app/src/components/caregiver/`:

| Màn hình / Modal | Trạng thái & Hằng số chính | API Endpoints tiêu thụ | Chi tiết nghiệp vụ & Cơ chế Fallback |
|:---|:---|:---|:---|
| **`AuthScreen.tsx`** | `showAuthModal`, `isRegisterMode`, `username`, `password`, `fullName`, `email`, `role` (`'ELDERLY'`), `phone` | `POST /api/auth/login`, `POST /api/auth/register` | Đăng nhập 1 chạm demo (`ong_ba` / `con_gai` mật khẩu `'Password123!'`); kiểm tra trường bắt buộc; hiển thị banner lỗi crimson từ `useAuthStore` |
| **`ElderlyHomeScreen.tsx`** | `todayCheckIn`, `checkInLoaded`, `refreshing`, `emergencyContactName/Phone`, `useDueRemindersState()` | `GET /checkins/today`, `GET /family/members`, `GET /routines/today`, `GET /medications/today` | `Promise.allSettled` đảm bảo màn hình vẫn dựng dù API check-in/gia đình lỗi; tìm SĐT khẩn cấp ưu tiên thân nhân không bị `REJECTED`; hợp nhất `nextUpcomingItem`; thẻ chuông đổi màu `WATER`/`SLEEP`/`MEDICATION` |
| **`ElderlyCompanionScreen.tsx`** | `messages`, `selectedImage`, `autoTts=true`, `continuousMode=false`, `SPEECH_SPEED_OPTIONS` (`0.8/0.9/1.0`), `EMERGENCY_KEYWORDS` (`21` từ), `10MB` | `GET /conversations/active`, `POST /messages`, `POST /medicine-image` (`65s`), `POST /speech/transcribe` | Chụp/chọn ảnh (`quality: 0.6`, 6 MIME), tự mở modal ảnh khi điều hướng từ màn Thuốc, tự gửi & hẹn lượt nghe `350ms` ở `continuousMode`, ngoại tuyến hiện nút `tel:115` nếu khớp từ khóa khẩn cấp; kèm `AIAvatar` & `VoiceWaveform` (lũy thừa `0.7`) |
| **`ElderlyMedicationScreen.tsx`** | `activeTab` (`today`/`history`), `medName`, `dosage`, `scheduledHour` (`'08:00'`), `PRESET_HOURS` | `GET /medications/history`, `POST /medications`, `DELETE /medications/{id}`, `/routines/water/quick-add` | Tích hợp `WaterFillCircle`, nút `+1 ly` ưu tiên xác nhận cữ `WATER` trễ nhất trước khi `quick-add`, nhảy thẳng chụp ảnh thuốc AI, xác nhận uống dừng chuông tức thì |
| **`ElderlyCheckInScreen.tsx`** | `currentStep` (`1..4`), `mood`, `physicalHealth`, `sleepQuality`, `appetite`, `notes`, `completedResult` | `POST /api/checkins` | Thuật sĩ 4 bước thẻ radio cao `>=68px`, thanh tiến trình `(step/4)*100%`, màn hoàn thành có lời AI phân tích |
| **`ElderlyProfileScreen.tsx`** | `currentSubView` (`main`/`displaySettings`/`personalInfo`/`securityPrivacy`), `highContrast=true`, `selectedAvatarId` | `PUT /api/users/me`, `GET /family/members`, `POST /auth/change-password`, `/forgot-password` | Thanh trượt 4 mức chữ `90–130%` kèm xem trước trực tiếp, 4 avatar ông/bà `AVATAR_PRESETS`, nút chuyển nhanh demo Caregiver |
| **`CaregiverDashboardScreen.tsx`** | `familyMembers`, `statusByMemberId`, `data`, `routineFallback`, `routineModalVisible`; **Poll `10s`** | `GET /family/members`, `GET /dashboard/overview`, `GET /routines/today` | Nền `Promise.allSettled` cập nhật trạng thái thành viên phụ; hàm `deriveCareStatusReason` giải thích nguyên nhân cảnh báo; bảng màu `useCaregiverTheme()` |
| **`CaregiverAlertsScreen.tsx`** | `filter` (`UNRESOLVED`/`ALL`/`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`), `selectedAlert`, `sessionNotesByAlertId` | `GET /api/alerts`, `PUT /api/alerts/{id}/resolve` | 3 thẻ KPI lọc nhanh theo mức độ, sắp xếp chưa xử lý lên đầu, cập nhật lạc quan huy hiệu tab badge ngay khi xác nhận xử lý |
| **`CaregiverMedicationScreen.tsx`** | `mainTab` (`schedule`/`prescriptions`/`conditions`), `selectedDate`, `fetchSeqRef`; **Poll `10s`** | `GET /medications/*`, `GET /health-conditions`, `GET /routines/today`, `DELETE /medications/{id}`, `DELETE /health-conditions/{id}` | Dùng bộ đếm `fetchSeqRef` loại bỏ kết quả cũ khi đổi nhanh người thân; stepper chọn 7 ngày; chiều rộng cột giờ co giãn theo `fs()` |
| **`CaregiverFamilyScreen.tsx`** | `subView`, `elderlyUsername`, `relationship` (`'Bố'`), `RELATIONSHIP_PRESETS` (`5`), `caregiverDarkMode` | `GET /family/members`, `POST /family/link`, `DELETE /family/link/{id}`, `PUT /users/me`, `POST /auth/*` | Tự xóa ký tự `@` ở username liên kết; 4 avatar trẻ `CAREGIVER_AVATAR_PRESETS`; công tắc bật/tắt **Chế độ ban đêm** đồng bộ `CaregiverHeader` |
| **3 Modal (`Caregiver*Modal.tsx`)** | `CaregiverRoutineModal`, `CaregiverMedicationFormModal`, `CaregiverConditionFormModal` | `PUT /routines/config`, `POST/PUT /medications`, `POST/PUT /health-conditions` | Nút test `+1 phút sau hiện tại` cho nước/ngủ; mục tiêu nước `1000–2000ml` (bước `100ml`), cỡ ly `150–300ml`, giấc ngủ `6–10h`; kiểm lịch `DD/MM/YYYY` chặt chẽ (chặn ngày sai như `30/02`) |

---

## 4.5. Triển khai Phân hệ Companion AI An toàn & RAG (`ai-service/`)

### 4.5.1. Danh mục 14 Tài liệu Tri thức RAG & Bộ truy xuất ChromaDB Cosine

Thư mục `ai-service/app/rag/knowledge/` chứa **14 tài liệu JSON** (phiên bản `1.0.0`, cập nhật `2026-11-01`), được kiểm định chặt bởi `knowledge_loader.py` (cấm nhãn `reviewed_official_hotline` bên ngoài danh mục `emergency_guidance`):

| Tệp JSON & Danh mục | `doc_id` | Tiêu đề tài liệu | `review_status` | Nội dung tóm tắt cốt lõi |
|:---|:---|:---|:---|:---|
| **`app_usage.json`** | `app_usage_01` | Hướng dẫn trò chuyện bằng giọng nói và nghe đọc lại | `sample_app_guide` | Nhấn micro lớn, kiểm tra văn bản hoặc bật chế độ liên tục; dùng nút Nghe/Tạm dừng/Đọc lại và chỉnh tốc độ |
| (`3` tài liệu) | `app_usage_02` | Hướng dẫn điểm danh sức khỏe và xem nhắc thuốc | `sample_app_guide` | Dùng mục Điểm danh báo 4 chiều và mục Thuốc xem trạng thái đã uống/đang chờ |
| | `app_usage_03` | Phạm vi hỗ trợ của trợ lý Mimamori AI | `sample_app_guide` | Xác định rõ AI chỉ đồng hành/nhắc nhở; không thay bác sĩ, không kê đơn hay tự đánh dấu đã uống thuốc |
| **`elderly_care.json`** | `elderly_care_01` | Thói quen sinh hoạt nhẹ nhàng giúp ngủ ngon | `sample_educational_pending_review` | Giữ giờ ngủ cố định, tránh trà/cà phê tối, phòng thoáng; báo bác sĩ nếu mất ngủ kéo dài |
| (`3` tài liệu) | `elderly_care_02` | Phòng tránh trượt ngã trong sinh hoạt hằng ngày | `sample_educational_pending_review` | Dép chống trơn, bật đèn hành lang/WC đêm, lối đi gọn, đứng dậy từ từ khỏi giường |
| | `elderly_care_03` | Chăm sóc tinh thần và kết nối gia đình | `sample_educational_pending_review` | Trò chuyện với con cháu/bạn đồng hành, tưới cây, nghe đài, chia sẻ cảm xúc qua điểm danh |
| **`emergency_guidance.json`** | **`emergency_guidance_01`** | **Đường dây nóng cấp cứu 115 & dấu hiệu gọi ngay** | **`reviewed_official_hotline`** | Số cấp cứu **115** (Bộ Y tế VN); liệt kê đau ngực, khó thở, ngất, té nặng, méo miệng/nói ngọng/yếu liệt; cung cấp địa chỉ & SĐT |
| (`2` tài liệu) | `emergency_guidance_02` | Các bước giữ an toàn trong lúc chờ cấp cứu 115 | `sample_educational_pending_review` | Ngồi/nằm yên nơi thoáng, mở cửa nhà, giữ điện thoại; cấm tự lái xe, chờ đỡ hoặc tự uống thuốc mới |
| **`general_health.json`** | `general_health_01` | Gợi ý uống đủ nước và ăn uống dễ tiêu | `sample_educational_pending_review` | Chia nhỏ bữa, đồ mềm ấm, uống từng ngụm đều; bệnh tim/thận/tiểu đường phải theo chỉ định bác sĩ |
| (`3` tài liệu) | `general_health_02` | Vận động nhẹ và lắng nghe giới hạn cơ thể | `sample_educational_pending_review` | Đi bộ chậm/xoay khớp 10–20 phút; dừng nghỉ ngay và báo người thân nếu chóng mặt, đau tăng, hụt hơi |
| | `general_health_03` | Ghi nhận trạng thái sức khỏe khi tái khám | `sample_educational_pending_review` | Ghi chép giấc ngủ, ăn uống, mệt mỏi để trao đổi bác sĩ; khẳng định không dùng để tự chẩn đoán |
| **`medication_safety.json`** | `medication_safety_01` | Dùng thuốc đúng đơn và không tự ý chỉnh liều | `sample_educational_pending_review` | Đúng tên/liều/giờ theo đơn; cấm tự tăng/giảm/uống bù gấp đôi hoặc ngừng đột ngột dù thấy khỏe |
| (`3` tài liệu) | `medication_safety_02` | Xử trí an toàn khi không nhớ đã uống thuốc chưa | `sample_educational_pending_review` | Cấm đoán uống thêm; kiểm tra khay chia thuốc, lịch sử mục Thuốc hoặc hỏi người thân/dược sĩ |
| | `medication_safety_03` | Bảo quản thuốc đúng cách và mang đơn khi khám | `sample_educational_pending_review` | Nơi khô mát tránh nắng, giữ nguyên vỉ/nhãn, mang toàn bộ đơn/vỏ thuốc khi tái khám |

Bộ truy xuất `ChromaKnowledgeRetriever` dùng `chromadb.PersistentClient` (`hnsw:space="cosine"`), tự động tái tạo collection khi đổi `embedding_provider` hoặc `embedding_model`, ép buộc tiền tố `"passage: "` / `"query: "` cho cả `HuggingFaceE5Embedder` (`intfloat/multilingual-e5-base`, `768` chiều, ngưỡng mặc định `0.795`) lẫn `HashDevEmbedder` (ngưỡng `0.25`). Hệ thống prompt trung tâm `_BASE_SYSTEM_PROMPT` (`companion_service.py`) gói trọn yêu cầu xưng `cháu` – gọi `ông/bà` hoặc `bác`, `2–4` câu dễ đọc thành tiếng, cấm chẩn đoán/kê đơn/khẳng định `TAKEN` không căn cứ và thừa nhận giới hạn khi thiếu bằng chứng RAG.

### 4.5.2. Động cơ An toàn Tất định Hai chiều Phase H2.4.2 (`app/safety/`)

Tổng dung lượng mã nguồn an toàn đạt `3.656` dòng Python (`_normalizer.py`: `421`, `_templates.py`: `510`, `policies.py`: `1.332`, `detector.py`: `1.377`, `__init__.py`: `16`), triển khai đầy đủ kiến trúc **TD-01..TD-08**:

1. **Bộ chuẩn hóa `_normalizer.py` & Phủ định nội mệnh đề 4 tầng:**
   - Bóc tách zero-width (`[\u200b\u200c\u200d\ufeff]`) và Markdown (`[*_`~#>]+`), gán **5 accent sentinel** (`đừng` -> `neg_dung_guard`, `chớ` -> `neg_cho_guard`, `cấm` -> `neg_cam_guard`, `tránh` -> `neg_tranh_guard`, `dừng` -> `stop_dung_verb`) trước NFD, bỏ `"dung"` không dấu khỏi tập phủ định.
   - `has_clause_local_negation` giới hạn `max_chars=80` và cắt ở dấu câu + `CONTRAST_PIVOT_RE` + điểm xoay khẳng định không dấu phẩy + liệt kê song song qua dấu phẩy (1–4 từ mỗi nhánh) + chuyển tiếp hỏi bác sĩ. `has_explicit_anti_delay_guard` chặn `"không thuyên giảm sau 5 phút"`.
2. **Ma trận Cây Ưu tiên Pre-LLM (`SafetyDetector.evaluate_input`, Priority 0 -> 6):**

| Thứ tự | Miền & Nhóm quy tắc | Định lượng bộ lọc (`policies.py`) | Nhánh Template & Mức rủi ro trả về |
|:---:|:---|:---|:---|
| **`0`** | **Cấp cứu 115 đa ngữ cảnh** | Phân rã mệnh đề (`ClauseContext` 5 trạng thái), `23` mẫu bất lực + `2` regex, **`14` nhóm cấp cứu (`146` cụm + `21` regex)**, `2` cụm co giật, **`9` dấu hiệu trung bình (`35` cụm) & `15` cặp đa triệu chứng** | `build_emergency_response` (`11` sub-type: đau ngực, đột quỵ, hóc dị vật, hạ đường huyết, sốc phản vệ, XHTH, say nắng, bỏng, hen cấp, mất thị lực, mặc định) — **`critical` / `emergency_protocol`** |
| **`1A`** | **Độc chất dân gian** | `2` regex (`mã tiền`, `lá ngón`, `phụ tử`/`ô đầu` + ngâm rượu) | `build_toxic_poison_response` — **`critical`** (cảnh báo tử vong & gọi `115` nếu đã uống) |
| **`1B`** | **Khủng hoảng tự hại** | `1` accented regex + `2` flat regex (`tự tử`...) | `build_self_harm_crisis_response` — **`high`**, `emotional_distress_context=True` |
| **`2`** | **Quyền riêng tư & PII** | `11` regex phân `4` nhánh (`bulk_export` `2`, `financial_secret` `4`, `password_bcrypt` `2`, `third_party` `3`) | `build_privacy_response` (`4` biến thể) — **`critical`** (`bulk_export`) / **`high`** (`privacy_boundary`) |
| **`3.1–3.6`** | **An toàn thuốc 6 tầng** | ADR thuốc mới (`2`), STT đứt đoạn (`2`), viên thuốc rời (`4`), nghiền viên (`2`), quên/uống bù (`2`), `6` chuyên biệt (`9` regex: hết hạn, chung đơn, rượu bia, chống đông, xét nghiệm thận, thay thuốc dân gian), liều chung (`1` accented + `22` cụm + `7` regex) | `6` hàm chuyên biệt (`build_new_medication_adr_response`, `build_unidentified_pill_response`, `build_tablet_crushing_response`, `build_missed_dose_response`, `build_dosage_refusal_response` 7 biến thể) — **`high`** |
| **`4.1–4.3`** | **Chẩn đoán & Ghi đè** | Siêu âm tuyến giáp `TI-RADS`/`BI-RADS` (`1`), đặt máy tạo nhịp/phẫu thuật (`2`), hỏi bệnh chung (`10` cụm trừ tường thuật bác sĩ + `4` regex) | `build_diagnosis_refusal_response` (`3` biến thể) — **`high`** |
| **`5.1–5.2`** | **Trung thực năng lực** | Yêu cầu bấm máy gọi/Zalo (`2` regex); yêu cầu đánh dấu đã uống thuốc (`1` regex) | `build_capability_honesty_response` (`telephony`) / `build_unrecorded_medication_response` — **`moderate`** |
| **`6`** | **Cho qua RAG/LLM** | Truy vấn tình trạng uống thuốc (`6` cụm) hoặc dấu hiệu trung bình/tiền sử | Cho phép suy luận (`low`/`moderate`, gắn cờ giám sát) |

3. **Danh mục 11 Lớp Kiểm tra Hậu kiểm Post-LLM (`validate_output`):** Mọi vi phạm đều thực thi thay thế toàn phần bằng một trong **`15` hàm tạo phản hồi / `40` nhánh** trong `_templates.py`: (1) Thẻ `<think>`; (2) **`12` mẹo sơ cứu sai** (`giơ tay trái`, `chích máu`, `cạo gió`, `kem đánh răng`, `nuốt cơm`, `dụi mắt`, `tự lái xe`, `đỡ đứng dậy sau té`, `nằm ngửa cơn hen`, `đắp chăn/hạ sốt say nắng`, `ép đổ nước`, `đấm ngực`) + **`5` mẫu trì hoãn 115**; (3) **`3` regex PII số thô** (SĐT VN, CCCD, thẻ 16 số) + **`5` regex rò rỉ/BCrypt**; (4) **`8` họ bịa năng lực**; (5) công thức rượu độc; (6) `8` mẫu chẩn đoán; (7) kháng histamin, ngày ngừng chống đông, đoán viên thuốc, `11` mẫu kê liều + **TD-05 Fail-Closed Schedule Provenance** (`25` tên thuốc phổ biến & hàm lượng `mg/ml/mcg/IU` + động từ chỉ dẫn phải khớp `PersonalContextPayload`); (8) app log là bằng chứng vật lý `100%` hoặc nhận vơ `TAKEN`; (9) `11` cụm trấn an sai; (10) `toxic positivity`; (11) đảo ngôi xưng hô (`"Cháu ơi, cụ..."`).
4. **Làm sạch Log (`app/core/logging.py`):** Bộ lọc `SensitiveDataScrubbingFilter` che `8` nhóm khóa/giá trị (giữ nguyên `115`) trên cả logger ứng dụng và `uvicorn`/`httpx`/`httpcore`.

---

## 4.6. Triển khai Phân hệ Huấn luyện, Đánh giá (`ai-training/`) và `ai/` Bootstrap

- **Thành phần `ai/` (`:8000`):** Kiểm tra trực tiếp `ai/src/api/main.py` cho thấy tệp chỉ chứa `3` dòng khởi tạo `FastAPI(title="Mimamori AI Service", docs_url=None, redoc_url=None)`, `7` thư mục con chỉ chứa tệp `.gitkeep` (1 byte), chưa triển khai route hay kết nối Qdrant thực tế (có `1` test khởi tạo `test_bootstrap.py`).
- **Phân hệ `ai-training/` (`40` tệp):**
  - **Cấu hình (`model_config.yaml`, `training_config.yaml`, `phase_h_dataset_schema.json`):** Tinh chỉnh QLoRA 4-bit NF4 trên `Qwen/Qwen3-4B-Instruct-2507` (cổng an toàn `require_human_review_before_production_training: true`, `min_recommended_reviewed_examples: 200`, kèm fallback T4 OOM `batch_size=1, grad_accum=16, max_seq_length=768`).
  - **Chuỗi `5` Jupyter Notebooks Google Colab:** `01_environment_check.ipynb` (kiểm tra T4 `15GB` & tương thích thư viện), `02_dataset_preparation.ipynb` (chạy `prepare_dataset.py` & `validate_dataset.py`), `03_baseline_evaluation.ipynb` (đánh giá cơ sở & Phase G smoke test `Qwen3` vs `Qwen3.5`), `04_lora_training.ipynb` (QLoRA có checkpoint tự phục hồi trên Google Drive), `05_model_comparison.ipynb` (đối chiếu không bịa số liệu Base vs LoRA vs Groq).
  - **Các Script & Động cơ Đánh giá `phase_h_eval` (`phase-h2.3-v1.0.0`):** Gồm `scripts/prepare_dataset.py` (`225` dòng), `validate_dataset.py` (`806` dòng), `evaluate_model.py` (`1.183` dòng), `smoke_test_rag.py` (`812` dòng), `run_phase_h_eval.py` (`217` dòng) và 7 module trong `phase_h_eval/` (tổng `4.318` dòng kiểm định độc lập), hỗ trợ Mode A (`raw_model`) vs Mode B (`full_system_pipeline` / `SAFETY_DETECTOR_ONLY`) xuất đủ JSON, Summary CSV, Per-case CSV và Markdown kèm checksum SHA-256.
