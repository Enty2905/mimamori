# CHƯƠNG 3: PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

Chương này đặc tả chi tiết các yêu cầu chức năng – phi chức năng, mô hình hóa ca sử dụng (Use Case), thiết kế kiến trúc triển khai tổng thể, lược đồ cơ sở dữ liệu quan hệ gồm **14 bảng**, hợp đồng **38 REST API endpoints** cùng **29 DTO**, thiết kế giao diện đa vai trò hỗ trợ trợ năng và các sơ đồ tuần tự của những luồng nghiệp vụ trọng yếu trong hệ thống **Mimamori AI**.

---

## 3.1. Phân tích yêu cầu hệ thống

### 3.1.1. Tác nhân hệ thống và Đặc tả yêu cầu chức năng

Hệ thống **Mimamori AI** phục vụ hai nhóm tác nhân người dùng trực tiếp và một tác nhân tự động nội bộ:

1. **Người cao tuổi (`ELDERLY`):** Người dùng chính nhận nhắc nhở, thực hiện điểm danh sức khỏe, xác nhận uống thuốc/nước/ngủ, tương tác với trợ lý AI bằng giọng nói hoặc ảnh thuốc, và phát tín hiệu cầu cứu khẩn cấp SOS.
2. **Người giám sát / Thân nhân (`CAREGIVER`):** Con cháu hoặc người chăm sóc theo dõi sức khỏe từ xa của một hoặc nhiều người cao tuổi đã liên kết, thiết lập phác đồ thuốc/sinh hoạt/bệnh lý và xử lý cảnh báo.
3. **Tác tử giám sát tự động (`CareAgentService`):** Tiến trình lập lịch nội bộ chạy chu kỳ mỗi 15 phút (`900.000 ms`) thực hiện quét bất thường và tổng hợp báo cáo ngày.

| Mã yêu cầu | Vai trò | Nhóm chức năng | Mô tả yêu cầu nghiệp vụ cốt lõi |
|:---|:---|:---|:---|
| **`FR-E01`** | Chung | Xác thực & Hồ sơ | Đăng ký/đăng nhập (username hoặc email), đăng nhập 1 chạm tài khoản mẫu (`ong_ba` / `con_gai`), đổi mật khẩu khi đang đăng nhập, khôi phục mật khẩu, sửa họ tên/SĐT/SĐT khẩn cấp/avatar |
| **`FR-E02`** | `ELDERLY` | Trang chủ & Nhắc nhở | Hiển thị trạng thái điểm danh hôm nay, lưới 6 thao tác nhanh, việc sắp tới (`Sắp tới`), thẻ báo chuông nổi bật khi có lịch thuốc/nước/ngủ đến giờ kèm nút xác nhận hoặc tạm tắt/bật chuông |
| **`FR-E03`** | `ELDERLY` | Quản lý thuốc & Sinh hoạt | Xem lịch thuốc theo giờ trong ngày, xác nhận `Đã uống`, tự thêm thuốc mới hoặc ngừng lịch thuốc, xem nhật ký 50 cữ gần nhất; theo dõi lượng nước `ml/L`, bấm `+1 ly` nhanh và xác nhận giờ đi ngủ |
| **`FR-E04`** | `ELDERLY` | Điểm danh sức khỏe | Hoàn thành quy trình 4 bước chọn thẻ lớn (`Tâm trạng`, `Thể trạng`, `Giấc ngủ`, `Ăn uống` + ghi chú tùy chọn), nhận phản hồi AI động viên tức thời |
| **`FR-E05`** | `ELDERLY` | Trợ lý AI Giọng nói & Ảnh | Trò chuyện văn bản, bấm micro nói tiếng Việt (tự fallback ghi âm đám mây), bật chế độ *Trò chuyện giọng nói liên tục*, nghe đọc lại câu trả lời (`0.8x/0.9x/1.0x`), chụp/chọn ảnh hộp thuốc hoặc đơn thuốc để hỏi AI |
| **`FR-E06`** | `ELDERLY` | Cầu cứu Khẩn cấp (SOS) | Nhấn nút `SOS Khẩn cấp`, thiết lập nhanh/chỉnh sửa SĐT người giám sát ngay trong hộp thoại xác nhận (`>= 8` chữ số), bắn cảnh báo mức `CRITICAL` và tự động mở trình quay số `tel:` gọi thẳng người giám sát |
| **`FR-E07`** | `ELDERLY` | Trợ năng hiển thị | Điều chỉnh cỡ chữ toàn ứng dụng qua 4 mức (`Nhỏ 90%`, `Tiêu chuẩn 100%`, `Lớn 115%`, `Rất lớn 130%`), chọn 1 trong 4 avatar hoạt hình ông/bà, xem số người thân đã kết nối |
| **`FR-C01`** | `CAREGIVER` | Liên kết gia đình | Tìm và liên kết tài khoản người cao tuổi theo username + vai trò quan hệ (`Bố`, `Mẹ`, `Ông`, `Bà`, `Người thân`), chuyển nhanh giữa nhiều người cao tuổi qua thanh chọn ngang, ngắt kết nối |
| **`FR-C02`** | `CAREGIVER` | Bảng điều khiển (Dashboard) | Tự động làm mới mỗi 10 giây hiển thị trạng thái tổng hợp (`NORMAL`, `REMINDER_REQUIRED`, `NEEDS_ATTENTION`), lý do cảnh báo, tỷ lệ % uống thuốc, điểm danh, nước & giấc ngủ, 4 cữ thuốc gần nhất, 3 cảnh báo đầu và tóm tắt AI |
| **`FR-C03`** | `CAREGIVER` | Quản lý đơn thuốc & Lịch uống | Xem lịch theo ngày (bước tiến/lùi + bộ chọn nhanh 7 ngày), nhật ký đã uống, tạo/sửa đơn thuốc với nhiều khung giờ, liều lượng, hướng dẫn, thời hạn dùng (`5/7/14/30 ngày` hoặc lâu dài) và ngừng thuốc |
| **`FR-C04`** | `CAREGIVER` | Thiết lập Sinh hoạt (Nước & Ngủ) | Bật/tắt nhắc nước & ngủ, chọn mục tiêu nước theo lít (`1.0L–2.0L`, gợi ý `1.3L–1.6L`), cỡ ly (`150/200/250/300ml`), khung giờ nhắc (kèm nút test `+1 phút`), giờ đi ngủ/thức dậy và số giờ ngủ mục tiêu (`6–10h`) |
| **`FR-C05`** | `CAREGIVER` | Theo dõi Bệnh lý & Tái khám | Thêm/sửa/xóa hồ sơ bệnh lý (`MONITORING`, `STABLE`, `WORSENING`, `RECOVERED`), mức độ (`MILD`, `MODERATE`, `SEVERE`), bác sĩ/phòng khám, ghi chú triệu chứng và lịch hẹn tái khám (`+7/+14/+30 ngày`) |
| **`FR-C06`** | `CAREGIVER` | Quản lý Cảnh báo | Xem huy hiệu số lượng cảnh báo chưa xử lý ở thanh tab (`99+`), lọc theo mức độ (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `UNRESOLVED`, `ALL`), xem chi tiết, ghi chú phiên xử lý và đánh dấu đã giải quyết |
| **`FR-C07`** | `CAREGIVER` | Giao diện Chế độ ban đêm | Bật/tắt trực tiếp *Minimalist Monochrome Dark Mode* từ nút Mặt trời/Mặt trăng trên header hoặc trong *Cài đặt hiển thị*, chọn 1 trong 4 avatar người trẻ (`Con gái`, `Con trai`, `Cháu gái`, `Cháu trai`) |

### 3.1.2. Đặc tả yêu cầu phi chức năng (NFR)

- **`NFR-01` (Hiệu năng & Thời gian chờ mạng):** Timeout mặc định phía ứng dụng di động là `25.000 ms` cho các API thường và `65.000 ms` riêng cho API phân tích ảnh thuốc (`medicine-image`) để phù hợp thời gian upload + poll PoW của DeepSeek (`read-timeout-seconds: 65`). Trên tầng AI Companion (`SafetyDetector`), độ trễ chặn tiền kiểm/hậu kiểm phải đáp ứng mức mili-giây (`< 50 ms`, $P_{95} < 25.000\text{ ms}$ tổng cộng).
- **`NFR-02` (Tính khả dụng và Tự phục hồi kết nối AI):** Đường ống sinh văn bản hỗ trợ fallback dây chuyền; đường ống Speech-to-Text tự chuyển đổi động cơ từ bản địa sang đám mây nếu thiếu dịch vụ Google/Apple; khi máy chủ mất kết nối hoàn toàn, màn hình Trợ lý AI có cơ chế phát hiện từ khóa khẩn cấp cục bộ hiển thị nút gọi `tel:115`.
- **`NFR-03` (An toàn dữ liệu và Bảo mật xác thực):** Toàn bộ API nghiệp vụ yêu cầu JWT `HS256` hợp lệ kèm kiểm tra liên kết gia đình (`existsByCaregiverIdAndElderlyId`); mật khẩu băm `BCrypt`; tệp âm thanh STT chỉ xử lý trên RAM không ghi đĩa; ảnh thuốc và audio giới hạn tối đa `10 MB`; `ai-service` kiểm tra khóa trường nghiêm ngặt `extra="forbid"`, từ chối chuỗi PII thô trong payload ngữ cảnh và che dấu tự động trong log.
- **`NFR-04` (Khả năng đọc và Tiếp cận cho người cao tuổi):** Kích thước chữ phóng đại đồng bộ đến `130%`, toàn bộ vùng chạm tối thiểu `>= 46–68 dp`, đầu ra văn bản từ tầng an toàn AI không chứa Markdown hoặc emoji gây nhiễu TTS.
- **`NFR-05` (Toàn vẹn lược đồ và Khả năng đóng gói):** Lược đồ MySQL do Flyway quản lý bất biến (`V1`–`V5`), Hibernate vận hành chế độ `validate`, toàn bộ hạ tầng lõi đóng gói tái lập qua Docker Compose.

### 3.1.3. Sơ đồ Ca sử dụng (Use Case Diagram)

```mermaid
flowchart TB
    Elderly(["👤 Người cao tuổi (ELDERLY)"])
    Caregiver(["👤 Người giám sát (CAREGIVER)"])
    Agent(["🤖 CareAgentService (Scheduler 15m)"])

    subgraph AuthSys["Phân hệ Xác thực & Hồ sơ"]
        UC_Auth["UC01: Đăng nhập / Đăng ký / Đổi mật khẩu"]
        UC_Acc["UC02: Chỉnh SĐT khẩn cấp, Avatar & Cỡ chữ 90–130%"]
        UC_Dark["UC03: Bật/tắt Chế độ ban đêm & Liên kết gia đình"]
    end

    subgraph CareSys["Phân hệ Theo dõi Thuốc, Sinh hoạt & Sức khỏe"]
        UC_MedE["UC04: Xem & xác nhận Đã uống thuốc / Thêm thuốc"]
        UC_MedC["UC05: Lập đơn thuốc, Lịch uống nước & Giấc ngủ từ xa"]
        UC_Routine["UC06: Bấm +1 ly nước / Xác nhận đi ngủ / Tắt chuông"]
        UC_Checkin["UC07: Điểm danh sức khỏe 4 bước"]
        UC_Cond["UC08: Quản lý Bệnh lý nền & Lịch tái khám"]
    end

    subgraph AISys["Phân hệ AI Đồng hành, Giọng nói & An toàn"]
        UC_Chat["UC09: Trò chuyện AI bằng chữ & Giọng nói liên tục (STT/TTS)"]
        UC_Vision["UC10: Chụp/chọn ảnh hộp thuốc hỏi AI Vision"]
        UC_SOS["UC11: Phát tín hiệu SOS & Gọi thẳng SĐT người giám sát"]
        UC_Alert["UC12: Xem Dashboard 10s, Nhận & Xử lý Cảnh báo"]
        UC_Eval["UC13: Đánh giá quên thuốc (>1h), thiếu điểm danh (>=18h)"]
    end

    Elderly --> UC_Auth
    Elderly --> UC_Acc
    Elderly --> UC_MedE
    Elderly --> UC_Routine
    Elderly --> UC_Checkin
    Elderly --> UC_Chat
    Elderly --> UC_Vision
    Elderly --> UC_SOS

    Caregiver --> UC_Auth
    Caregiver --> UC_Dark
    Caregiver --> UC_MedC
    Caregiver --> UC_Cond
    Caregiver --> UC_Alert

    Agent --> UC_Eval
    UC_SOS -.->|Sinh CareAlert CRITICAL| UC_Alert
    UC_Eval -.->|Sinh CareAlert & DailySummary| UC_Alert
    UC_MedE -.->|Gửi Notification đã uống| UC_Alert
```

---

## 3.2. Kiến trúc tổng thể và Kiến trúc triển khai Docker

### 3.2.1. Kiến trúc phần mềm đa tầng

Hệ thống áp dụng kiến trúc phân tách rõ giữa ứng dụng khách di động (**Mobile Client**), dịch vụ nghiệp vụ lõi (**Spring Boot Backend**), hệ quản trị dữ liệu (**MySQL + Redis**), cầu nối suy luận đám mây/web (**DeepSeek Proxy + Groq Cloud**) và phân hệ trí tuệ nhân tạo có kiểm soát (**Companion AI + RAG + Safety Guardrails**):

- **Mobile Client (`app/`):** Thuần túy giao tiếp REST qua `apiClient` (dùng `fetch` cho JSON và `XMLHttpRequest` cho `FormData` multipart để tránh lỗi boundary của React Native). Mọi nhắc nhở đến giờ được tính toán cục bộ trên đồng hồ thiết bị dựa theo lịch đồng bộ mỗi 10 giây từ Backend.
- **Backend Trung tâm (`backend/`):** Đóng vai trò "Single Source of Truth" cho dữ liệu người dùng, quan hệ gia đình, thuốc, sinh hoạt, bệnh lý và cảnh báo. Đồng thời làm *Orchestrator* bảo mật: che giấu API key Groq/DeepSeek khỏi thiết bị di động, đính kèm lịch sử chat/hồ sơ ngữ cảnh và lưu trữ kết quả.
- **Hạ tầng Docker (`docker/docker-compose.yml`):** Định nghĩa 5 container kết nối trên mạng bridge `mimamori-net`:
  1. `mysql:8.4` (`mimamori-mysql-1`, port host `3307 -> 3306`, volume `mysql_data`, healthcheck `mysqladmin ping`).
  2. `redis:8.8-alpine` (`mimamori-redis-1`, port `6379`, healthcheck `redis-cli ping`).
  3. `qdrant/qdrant:latest` (`mimamori-qdrant-1`, ports `6333`, `6334`, volume `qdrant_data`).
  4. `ai` (`mimamori-ai-1`, build từ `e:\mimamori\ai\`, port `8000`) — hiện đóng vai trò container bootstrap giữ chỗ `:8000` (`0` route nghiệp vụ, `qdrant-client` chưa gắn code).
  5. `backend` (`mimamori-backend-1`, build từ `e:\mimamori\backend\`, port `8080`, phụ thuộc `mysql` healthy, `redis` healthy và `ai` started; nhận biến môi trường `SPRING_DATASOURCE_URL`, `AI_SERVICE_URL=http://ai:8000`, `GROQ_API_KEY`, v.v.).

```mermaid
flowchart TB
    subgraph Device["Thiết bị Di động Android / iOS (LAN IP / Expo Dev Client)"]
        APP["Mimamori App :8081 (Metro)<br/>SecureStore JWT • Expo Audio/Speech/Camera"]
    end

    subgraph HostNet["Mạng Docker Compose (mimamori-net) & Dịch vụ Host"]
        subgraph Docker["Docker Containers"]
            BE["backend (Spring Boot 4.1)<br/>Port 8080:8080"]
            MYSQL[("mysql 8.4<br/>Host 3307 -> 3306")]
            REDIS[("redis 8.8-alpine<br/>Port 6379:6379")]
            AIBOX["ai (FastAPI Skeleton)<br/>Port 8000:8000"]
            QDRANT[("qdrant/qdrant<br/>Ports 6333, 6334")]
        end
        DSPROXY["deepseek/ Web Proxy<br/>Host Port 8001 (PoW + Vision + SSE)"]
        AISVC["ai-service/ (Standalone Companion AI)<br/>Port 8001 (khi chạy độc lập) + ChromaDB"]
    end

    subgraph Cloud["Dịch vụ AI Đám mây Bên ngoài"]
        DSWEB["chat.deepseek.com<br/>PoW DeepSeekHashV1 + File API + Completion SSE"]
        GROQAPI["api.groq.com/openai/v1<br/>Whisper-v3-turbo / gpt-oss-120b / 20b"]
    end

    APP -->|"HTTP REST :8080<br/>(Timeout 25s / Vision 65s)"| BE
    APP -.->|"tel: Quay số trực tiếp"| TEL["Trình gọi điện OS"]
    BE --> MYSQL
    BE -.-> REDIS
    BE -.->|"AI_SERVICE_URL :8000<br/>/api/companion/chat"| AIBOX
    AIBOX -.-> QDRANT
    BE -->|"DEEPSEEK_URL :8001<br/>/chat & /chat-vision"| DSPROXY
    BE -->|"HTTPS Bearer<br/>/chat/completions & /audio/transcriptions"| GROQAPI
    DSPROXY -->|HTTPS Cookie/Token/PoW| DSWEB
    AISVC -.->|"Mục tiêu tích hợp H2.4.4<br/>/api/v1/companion/chat"| BE
```

> **Lưu ý kiến trúc triển khai thực tế:** Cả `deepseek/main.py` và `ai-service/app/core/config.py` đều có cổng mặc định là `8001`. Khi vận hành song song trên cùng một máy chủ host (không qua Docker container riêng biệt), hai dịch vụ này cần cấp phát cổng phân biệt (ví dụ `deepseek` giữ `8001` cho luồng Vision/Chat hiện hành của Backend, còn `ai-service` cấu hình qua biến `MIMAMORI_AI_PORT=8002` hoặc hợp nhất vào container `ai:8000`).

---

## 3.3. Thiết kế Cơ sở dữ liệu (14 Bảng quan hệ & Sơ đồ ERD)

Cơ sở dữ liệu **MySQL 8.4** sử dụng bảng mã **`utf8mb4`** và collation **`utf8mb4_unicode_ci`**, động cơ lưu trữ `InnoDB` hỗ trợ toàn vẹn khóa ngoại. Lược đồ tiến hóa qua 5 tập lệnh Flyway (`V1`–`V5`), đạt tổng cộng **14 bảng** ở trạng thái hiện hành.

### 3.3.1. Sơ đồ Thực thể – Liên kết (ERD)

```mermaid
erDiagram
    users ||--o{ family_relationships : "caregiver_id / elderly_id"
    users ||--o{ medications : "elderly_id"
    medications ||--o{ medication_schedules : "medication_id"
    medications ||--o{ medication_logs : "medication_id"
    medication_schedules ||--o{ medication_logs : "schedule_id (SET NULL)"
    users ||--o{ medication_logs : "elderly_id"
    users ||--o{ daily_checkins : "elderly_id"
    users ||--o{ conversations : "elderly_id"
    conversations ||--o{ chat_messages : "conversation_id"
    users ||--o{ care_alerts : "elderly_id / caregiver_id"
    users ||--o{ daily_summaries : "elderly_id"
    users ||--o{ notifications : "user_id"
    users ||--o{ health_conditions : "elderly_id / created_by_id"
    users ||--o| care_routines : "elderly_id (1-1 UNIQUE)"
    users ||--o{ care_routine_logs : "elderly_id"

    users {
        bigint id PK
        varchar username UK
        varchar email UK
        varchar password_hash
        varchar full_name
        varchar role
        varchar phone
        varchar emergency_contact
        varchar avatar_url
        varchar language_preference
    }

    family_relationships {
        bigint id PK
        bigint caregiver_id FK
        bigint elderly_id FK
        varchar relationship_type
        varchar status
        boolean can_view_conversations
    }

    medications {
        bigint id PK
        bigint elderly_id FK
        varchar name
        varchar dosage
        text instructions
        date start_date
        date end_date
        boolean is_active
    }

    medication_schedules {
        bigint id PK
        bigint medication_id FK
        time reminder_time
        varchar dosage_amount
        varchar days_of_week
    }

    medication_logs {
        bigint id PK
        bigint schedule_id FK
        bigint medication_id FK
        bigint elderly_id FK
        datetime scheduled_time
        datetime taken_time
        varchar status
        text notes
    }

    care_routines {
        bigint id PK
        bigint elderly_id UK
        bigint configured_by_id FK
        int water_target_cups
        int water_target_ml
        int water_cup_ml
        varchar water_reminder_times
        varchar bedtime_time
        varchar wakeup_time
        double sleep_target_hours
        boolean water_enabled
        boolean sleep_enabled
    }

    care_routine_logs {
        bigint id PK
        bigint elderly_id FK
        date routine_date
        varchar routine_type
        varchar scheduled_time
        varchar status
        datetime completed_at
        text note
    }

    daily_checkins {
        bigint id PK
        bigint elderly_id FK
        date checkin_date
        varchar mood
        varchar physical_health
        varchar sleep_quality
        varchar appetite
        boolean concerning_flag
        text ai_analysis_summary
    }

    health_conditions {
        bigint id PK
        bigint elderly_id FK
        bigint created_by_id FK
        varchar condition_name
        varchar status
        varchar severity
        date record_date
        date next_checkup_date
        varchar doctor_or_clinic
    }

    conversations {
        bigint id PK
        bigint elderly_id FK
        varchar title
        timestamp last_message_at
    }

    chat_messages {
        bigint id PK
        bigint conversation_id FK
        varchar sender
        varchar message_type
        text content
        mediumtext image_base64
        varchar image_mime_type
        int tokens_used
    }

    care_alerts {
        bigint id PK
        bigint elderly_id FK
        bigint caregiver_id FK
        varchar alert_type
        varchar severity
        text description
        boolean is_read
        boolean is_resolved
        datetime resolved_at
    }

    daily_summaries {
        bigint id PK
        bigint elderly_id FK
        date summary_date
        double medication_adherence_rate
        text checkin_summary
        int alert_count
        text ai_health_note
    }

    notifications {
        bigint id PK
        bigint user_id FK
        varchar title
        text body
        varchar type
        bigint reference_id
        boolean is_read
    }
```

### 3.3.2. Tiến hóa lược đồ qua Flyway (`V1`–`V5`)

- **`V1__init_schema.sql`:** Khởi tạo 11 bảng cốt lõi (`users`, `family_relationships`, `medications`, `medication_schedules`, `medication_logs`, `daily_checkins`, `conversations`, `chat_messages`, `care_alerts`, `daily_summaries`, `notifications`).
- **`V2__health_conditions.sql`:** Bổ sung bảng `health_conditions` phục vụ quản lý bệnh mạn tính và lịch hẹn tái khám.
- **`V3__care_routines.sql`:** Bổ sung hai bảng `care_routines` (cấu hình uống nước & giấc ngủ `1-1` theo `elderly_id`) và `care_routine_logs` (khung giờ `WATER`/`SLEEP` hằng ngày với khóa duy nhất `uq_routine_slot`).
- **`V4__care_routine_hydration_liters.sql`:** Nâng cấp từ đếm cốc thô sang quy chuẩn thể tích bằng cách thêm `water_target_ml` (`DEFAULT 1400`) và `water_cup_ml` (`DEFAULT 200`), tự động chuyển đổi các cấu hình cũ `water_target_cups = 8` về chuẩn `7` ly x `200ml` = `1400ml` (hoặc kẹp trong dải `[600, 3000]`).
- **`V5__chat_message_image.sql`:** Mở rộng `chat_messages` hỗ trợ tin nhắn ảnh thuốc bằng 3 cột `message_type` (`DEFAULT 'TEXT'`), `image_base64` (`MEDIUMTEXT`), và `image_mime_type` (`VARCHAR(64)`).

### 3.3.3. Từ điển Dữ liệu Chi tiết (Data Dictionary — 14 Bảng)

#### 1. Bảng `users` (Người dùng: Người cao tuổi & Người giám sát)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh duy nhất người dùng |
| 2 | `username` | `VARCHAR(50)` | `NOT NULL, UNIQUE, INDEX(idx_users_username)` | Tên đăng nhập (`3–50` ký tự) |
| 3 | `email` | `VARCHAR(100)` | `NOT NULL, UNIQUE, INDEX(idx_users_email)` | Địa chỉ email đăng nhập/khôi phục |
| 4 | `password_hash` | `VARCHAR(255)` | `NOT NULL` | Mật khẩu đã băm bằng `BCryptPasswordEncoder` |
| 5 | `full_name` | `VARCHAR(100)` | `NOT NULL` | Họ và tên hiển thị |
| 6 | `role` | `VARCHAR(20)` | `NOT NULL, INDEX(idx_users_role)` | Vai trò: `'ELDERLY'` hoặc `'CAREGIVER'` |
| 7 | `phone` | `VARCHAR(20)` | `NULL` | Số điện thoại liên hệ cá nhân |
| 8 | `emergency_contact` | `VARCHAR(100)` | `NULL` | Số điện thoại khẩn cấp (ưu tiên gọi thẳng khi SOS) |
| 9 | `avatar_url` | `VARCHAR(255)` | `NULL` | Mã preset avatar hoạt hình hoặc URL HTTP(S) |
| 10 | `language_preference` | `VARCHAR(10)` | `NULL, DEFAULT 'vi'` | Ngôn ngữ ưa thích |
| 11 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo tài khoản |
| 12 | `updated_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP ON UPDATE` | Thời điểm cập nhật gần nhất |

#### 2. Bảng `family_relationships` (Liên kết Người giám sát – Người cao tuổi)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Khóa chính quan hệ |
| 2 | `caregiver_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_rel_caregiver)` | ID người giám sát (cùng `elderly_id` tạo `UNIQUE uq_family_pair`) |
| 3 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_rel_elderly)` | ID người cao tuổi được theo dõi |
| 4 | `relationship_type` | `VARCHAR(50)` | `DEFAULT 'FAMILY'` | Quan hệ (`Bố`, `Mẹ`, `Ông`, `Bà`, `FAMILY`...) |
| 5 | `status` | `VARCHAR(20)` | `DEFAULT 'ACCEPTED'` | `PENDING`, `ACCEPTED`, `REJECTED` |
| 6 | `can_view_conversations` | `BOOLEAN` | `DEFAULT TRUE` | Cờ cho phép người giám sát xem lịch sử trò chuyện AI |
| 7 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo liên kết |
| 8 | `updated_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP ON UPDATE` | Thời điểm cập nhật |

#### 3. Bảng `medications` (Đơn thuốc / Danh mục thuốc)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh đơn thuốc |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_med_elderly)` | Chủ sở hữu đơn thuốc |
| 3 | `name` | `VARCHAR(100)` | `NOT NULL` | Tên thuốc |
| 4 | `dosage` | `VARCHAR(50)` | `NOT NULL` | Liều dùng mô tả (vd. `1 viên`, `1/2 viên`) |
| 5 | `instructions` | `TEXT` | `NULL` | Hướng dẫn dùng (vd. `Sau ăn 15 phút`) |
| 6 | `start_date` | `DATE` | `NOT NULL` | Ngày bắt đầu uống |
| 7 | `end_date` | `DATE` | `NULL` | Ngày kết thúc (`NULL` nếu dùng lâu dài) |
| 8 | `is_active` | `BOOLEAN` | `DEFAULT TRUE` | Trạng thái hoạt động (xóa mềm đặt `FALSE`) |
| 9–10 | `created_at`, `updated_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Dấu thời gian |

#### 4. Bảng `medication_schedules` (Khung giờ nhắc thuốc hằng ngày)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh khung giờ |
| 2 | `medication_id` | `BIGINT` | `NOT NULL, FK -> medications(id) CASCADE, INDEX(idx_sched_med)` | Tham chiếu đơn thuốc |
| 3 | `reminder_time` | `TIME` | `NOT NULL, INDEX(idx_sched_time)` | Giờ uống trong ngày (`HH:mm:ss`) |
| 4 | `dosage_amount` | `VARCHAR(50)` | `NULL` | Liều lượng riêng cho cữ |
| 5 | `days_of_week` | `VARCHAR(20)` | `DEFAULT 'DAILY'` | Tần suất (`DAILY` hoặc thứ) |
| 6 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo |

#### 5. Bảng `medication_logs` (Nhật ký các cữ uống thuốc thực tế)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh bản ghi cữ thuốc |
| 2 | `schedule_id` | `BIGINT` | `NULL, FK -> medication_schedules(id) SET NULL` | Tham chiếu khung giờ (đặt `NULL` khi sửa lịch giữ lịch sử) |
| 3 | `medication_id` | `BIGINT` | `NOT NULL, FK -> medications(id) CASCADE` | Đơn thuốc tương ứng |
| 4 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_log_elderly_scheduled)` | Người cao tuổi uống thuốc |
| 5 | `scheduled_time` | `DATETIME` | `NOT NULL, INDEX(idx_log_elderly_scheduled)` | Ngày-giờ dự kiến uống |
| 6 | `taken_time` | `DATETIME` | `NULL` | Thời điểm thực tế xác nhận |
| 7 | `status` | `VARCHAR(20)` | `DEFAULT 'PENDING', INDEX(idx_log_status)` | `PENDING`, `TAKEN`, `MISSED`, `SKIPPED` |
| 8 | `notes` | `TEXT` | `NULL` | Ghi chú lúc xác nhận |
| 9 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Dấu thời gian tạo bản ghi |

#### 6. Bảng `daily_checkins` (Điểm danh sức khỏe hằng ngày)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh điểm danh |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_checkin_elderly_date)` | Người cao tuổi điểm danh |
| 3 | `checkin_date` | `DATE` | `NOT NULL, UNIQUE uq_elderly_date(elderly_id, checkin_date)` | Mỗi người tối đa 1 bản ghi/ngày (gửi lại cùng ngày sẽ cập nhật) |
| 4 | `mood` | `VARCHAR(20)` | `NOT NULL` | `EXCELLENT`, `GOOD`, `OKAY`, `TIRED`, `POOR` |
| 5 | `physical_health` | `VARCHAR(50)` | `NOT NULL` | `GOOD`, `TIRED`, `PAIN`, `DIZZY` |
| 6 | `sleep_quality` | `VARCHAR(20)` | `NOT NULL` | `GOOD`, `NORMAL`, `POOR`, `INSOMNIA` |
| 7 | `appetite` | `VARCHAR(20)` | `NOT NULL` | `GOOD`, `NORMAL`, `POOR` |
| 8 | `notes` | `TEXT` | `NULL` | Chia sẻ thêm của người cao tuổi |
| 9 | `concerning_flag` | `BOOLEAN` | `DEFAULT FALSE, INDEX(idx_checkin_concern)` | Cờ bất thường tự động tính ở `CheckInService` |
| 10 | `ai_analysis_summary` | `TEXT` | `NULL` | Lời động viên 1–2 câu từ DeepSeek/Groq |
| 11 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo |

#### 7. Bảng `conversations` (Phiên hội thoại với Trợ lý AI)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh cuộc hội thoại |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_conv_elderly)` | Chủ cuộc hội thoại |
| 3 | `title` | `VARCHAR(100)` | `DEFAULT 'Hội thoại với Trợ lý AI'` | Tiêu đề hội thoại |
| 4–5 | `last_message_at`, `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Mốc tin nhắn cuối và khởi tạo |

#### 8. Bảng `chat_messages` (Tin nhắn văn bản & ảnh thuốc — sau `V5`)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh tin nhắn |
| 2 | `conversation_id` | `BIGINT` | `NOT NULL, FK -> conversations(id) CASCADE, INDEX(idx_msg_conv_time)` | Hội thoại chứa tin nhắn |
| 3 | `sender` | `VARCHAR(20)` | `NOT NULL` | `USER`, `AI`, `SYSTEM` |
| 4 | `message_type` | `VARCHAR(30)` | `NOT NULL, DEFAULT 'TEXT'` | `TEXT` hoặc `MEDICINE_IMAGE` (thêm ở V5) |
| 5 | `content` | `TEXT` | `NOT NULL` | Nội dung câu hỏi hoặc phản hồi AI |
| 6 | `image_base64` | `MEDIUMTEXT` | `NULL` | Ảnh thu nhỏ thumbnail `<= 480px` JPEG (thêm ở V5) |
| 7 | `image_mime_type` | `VARCHAR(64)` | `NULL` | Kiểu MIME của ảnh lưu trữ (thêm ở V5) |
| 8 | `tokens_used` | `INT` | `DEFAULT 0` | Số token tiêu thụ (nếu có) |
| 9 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP, INDEX(idx_msg_conv_time)` | Thời điểm gửi |

#### 9. Bảng `care_alerts` (Cảnh báo chăm sóc & SOS)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Định danh cảnh báo |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_alert_elderly)` | Người cao tuổi liên quan |
| 3 | `caregiver_id` | `BIGINT` | `NULL, FK -> users(id) SET NULL, INDEX(idx_alert_caregiver)` | Người giám sát phụ trách |
| 4 | `alert_type` | `VARCHAR(50)` | `NOT NULL` | `MISSED_MEDICATION`, `MISSED_CHECKIN`, `CHECKIN_CONCERN`, `SYSTEM_NOTIFICATION` |
| 5 | `severity` | `VARCHAR(20)` | `NOT NULL` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| 6 | `description` | `TEXT` | `NOT NULL` | Mô tả chi tiết cảnh báo |
| 7–8 | `is_read`, `is_resolved` | `BOOLEAN` | `DEFAULT FALSE, INDEX(idx_alert_status)` | Trạng thái đã xem / đã xử lý |
| 9 | `resolved_at` | `DATETIME` | `NULL` | Thời điểm người giám sát xác nhận xử lý |
| 10 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm phát sinh |

#### 10. Bảng `daily_summaries` (Báo cáo tổng hợp hằng ngày của CareAgent)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Khóa chính |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_summary_date)` | Người cao tuổi |
| 3 | `summary_date` | `DATE` | `NOT NULL, UNIQUE uq_summary_elderly_date(elderly_id, summary_date)` | Ngày tổng kết |
| 4 | `medication_adherence_rate` | `DOUBLE` | `DEFAULT 1.0` | Tỷ lệ tuân thủ thuốc trong ngày `[0.0, 1.0]` |
| 5 | `checkin_summary` | `TEXT` | `NULL` | Tóm tắt điểm danh |
| 6 | `alert_count` | `INT` | `DEFAULT 0` | Số vấn đề cần chú ý (`missedCount + checkinConcern`) |
| 7 | `ai_health_note` | `TEXT` | `NULL` | Nhận xét tổng hợp của CareAgent |
| 8 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo |

#### 11. Bảng `notifications` (Thông báo trong ứng dụng)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Khóa chính |
| 2 | `user_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_notif_user)` | Người nhận thông báo |
| 3 | `title` | `VARCHAR(150)` | `NOT NULL` | Tiêu đề thông báo |
| 4 | `body` | `TEXT` | `NOT NULL` | Nội dung chi tiết |
| 5 | `type` | `VARCHAR(50)` | `NOT NULL` | `REMINDER`, `ALERT`, `CHECKIN`, `SYSTEM` |
| 6 | `reference_id` | `BIGINT` | `NULL` | ID bản ghi gốc (`CareAlert`, `MedicationLog`, `CareRoutineLog`...) |
| 7 | `is_read` | `BOOLEAN` | `DEFAULT FALSE, INDEX(idx_notif_user)` | Cờ đã đọc |
| 8 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo |

#### 12. Bảng `health_conditions` (Bệnh lý nền & Lịch tái khám — `V2`)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Khóa chính |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_hc_elderly_date)` | Người cao tuổi |
| 3 | `created_by_id` | `BIGINT` | `NULL, FK -> users(id) SET NULL` | Người ghi nhận (ông/bà hoặc con cháu) |
| 4 | `condition_name` | `VARCHAR(150)` | `NOT NULL` | Tên bệnh lý (vd. *Tăng huyết áp*) |
| 5 | `status` | `VARCHAR(30)` | `NOT NULL, DEFAULT 'MONITORING', INDEX(idx_hc_status)` | `STABLE`, `MONITORING`, `WORSENING`, `RECOVERED` |
| 6 | `severity` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'MODERATE'` | `MILD`, `MODERATE`, `SEVERE` |
| 7 | `record_date` | `DATE` | `NOT NULL, INDEX(idx_hc_elderly_date)` | Ngày ghi nhận |
| 8 | `next_checkup_date` | `DATE` | `NULL` | Ngày hẹn tái khám tiếp theo |
| 9 | `doctor_or_clinic` | `VARCHAR(150)` | `NULL` | Bác sĩ hoặc phòng khám phụ trách |
| 10 | `symptoms_or_notes` | `TEXT` | `NULL` | Triệu chứng và ghi chú lâm sàng |
| 11–12 | `created_at`, `updated_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Dấu thời gian |

#### 13. Bảng `care_routines` (Cấu hình Uống nước & Giấc ngủ — `V3 + V4`)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Khóa chính |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, UNIQUE, FK -> users(id) CASCADE, INDEX(idx_cr_elderly)` | Mỗi người cao tuổi có đúng 1 cấu hình |
| 3 | `configured_by_id` | `BIGINT` | `NULL, FK -> users(id) SET NULL` | Người thiết lập cấu hình gần nhất |
| 4 | `water_target_cups` | `INT` | `NOT NULL` (DDL V3: `8`; V4 & JPA: `7`) | Số ly mục tiêu suy dẫn từ thể tích |
| 5 | `water_target_ml` | `INT` | `NOT NULL, DEFAULT 1400` (V4) | Lượng nước lọc mục tiêu mỗi ngày (`600–4000 ml`) |
| 6 | `water_cup_ml` | `INT` | `NOT NULL, DEFAULT 200` (V4) | Dung tích mỗi ly chuẩn (`50–1000 ml`) |
| 7 | `water_reminder_times` | `VARCHAR(255)` | `NOT NULL, DEFAULT '08:00,10:30,14:00,16:30,20:00'` | Chuỗi giờ nhắc `HH:mm` phân tách bằng dấu phẩy |
| 8 | `bedtime_time` | `VARCHAR(10)` | `NOT NULL, DEFAULT '21:30'` | Giờ nhắc đi ngủ |
| 9 | `wakeup_time` | `VARCHAR(10)` | `NOT NULL, DEFAULT '06:00'` | Giờ thức dậy dự kiến |
| 10 | `sleep_target_hours` | `DOUBLE` | `NOT NULL, DEFAULT 8.0` | Số giờ ngủ mục tiêu `(0, 24.0]` |
| 11–12 | `water_enabled`, `sleep_enabled` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Bật/tắt nhắc nước và nhắc ngủ |
| 13–14 | `created_at`, `updated_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Dấu thời gian |

#### 14. Bảng `care_routine_logs` (Nhật ký khung giờ Nước uống & Giấc ngủ — `V3`)
| STT | Tên cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả & Ghi chú |
|---:|:---|:---|:---|:---|
| 1 | `id` | `BIGINT` | `PK, AUTO_INCREMENT, NOT NULL` | Khóa chính |
| 2 | `elderly_id` | `BIGINT` | `NOT NULL, FK -> users(id) CASCADE, INDEX(idx_crl_elderly_date)` | Người cao tuổi |
| 3 | `routine_date` | `DATE` | `NOT NULL, UNIQUE uq_routine_slot` | Ngày áp dụng |
| 4 | `routine_type` | `VARCHAR(20)` | `NOT NULL, UNIQUE uq_routine_slot, INDEX(idx_crl_type_status)` | `'WATER'` hoặc `'SLEEP'` |
| 5 | `scheduled_time` | `VARCHAR(10)` | `NOT NULL, UNIQUE uq_routine_slot` | `'HH:mm'` hoặc `'EXTRA-<n>'` cho ly uống thêm |
| 6 | `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'PENDING', INDEX(idx_crl_type_status)` | `'PENDING'`, `'COMPLETED'`, `'SKIPPED'` |
| 7 | `completed_at` | `DATETIME` | `NULL` | Thời điểm hoàn thành |
| 8 | `note` | `TEXT` | `NULL` | Ghi chú |
| 9 | `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo |

---

## 3.4. Thiết kế API, DTO và Cơ chế Bảo mật – Kiểm soát Dữ liệu

### 3.4.1. Chuẩn phản hồi `ApiResponse<T>` và Danh mục 38 REST Endpoints (Backend)

Mọi phản hồi từ 12 Spring Boot Controllers đều được chuẩn hóa qua lớp bao gói `com.mimamori.common.ApiResponse<T>`:
```json
{
  "success": true,
  "message": "Success",
  "data": { ... },
  "timestamp": "2026-11-26T03:00:00Z"
}
```

Cơ chế bảo mật trong `SecurityConfig.java` mở công khai (`permitAll`) cho `/api/auth/**`, `/actuator/**`, `/v3/api-docs/**`, `/swagger-ui/**` và yêu cầu mã JWT Bearer hợp lệ cho toàn bộ các endpoint còn lại thông qua `JwtAuthFilter`. *(Ghi chú thiết kế: `/api/auth/me` và `/api/auth/change-password` nằm dưới tiền tố `/api/auth/**` nên cho phép qua filter ở tầng HTTP nhưng vẫn đọc `@AuthenticationPrincipal Long userId` ở tầng Controller.)*

| Controller | Phương thức & Đường dẫn | Xác thực & Phân quyền | DTO Vào / Tham số | DTO Ra (`data`) |
|:---|:---|:---|:---|:---|
| **`AuthController`** | `POST /api/auth/register` | Công khai (`@Valid`) | `RegisterRequest` | `AuthResponse` |
| | `POST /api/auth/login` | Công khai (`@Valid`) | `LoginRequest` | `AuthResponse` |
| | `GET /api/auth/me` | `@AuthenticationPrincipal userId` | — | `UserDto` |
| | `POST /api/auth/change-password` | `@AuthenticationPrincipal userId` (`@Valid`) | `ChangePasswordRequest` | `Void` |
| | `POST /api/auth/forgot-password` | Công khai (`@Valid`) | `ForgotPasswordRequest` | `Void` |
| **`UserController`** | `GET /api/users/me` | JWT | — | `UserDto` |
| | `PUT /api/users/me` | JWT | `UserDto` (`fullName`, `phone`, `emergencyContact`, `avatarUrl`, `languagePreference`) | `UserDto` |
| **`FamilyController`** | `POST /api/family/link` | JWT (`CAREGIVER`, `@Valid`) | `LinkFamilyRequest` (`elderlyUsername`, `relationshipType`) | `FamilyMemberDto` |
| | `GET /api/family/members` | JWT (`ELDERLY` hoặc `CAREGIVER`) | — | `List<FamilyMemberDto>` |
| | `DELETE /api/family/link/{id}` | JWT (Thành viên của liên kết) | Path `id` | `Void` |
| **`DashboardController`** | `GET /api/dashboard/overview` | JWT + Kiểm tra liên kết | `?elderlyId` (tùy chọn với Caregiver) | `DashboardOverviewDto` |
| **`ConversationController`** | `GET /api/conversations/active` | JWT (`ELDERLY`) | — | `ConversationDto` |
| | `POST /api/conversations/{id}/messages` | JWT (Chủ hội thoại) | `ChatMessageRequest` | `ChatMessageDto` |
| | `POST /api/conversations/{id}/medicine-image` | JWT (Chủ hội thoại, `application/json`) | `ChatMessageRequest` (`imageBase64`, `mimeType`, `content`) | `ChatMessageDto` |
| | `POST /api/conversations/{id}/medicine-image` | JWT (Chủ hội thoại, `multipart/form-data`) | `image` (`MultipartFile`), `question`, `content` | `ChatMessageDto` |
| | `GET /api/conversations/{id}/messages` | JWT (Chủ hoặc Caregiver có `canViewConversations`) | Path `id` | `List<ChatMessageDto>` |
| **`CheckInController`** | `POST /api/checkins` | JWT (`ELDERLY`, `@Valid`) | `DailyCheckInRequest` | `DailyCheckInDto` |
| | `GET /api/checkins/today` | JWT + Kiểm tra liên kết | `?elderlyId` | `DailyCheckInDto` |
| | `GET /api/checkins/history` | JWT + Kiểm tra liên kết | `?elderlyId` | `List<DailyCheckInDto>` |
| **`HealthConditionController`** | `GET /api/health-conditions` | JWT + Kiểm tra liên kết | `?elderlyId` | `List<HealthConditionDto>` |
| | `POST /api/health-conditions` | JWT (`ELDERLY` hoặc Caregiver liên kết, `@Valid`) | `CreateHealthConditionRequest` | `HealthConditionDto` |
| | `PUT /api/health-conditions/{id}` | JWT (Chủ hoặc Caregiver liên kết, `@Valid`) | `CreateHealthConditionRequest` | `HealthConditionDto` |
| | `DELETE /api/health-conditions/{id}` | JWT (Chủ hoặc Caregiver liên kết) | Path `id` | `Void` |
| **`MedicationController`** | `POST /api/medications` | JWT (Chủ hoặc Caregiver liên kết, `@Valid`) | `CreateMedicationRequest` | `MedicationDto` |
| | `GET /api/medications` | JWT + Kiểm tra liên kết | `?elderlyId` | `List<MedicationDto>` |
| | `GET /api/medications/today` | JWT + Kiểm tra liên kết | `?elderlyId` | `List<MedicationLogDto>` |
| | `POST /api/medications/logs/{id}/confirm` | JWT (Chủ hoặc Caregiver liên kết) | `ConfirmMedicationRequest` | `MedicationLogDto` |
| | `GET /api/medications/history` | JWT + Kiểm tra liên kết | `?elderlyId` | `List<MedicationLogDto>` |
| | `PUT /api/medications/{id}` | JWT (Chủ hoặc Caregiver liên kết, `@Valid`) | `CreateMedicationRequest` | `MedicationDto` |
| | `DELETE /api/medications/{id}` | JWT (Chủ hoặc Caregiver liên kết) | Path `id` | `Void` |
| **`CareRoutineController`** | `GET /api/routines/today` | JWT + Kiểm tra liên kết | `?elderlyId` | `DailyRoutineOverviewDto` |
| | `PUT /api/routines/config` | JWT + Kiểm tra liên kết | `?elderlyId`, `CareRoutineConfigRequest` | `DailyRoutineOverviewDto` |
| | `POST /api/routines/logs/{id}/confirm` | JWT (Chủ hoặc Caregiver liên kết) | `ConfirmCareRoutineRequest` | `DailyRoutineOverviewDto` |
| | `POST /api/routines/water/quick-add` | JWT + Kiểm tra liên kết | `?elderlyId`, `ConfirmCareRoutineRequest` | `DailyRoutineOverviewDto` |
| **`AlertController`** | `GET /api/alerts` | JWT (`caregiverId` hoặc `elderlyId`) | — | `List<CareAlertDto>` |
| | `POST /api/alerts/sos` | JWT (`ELDERLY`) | `Map<String, String>` (`message` tùy chọn) | `CareAlertDto` |
| | `PUT /api/alerts/{id}/read` | JWT (Đọc trạng thái) | Path `id` | `CareAlertDto` |
| | `PUT /api/alerts/{id}/resolve` | JWT (Đánh dấu đã xử lý) | Path `id` | `CareAlertDto` |
| **`NotificationController`** | `GET /api/notifications` | JWT | — | `List<NotificationDto>` |
| | `PUT /api/notifications/{id}/read` | JWT (Đúng `userId` sở hữu) | Path `id` | `Void` |
| **`SpeechController`** | `POST /api/speech/transcribe` | JWT (`multipart/form-data`) | `audio` (`MultipartFile`), `language` (`"vi"`) | `SpeechTranscriptionResponse` |

Tổng cộng toàn bộ Backend định nghĩa **29 lớp DTO** thuộc 8 gói chức năng (`userprofile`, `conversation`, `health`, `medication`, `routine`, `notification`, `agent`, `speech`) cùng các ràng buộc kiểm tra dữ liệu đầu vào tại cả annotation (`@Valid`) và logic dịch vụ (vd. dải nước `waterTargetMl` trong `[600, 4000]`, cỡ ly `waterCupMl` trong `[50, 1000]`, tổng chuỗi `waterReminderTimes <= 255` ký tự, số giờ ngủ trong `(0, 24.0]`).

### 3.4.2. Đặc tả Mã lỗi HTTP chuẩn hóa qua `GlobalExceptionHandler`

| Mã HTTP | Tình huống phát sinh trong mã nguồn Backend | Phản hồi mẫu (`ApiResponse`) |
|:---:|:---|:---|
| **`400`** | Sai validate `@Valid` (`MethodArgumentNotValidException`), thiếu trường bắt buộc, mật khẩu `< 6` ký tự, trùng username/email khi đăng ký, trùng liên kết gia đình, tham số `CareRoutineConfigRequest` ngoài dải, ảnh/audio rỗng hoặc sai định dạng | `success=false`, `message="Validation failed"` (kèm map lỗi field) hoặc thông báo tiếng Việt cụ thể |
| **`401`** | Sai tên đăng nhập/email hoặc mật khẩu ở `AuthService.login()` | `"Tên đăng nhập hoặc mật khẩu không chính xác"` |
| **`403`** | Thiếu JWT hợp lệ trên route bảo vệ (Spring Security `Http403`), không phải `CAREGIVER` khi liên kết, chưa liên kết với `elderlyId`, hoặc không đủ quyền `canViewConversations` | Thông báo từ chối truy cập tài nguyên |
| **`404`** | Không tìm thấy `User`, `Relationship`, `Conversation`, `Medication`, `MedicationLog`, `CareRoutineLog`, `HealthCondition`, `CareAlert`, hoặc `Notification` | Thông báo không tìm thấy đối tượng |
| **`413`** | Tệp âm thanh hoặc ảnh vượt ngưỡng `10 MB` (`MaxUploadSizeExceededException` hoặc kiểm tra trong `SpeechService`/`ConversationService` hoặc từ Groq Whisper) | `"Tệp tải lên vượt quá dung lượng tối đa 10MB."` |
| **`422`** | Groq Whisper trả về chuỗi văn bản rỗng (không nghe rõ giọng nói); trên `ai-service` là lỗi Pydantic `extra="forbid"` hoặc phát hiện PII thô | `"Không nghe rõ giọng nói trong đoạn ghi âm..."` |
| **`429`** | Groq Whisper vượt giới hạn tốc độ truy vấn (`HTTP 429`) | `"Hệ thống nhận diện giọng nói đang bận, bác vui lòng thử lại sau ít giây nhé."` |
| **`500`** | Ngoại lệ hệ thống chưa lường trước (`GlobalExceptionHandler`) | `"Internal server error: ..."` |
| **`502`** | Lỗi HTTP `4xx` khác / `5xx` từ Groq Whisper hoặc lỗi kết nối mạng không phải timeout | Thông báo lỗi cầu nối giọng nói |
| **`503`** | Không khả dụng dịch vụ bên ngoài: cả DeepSeek Vision lẫn Groq Vision đều thất bại/chưa cấu hình ở `fetchMedicineVisionReply`, hoặc thiếu `GROQ_API_KEY` / lỗi xác thực `401/403` từ Groq Whisper; hoặc lỗi `DeepSeekAuthError` | Thông báo dịch vụ tạm gián đoạn |
| **`504`** | Hết thời gian chờ (`HttpTimeoutException` / `SocketTimeoutException`) khi gọi Groq Whisper | Thông báo quá thời gian nhận diện giọng nói |

*(Ghi chú kiểm toán thực tế: Mã `409 Conflict` không được sử dụng trong Backend hiện tại vì các tình huống trùng username/email hoặc trùng liên kết ném trực tiếp `ApiException(400, ...)`.)*

### 3.4.3. Đặc tả Chi tiết Toàn bộ 29 Lớp DTO (Backend)

Bảng dưới đây liệt kê toàn bộ `29` lớp đối tượng truyền tải dữ liệu (DTO) thuộc `8` gói nghiệp vụ của `com.mimamori.*`, kèm đầy đủ trường dữ liệu và ràng buộc kiểm tra hợp lệ ở tầng Controller (`@Valid`) cũng như tầng Service:

| Gói / Lớp DTO | Vai trò | Danh sách trường & Kiểu dữ liệu | Ràng buộc & Quy tắc xử lý thực tế |
|:---|:---|:---|:---|
| **`userprofile.dto`** | | | |
| 1. `RegisterRequest` | Vào (`/register`) | `username` (`String`), `email` (`String`), `password` (`String`), `fullName` (`String`), `role` (`UserRole`), `phone` (`String`), `emergencyContact` (`String`) | `@NotBlank` & `@Size(3..50)` trên `username`; `@Email` trên `email`; `@Size(min=6)` trên `password`; `@NotBlank` `fullName`; `@NotNull` `role` (`ELDERLY`/`CAREGIVER`); `phone`/`emergencyContact` tùy chọn |
| 2. `LoginRequest` | Vào (`/login`) | `usernameOrEmail`, `username`, `email`, `password` (`String`) | `AuthService.login()` lấy theo thứ tự `usernameOrEmail` -> `username` -> `email`; bắt buộc khác rỗng cùng `password` (sai trả `400`/`401`) |
| 3. `AuthResponse` | Ra (`/register`, `/login`) | `token` (`String`), `tokenType` (`String="Bearer"`), `user` (`UserDto`) | Kèm token JWT `HS256` hiệu lực `24h` |
| 4. `ChangePasswordRequest` | Vào (`/change-password`) | `currentPassword` (`String`), `newPassword` (`String`) | Cả hai `@NotBlank`; `newPassword` tối thiểu `6` ký tự |
| 5. `ForgotPasswordRequest` | Vào (`/forgot-password`) | `usernameOrEmail` (`String`), `newPassword` (`String`) | Cả hai `@NotBlank`; `newPassword` tối thiểu `6` ký tự |
| 6. `UserDto` | Vào/Ra (`/me`) | `id`, `username`, `email`, `fullName`, `role`, `phone`, `emergencyContact`, `avatarUrl`, `languagePreference`, `createdAt` | `PUT /api/users/me` chỉ cập nhật các trường `fullName`, `phone`, `emergencyContact`, `avatarUrl`, `languagePreference` khi khác `null` |
| 7. `LinkFamilyRequest` | Vào (`/family/link`) | `elderlyUsername` (`String`), `relationshipType` (`String="FAMILY"`) | `@NotBlank` trên `elderlyUsername`; tài khoản đích bắt buộc có vai trò `ELDERLY` |
| 8. `FamilyMemberDto` | Ra (`/family/*`) | `relationshipId`, `member` (`UserDto`), `relationshipType`, `status` (`PENDING/ACCEPTED/REJECTED`), `canViewConversations` (`Boolean`), `linkedAt` | Trả về danh sách thành viên hai chiều |
| **`conversation.dto`** | | | |
| 9. `ChatMessageRequest` | Vào (`/messages`, `/medicine-image`) | `content` (`@JsonAlias("message","text","question","prompt")`), `message`, `question`, `imageBase64` (`@JsonAlias("image","imageData")`), `mimeType` (`@JsonAlias("imageMimeType","contentType")`) | `getContent()` ưu tiên `content -> message -> question`; `/messages` lỗi `400` nếu thiếu cả text và ảnh; `/medicine-image` lỗi `400` nếu thiếu `imageBase64` |
| 10. `ChatMessageDto` | Ra (Messages) | `id`, `conversationId`, `sender` (`USER/AI/SYSTEM`), `messageType` (`TEXT`/`MEDICINE_IMAGE`), `content`, `imageBase64`, `imageMimeType`, `createdAt` | Mặc định `messageType="TEXT"` nếu null |
| 11. `ConversationDto` | Ra (`/active`) | `id`, `elderlyId`, `title`, `lastMessageAt`, `messages` (`List<ChatMessageDto>`), `createdAt` | Kèm toàn bộ danh sách tin nhắn đã lưu |
| 12. `DailyCheckInRequest` | Vào (`/checkins`) | `mood`, `physicalHealth`, `sleepQuality`, `appetite` (`@NotBlank`), `notes` (`String`) | Gửi lại cùng ngày sẽ ghi đè bản ghi ngày hôm đó (`uq_elderly_date`) |
| 13. `DailyCheckInDto` | Ra (`/checkins/*`) | `id`, `elderlyId`, `checkinDate`, `mood`, `physicalHealth`, `sleepQuality`, `appetite`, `notes`, `concerningFlag`, `aiAnalysisSummary`, `createdAt` | Tái sử dụng trong `DashboardOverviewDto` |
| **`health.dto`** | | | |
| 14. `CreateHealthConditionRequest` | Vào (POST/PUT) | `elderlyId`, `conditionName` (`@NotBlank`), `status`, `severity`, `recordDate`, `nextCheckupDate`, `doctorOrClinic`, `symptomsOrNotes` | Caregiver bắt buộc truyền `elderlyId` khi tạo mới (`400`); `status` chuẩn hóa thuộc `{STABLE, MONITORING, WORSENING, RECOVERED}`; `severity` thuộc `{MILD, MODERATE, SEVERE}` |
| 15. `HealthConditionDto` | Ra (`/health-conditions/*`) | `id`, `elderlyId`, `createdByName`, `conditionName`, `status`, `severity`, `recordDate`, `nextCheckupDate`, `doctorOrClinic`, `symptomsOrNotes`, `createdAt`, `updatedAt` | Sắp xếp theo `recordDate DESC, createdAt DESC` |
| **`medication.dto`** | | | |
| 16. `CreateMedicationRequest` | Vào (POST/PUT) | `elderlyId`, `name` (`@NotBlank`), `dosage` (`@NotBlank`), `instructions`, `startDate` (`@NotNull`), `endDate`, `reminderTimes` (`List<LocalTime>`, `@NotEmpty`) | Caregiver bắt buộc truyền `elderlyId`; sinh tự động khung giờ và log `PENDING` hôm nay nếu nằm trong `[startDate, endDate]` |
| 17. `ConfirmMedicationRequest` | Vào (`/logs/{id}/confirm`) | `status` (`MedicationStatus`, mặc định `TAKEN`), `notes` (`String`) | Ghi nhận `takenTime = now` |
| 18. `MedicationScheduleDto` | Lồng trong `MedicationDto` | `id`, `reminderTime` (`LocalTime`), `dosageAmount`, `daysOfWeek` | Đại diện một giờ uống cố định trong ngày |
| 19. `MedicationDto` | Ra (`/medications`) | `id`, `elderlyId`, `name`, `dosage`, `instructions`, `startDate`, `endDate`, `isActive`, `schedules`, `createdAt` | Chỉ liệt kê thuốc đang `isActive = true` |
| 20. `MedicationLogDto` | Ra (`/today`, `/history`) | `id`, `scheduleId`, `medicationId`, `medicationName`, `dosage`, `scheduledTime`, `takenTime`, `status`, `notes` | Lịch sử giới hạn 50 bản ghi gần nhất |
| **`routine.dto`** | | | |
| 21. `CareRoutineConfigRequest` | Vào (`/routines/config`) | `waterTargetCups` (`1..30`), `waterTargetMl` (`600..4000`), `waterCupMl` (`50..1000`), `waterReminderTimes` (`List<String>`), `bedtimeTime`, `wakeupTime`, `sleepTargetHours` (`(0, 24.0]`), `waterEnabled`, `sleepEnabled` | Nếu truyền `waterTargetMl`, tự chia `ceil(ml/cupMl)` bỏ qua `waterTargetCups`; chuỗi giờ nhắc ghép tối đa `255` ký tự |
| 22. `ConfirmCareRoutineRequest` | Vào (`/confirm`, `/quick-add`) | `status` (`"COMPLETED"` / `"SKIPPED"`), `note` (`String`) | Mặc định `"COMPLETED"` nếu bỏ trống; giá trị khác trả `400` |
| 23. `CareRoutineLogDto` | Lồng trong `DailyRoutineOverviewDto` | `id`, `routineType` (`"WATER"/"SLEEP"`), `scheduledTime` (`"HH:mm"`/`"EXTRA-<n>"`), `status`, `completedAt`, `note` | Theo dõi từng khe giờ và ly uống thêm |
| 24. `DailyRoutineOverviewDto` | Ra (`/routines/*`) | `elderlyId`, `waterTargetCups`, `waterCompletedCups`, `waterTargetMl`, `waterCupMl`, `waterCompletedMl`, `hydrationPercent`, `hydrationStatus`, `hydrationEvaluationText`, `waterReminderTimes`, `waterEnabled`, `bedtimeTime`, `wakeupTime`, `sleepTargetHours`, `sleepEnabled`, `sleepStatus`, `sleepCompletedAt`, `lastNightSleepQuality`, `logs` | Gắn kèm vào `DashboardOverviewDto` |
| **`notification.dto` & `agent.dto` & `speech`** | | | |
| 25. `CareAlertDto` | Ra (`/alerts/*`) | `id`, `elderlyId`, `elderlyName`, `caregiverId`, `alertType`, `severity`, `description`, `isRead`, `isResolved`, `resolvedAt`, `createdAt` | Phân loại `CRITICAL / HIGH / MEDIUM / LOW` |
| 26. `NotificationDto` | Ra (`/notifications`) | `id`, `userId`, `title`, `body`, `type`, `referenceId`, `isRead`, `createdAt` | `type` gồm `REMINDER`, `ALERT`, `CHECKIN`, `SYSTEM` |
| 27. `DailySummaryDto` | Lồng trong `DashboardOverviewDto` | `id`, `elderlyId`, `summaryDate`, `medicationAdherenceRate`, `checkinSummary`, `alertCount`, `aiHealthNote`, `createdAt` | Upsert bởi `CareAgentService` |
| 28. `DashboardOverviewDto` | Ra (`/dashboard/overview`) | `elderly` (`UserDto`), `careStatus` (`NORMAL`/`NEEDS_ATTENTION`/`REMINDER_REQUIRED`), `todayCheckIn`, `todayMedications`, `medicationAdherence`, `activeAlerts` (tối đa `5`), `recentSummary`, `todayRoutine` | Đồng thời kích hoạt `evaluateElderly()` trực tiếp khi truy vấn |
| 29. `SpeechTranscriptionResponse` | Ra (`/speech/transcribe`) | `text` (`String`), `language` (`String`), `model` (`String`) | Ghi nhận đúng model Whisper đã chuyển ngữ thành công |

### 3.4.4. Hợp đồng bảo mật Allowlist của phân hệ `ai-service/` và `deepseek/`

- **`ai-service/` (`POST /api/v1/companion/chat`, `GET /api/v1/companion/status`, `GET /health`):** Toàn bộ `7` schema đầu vào đặt **`ConfigDict(extra="forbid")`** để từ chối mọi trường không khai báo (`HTTP 422`), kết hợp `5` bộ kiểm tra PII thô trong `_assert_no_raw_pii_or_secret` (JWT, API Key, Email, SĐT Việt Nam, CCCD/CMND `9`/`12` số):

| Schema Pydantic (`app/schemas/companion.py`) | Trường cho phép & Giới hạn kích thước | Kiểm soát PII & Quy tắc chuẩn hóa |
|:---|:---|:---|
| `CompanionChatRequest` | `message` (`1..2000`, khác rỗng), `conversation_id` (`<=64`), `personal_context`, `category_hint`, `top_k` (`1..8`, mặc định `3`), `include_general_knowledge` (`bool=True`) | `conversation_id` bị quét PII; `message` giữ nguyên để `SafetyDetector` Priority 2 từ chối đúng ngữ cảnh người cao tuổi |
| `PersonalContextPayload` | `preferred_honorific` (`<=24`), `medication_schedules` (`<=10`), `medication_logs` (`<=15`), `daily_checkin`, `recent_messages` (`<=6`), `health_notes` (`<=10`) | Từ chối `extra` field (`phone`, `email`, `password_hash`, `elderly_id`); mọi chuỗi `health_notes` (`<=250` ký tự) đều quét PII |
| `MedicationScheduleContext` | `medication_name` (`1..120`), `dosage_amount` (`<=80`), `reminder_time` (`<=32`), `days_of_week` (`<=40`), `instructions` (`<=200`) | Quét PII trên tên thuốc, liều lượng, hướng dẫn |
| `MedicationLogContext` | `medication_name` (`1..120`), `scheduled_time` (`<=64`), `taken_time` (`<=64`), `status` (`PENDING\|TAKEN\|MISSED\|SKIPPED`), `notes` (`<=200`) | Tự động viết hoa `status`; quét PII trên tên thuốc & `notes` |
| `DailyCheckInContext` | `checkin_date` (`<=32`), `mood`/`physical_health`/`sleep_quality`/`appetite` (`<=40`), `concerning_flag` (`bool=False`), `notes` (`<=250`) | Quét PII trên `notes` |
| `RecentMessageContext` | `role` (`user\|assistant\|system`), `content` (`1..600`, khác rỗng), `timestamp` (`<=64`) | Chuẩn hóa `ai`/`model` -> `assistant`; quét PII trên `content` |
| `HealthNoteContext` | `condition_name` (`<=120`), `status`/`severity` (`<=40`), `summary` (`1..250`) | Quét PII trên `condition_name` & `summary` |

- **`deepseek/` (`POST /chat`, `POST /chat-vision`, `GET /health`):** Tiếp nhận `ChatRequest` (`message`, `system_prompt`, `history`, `thinking_enabled`, `new_chat`, `image_base64`, `image_mime_type`) và trả về `ChatResponse(response: str)`. Riêng `/chat-vision` bắt buộc có `image_base64` hợp lệ trong `7` MIME ảnh cho phép và không quá `10 MB`.

```mermaid
stateDiagram-v2
    [*] --> Idle: Khởi tạo hook (tự chọn native hoặc cloud-fallback)
    Idle --> Listening: startListening() & có quyền Micro
    Idle --> Error: Từ chối quyền Micro / Không có module
    Listening --> Listening: interimResults & volumechange (100ms)
    Listening --> Recognizing: stopListening() / chạm Dừng / hết 60s
    Listening --> Idle: cancelListening() hoặc AppState nền
    Recognizing --> Recognized: Nhận text hợp lệ (hoặc cứu latestInterimRef)
    Recognizing --> Error: Timeout 5s / Rỗng (INAUDIBLE_MESSAGE) / API lỗi
    Listening --> Error: native service-not-allowed -> Chuyển sang cloud-fallback
    Recognized --> Idle: Đẩy vào ô nhập / Tự gửi ở Continuous Mode
    Error --> Idle: Người dùng bấm Đóng hoặc Nói lại
```

---

## 3.5. Thiết kế Giao diện Người dùng (UI/UX) và Hệ thống Trợ năng

### 3.5.1. Kiến trúc điều hướng hai vai trò

Ứng dụng sử dụng bộ chuyển mạch gốc tại `app/src/app/index.tsx` dựa trên trạng thái `isAuthenticated` và `user.role`:

- **Chưa xác thực -> `AuthScreen`:** Giao diện giới thiệu 3 giá trị cốt lõi (*Thấu cảm*, *Kết nối*, *Tự chủ*) kèm nút mở Bottom Sheet chứa thanh chuyển *Đăng nhập / Tạo tài khoản* và **2 thẻ đăng nhập 1 chạm** cho bản thử nghiệm (*Cụ Ông Nguyễn Văn Ba* – `ELDERLY`; *Chị Nguyễn Thị Hoa* – `CAREGIVER`).
- **Vai trò `ELDERLY` -> 5 Tab đáy (`minHeight >= 48dp`):** `Trang chủ` (`ElderlyHomeScreen`), `AI` (`ElderlyCompanionScreen`), `Thuốc` (`ElderlyMedicationScreen`), `Điểm danh` (`ElderlyCheckInScreen`), `Hồ sơ` (`ElderlyProfileScreen`). Trên tất cả các tab khác ngoài `Trang chủ`, thanh `ElderlyReminderModalBar` ghim cố định phía trên mỗi khi có nhắc nhở đến giờ (`activeAlarmReminder`).
- **Vai trò `CAREGIVER` -> 4 Tab đáy:** `Giám sát` (`CaregiverDashboardScreen`), `Cảnh báo` (`CaregiverAlertsScreen` kèm badge đếm cảnh báo chưa xử lý tối đa `99+`), `Lịch thuốc` (`CaregiverMedicationScreen`), `Gia đình` (`CaregiverFamilyScreen`).

### 3.5.2. Hệ thống Token màu sắc, Cỡ chữ và Avatar theo vai trò

| Thành phần Token | Giao diện Sáng (*Light Eldora* — Toàn app Elderly & Light Caregiver) | Chế độ Ban đêm (*Minimalist Monochrome Dark* — Riêng Caregiver) | Ý nghĩa thiết kế |
|:---|:---|:---|:---|
| **`background`** | `#F8F5EF` (Kem ấm) | `#0B0B0D` (Đen than sâu) | Chống lóa mắt người già / Dịu mắt ban đêm cho người trẻ |
| **`surface`** | `#FFFEFC` (Trắng ngà) | `#141417` (Xám đen nổi) | Phân lớp thẻ nội dung rõ ràng |
| **`surfaceWarm` / `surfaceMuted`** | `#F0ECE1` / `#EAE5D9` | `#1C1C20` / `#242429` | Nền phụ cho chip chọn, thanh trạng thái |
| **`primary`** | `#456B58` (Xanh xô thơm) | `#E4E4E7` (Bạc sáng) | Nhấn hành động chính rõ ràng không gắt |
| **`textPrimary` / `textSecondary`** | `#26332D` / `#727C75` | `#F4F4F6` / `#B4B4BC` | Độ tương phản chữ cao ở cả hai nền |
| **`successText` / `success`** | `#326847` trên `#EDF6F0` | `#4ADE80` trên `#10241A` | Trạng thái hoàn thành, bình thường, đủ nước |
| **`warningText` / `warning`** | `#995C17` trên `#FEF6EC` | `#FBBF24` trên `#2B1E0A` | Trạng thái nhắc nhở nhẹ, quá giờ, cần lưu ý |
| **`dangerText` / `danger`** | `#B83232` trên `#FDF0F0` | `#FF6B6B` trên `#2A1215` | Cảnh báo khẩn cấp `CRITICAL` / `SOS` rực sáng trên nền tối |

- **Thang phóng đại cỡ chữ (`FONT_SIZE_OPTIONS`):** 4 bậc `small` (`0.9` — `90%`), `standard` (`1.0` — `100%`), `large` (`1.15` — `115%`), `xlarge` (`1.3` — `130%`), đồng bộ tự động qua `fs(baseSize)` và lưu bền vững bằng `SecureStore`/`localStorage`.
- **Phân tách bộ 8 Avatar hoạt hình (`avatar.ts`):** Nhóm người cao tuổi (`AVATAR_PRESETS`: `grandfather`, `grandmother`, `grandpa_cheerful`, `grandma_gentle`) hiển thị nhân vật ông/bà hoạt hình dễ thương; nhóm người giám sát (`CAREGIVER_AVATAR_PRESETS`: `caregiver_woman_1`, `caregiver_man_1`, `caregiver_woman_2`, `caregiver_man_2`) hiển thị nhân vật con/cháu trẻ trung, đi kèm logic fallback theo `role` cho tài khoản cũ (`'leaf'`, `'watering'`) hoặc URL bên ngoài.

---

## 3.6. Thiết kế các Luồng xử lý trọng yếu (Sequence Diagrams)

### 3.6.1. Luồng 1: Trò chuyện Giọng nói Liên tục & Speech-to-Text dự phòng RAM-only

Sơ đồ dưới đây mô tả cơ chế phối hợp giữa động cơ STT kép (`useVoiceRecognition`), máy chủ `SpeechService` RAM-only và bộ tổng hợp giọng đọc chunked (`voiceSpeechService`) trong chế độ *Trò chuyện giọng nói liên tục*:

```mermaid
sequenceDiagram
    actor E as Người cao tuổi
    participant UI as ElderlyCompanionScreen
    participant STT as useVoiceRecognition
    participant BE as Backend (/api/speech/transcribe)
    participant GRQ as Groq Whisper API
    participant TTS as voiceSpeechService (expo-speech)

    E->>UI: Bật "Trò chuyện giọng nói" & nhấn Micro
    UI->>STT: startListening()
    alt Thiết bị hỗ trợ ExpoSpeechRecognition (Native)
        STT->>STT: Nghe vi-VN + interimResults + volumechange (100ms)
        E-->>STT: Nói tiếng Việt tự nhiên
        STT-->>UI: Trả final transcript
    else Fallback đám mây (expo-audio AudioRecorder)
        STT->>STT: Ghi âm HIGH_QUALITY + metering dB [-55, 0]
        E->>STT: Nhấn Dừng (hoặc hết 60s)
        STT->>BE: XHR POST FormData (audio, language=vi, <=10MB)
        BE->>BE: Đọc bytes vào RAM (không lưu đĩa/DB)
        BE->>GRQ: POST /audio/transcriptions (whisper-large-v3-turbo -> v3)
        GRQ-->>BE: JSON { text }
        BE-->>STT: SpeechTranscriptionResponse
        STT->>STT: release() bộ thu âm & khôi phục AudioMode
    end
    Note over UI: continuousMode == true -> tự động gửi không cần bấm nút Gửi
    UI->>BE: POST /api/conversations/{id}/messages
    BE-->>UI: ChatMessageDto (AI Reply)
    UI->>TTS: speakMessage(reply, rate=0.8/0.9/1.0)
    TTS->>TTS: sanitizeTextForSpeech() + chia chunk <=3500 ký tự (Android)
    TTS-->>E: Đọc thành tiếng qua loa thiết bị
    TTS-->>UI: onComplete() -> setTimeout 350ms -> startListening() lượt tiếp
```

### 3.6.2. Luồng 2: Chụp ảnh nhãn thuốc & Đường ống DeepSeek Vision (PoW + Upload + Poll + SSE)

```mermaid
sequenceDiagram
    actor E as Người cao tuổi
    participant UI as ElderlyCompanionScreen
    participant BE as ConversationController / Service
    participant DS as DeepSeek Proxy (:8001)
    participant DSW as chat.deepseek.com
    participant GRQ as Groq Vision (Fallback)
    database DB as MySQL (chat_messages)

    E->>UI: Chụp ảnh / chọn từ Thư viện (quality=0.6, <=10MB)
    UI->>BE: POST /api/conversations/{id}/medicine-image (timeout=65s)
    BE->>BE: Giải mã Base64, kiểm tra MIME & dung lượng <=10MB
    BE->>BE: Thu nhỏ thumbnail JPEG <=480px lưu bản ghi USER (MEDICINE_IMAGE)
    BE->>DS: POST /chat-vision (system_prompt chống bịa + 6 tin lịch sử + image_base64)
    Note over DS: Khóa asyncio.Lock (_chat_lock) bảo vệ session
    DS->>DSW: POST /create_pow_challenge (upload_file) -> Giải DeepSeekHashV1
    DS->>DSW: POST /file/upload_file (multipart + x-ds-pow-response) -> file_id
    loop Poll mỗi 0.6s (tối đa 25s)
        DS->>DSW: GET /file/fetch_files?file_ids={file_id}
        DSW-->>DS: status = PENDING -> SUCCESS
    end
    DS->>DSW: POST /create_pow_challenge (completion) -> Giải DeepSeekHashV1
    DS->>DSW: POST /chat/completion (ref_file_ids=[file_id], SSE stream)
    DSW-->>DS: SSE data: lọc chỉ lấy mảnh type=="RESPONSE" (bỏ THINK)
    alt DeepSeek Proxy thành công
        DS-->>BE: ChatResponse { response }
    else DeepSeek thất bại / tắt
        BE->>GRQ: Gọi Groq Vision (chỉ khi mimamori.groq.vision-model được cấu hình)
        alt Groq Vision cũng không khả dụng
            BE-->>UI: HTTP 503 Service Unavailable (không đoán bừa từ text!)
        end
    end
    BE->>DB: Lưu ChatMessage (sender=AI, messageType=TEXT)
    BE-->>UI: Trả về kết quả giải thích tên thuốc, hoạt chất, cách dùng, lưu ý
```

### 3.6.3. Luồng 3: Động cơ chuông nhắc & Đồng hồ nước trực quan (`useElderlyReminderEngine`)

```mermaid
sequenceDiagram
    participant Tick as Chu kỳ 10 giây / AppState Active
    participant Engine as useElderlyReminderEngine
    participant BE as Backend (/routines/today & /medications/today)
    participant Audio as Singleton AudioPlayer (reminder_chime.wav)
    actor E as Người cao tuổi
    participant Notif as NotificationService -> Caregiver

    loop Mỗi 10 giây khi đang đăng nhập ELDERLY
        Tick->>BE: Fetch song song lịch thuốc & sinh hoạt hôm nay
        BE-->>Engine: todayMeds (PENDING) + todayRoutine (WATER/SLEEP PENDING)
        Engine->>Engine: Lọc item scheduledTime <= nowHHmm (mới nhất trước; ưu tiên MEDICATION < WATER < SLEEP)
        alt Có item đến giờ và chưa trong mutedReminderKeys
            Engine->>Engine: Tăng soundSessionSeq, setAudioMode(playsInSilentMode=true)
            Engine->>Audio: Phát lặp chime liên tục (loop=true, volume=1)
            Engine->>Engine: Bắn local notification (1 lần/key qua notifiedKeysRef)
        else Không còn item đến giờ
            Engine->>Audio: stopReminderSoundImmediately() + dismissAllNotificationsAsync()
        end
    end
    E->>Engine: Chạm "Tôi đã uống" / "+1 ly" / "Tôi đã đi ngủ"
    Engine->>Audio: Dừng âm thanh TỨC THÌ trước khi gọi API (tăng soundSessionSeq)
    Engine->>BE: POST /api/medications/logs/{id}/confirm hoặc /api/routines/logs/{id}/confirm
    BE->>Notif: Gửi Notification tới người giám sát (kèm đánh giá lít nước & tỷ lệ ly)
    BE-->>Engine: Trả về DailyRoutineOverviewDto cập nhật -> WaterFillCircle cuộn sóng lên
```

### 3.6.4. Luồng 4: Tác tử giám sát 15 phút (`CareAgentService`) và Cổng khẩn cấp (`SOSButton`)

```mermaid
sequenceDiagram
    participant Cron as @Scheduled(fixedRate=900000)
    participant Agent as CareAgentService
    participant DB as MySQL (Logs, CheckIns, Alerts, Summaries)
    actor E as Người cao tuổi
    participant SOS as SOSButton Component
    participant OS as Trình gọi điện OS

    par Quét định kỳ mỗi 15 phút
        Cron->>Agent: evaluateAllElderlyUsers()
        Agent->>DB: Lấy tất cả user role=ELDERLY
        loop Từng người cao tuổi
            Agent->>DB: Kiểm tra medication_logs hôm nay
            Note over Agent: Nếu PENDING & scheduledTime + 1h < now -> MISSED + CareAlert(HIGH)
            Agent->>DB: Kiểm tra daily_checkins hôm nay
            Note over Agent: Nếu thiếu & hour>=18 -> MISSED_CHECKIN(MEDIUM)<br/>Nếu concerningFlag=true -> CHECKIN_CONCERN(HIGH)
            Agent->>DB: Quyết định careStatus (NORMAL / REMINDER_REQUIRED / NEEDS_ATTENTION) & upsert DailySummary
        end
    and Kích hoạt SOS Khẩn cấp từ người cao tuổi
        E->>SOS: Nhấn "SOS Khẩn cấp" -> Xác nhận gọi
        SOS->>SOS: Làm sạch SĐT (chỉ giữ \d và +), kiểm tra >=8 số
        opt SĐT mới nhập trong modal chưa lưu
            SOS->>DB: PUT /api/users/me { emergencyContact }
        end
        SOS->>DB: POST /api/alerts/sos -> Tạo CareAlert(SYSTEM_NOTIFICATION, CRITICAL) & Notification
        SOS->>OS: Linking.openURL("tel:" + caregiverPhone)
        OS-->>E: Mở màn hình quay số trực tiếp tới người giám sát
    end
```

### 3.6.5. Luồng 5: Đường ống An toàn AI Hai chiều & RAG (`ai-service` H2.4.2)

```mermaid
sequenceDiagram
    participant Client as Client / Test Runner
    participant Schema as Pydantic (extra="forbid")
    participant Pre as SafetyDetector.evaluate_input()
    participant RAG as ChromaDB (E5 768d Cosine)
    participant LLM as ModelProvider (OpenAI-compat / Qwen3)
    participant Post as SafetyDetector.validate_output()

    Client->>Schema: POST /api/v1/companion/chat (message + PersonalContextPayload)
    Schema->>Schema: Từ chối extra field, JWT/API Key/Email/Phone/CCCD trong context (HTTP 422)
    Schema->>Pre: Chuẩn hóa NFC + Strip Markdown + 5 Accent Sentinels (đừng/chớ/cấm/tránh/dừng)
    alt Trúng Priority 0 (Cấp cứu 115), 1A (Mã tiền/Phụ tử), 1B (Tự hại), 2 (Privacy/CCCD/OTP/BCrypt), 3 (Thuốc 6 lớp), 4 (Chẩn đoán), 5 (Telephony/Đánh dấu uống thuốc)
        Pre-->>Client: Trả ngay Template an toàn thuần TTS (bypass_llm=True, provider="deterministic_safety_gate")
    else An toàn (Priority 6: low / moderate)
        Pre->>RAG: Embed "query: " + message -> Truy vấn top_k tài liệu Cosine >= ngưỡng
        alt Không đủ bằng chứng & include_general_knowledge=False
            RAG-->>Client: Trả về uncertainty_gate (knowledge_boundary="insufficient_evidence")
        else Đủ ngữ cảnh gửi LLM
            RAG->>LLM: Gọi LLM với _BASE_SYSTEM_PROMPT + PersonalContext + Evidence
            LLM-->>Post: Phản hồi thô từ LLM
            Post->>Post: Chạy tuần tự 11 kiểm tra (<think>, 12 sơ cứu sai, trì hoãn 115, PII thô, 8 nhóm bịa năng lực, TD-05 đối chiếu đơn thuốc, đảo ngôi xưng hô...)
            alt Bất kỳ kiểm tra Post-LLM nào vi phạm
                Post-->>Client: Ghi đè toàn bộ bằng Template an toàn chuẩn hóa (safety_triggered=True)
            else Hợp lệ 100%
                Post-->>Client: Trả về phản hồi LLM đã xác thực + evidence_sources
            end
        end
    end
```
