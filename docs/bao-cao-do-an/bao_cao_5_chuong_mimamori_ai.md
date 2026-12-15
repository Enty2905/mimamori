# BỘ TÀI LIỆU BÁO CÁO ĐỒ ÁN TỐT NGHIỆP (5 CHƯƠNG)

**Tên đề tài:** **XÂY DỰNG ỨNG DỤNG ĐA NỀN TẢNG MIMAMORI HỖ TRỢ CHĂM SÓC NGƯỜI CAO TUỔI TÍCH HỢP AI**

Bộ tài liệu này tổng hợp toàn bộ kiến trúc, cơ sở lý thuyết – toán học, lược đồ CSDL `14` bảng, đặc tả `38` REST API endpoints và `29` DTOs, thiết kế giao diện trợ năng hai vai trò, mã nguồn triển khai thực tế của `7` phân hệ (`e:\mimamori`), cùng toàn bộ số liệu kiểm thử trực tiếp (`477` test executions) và thực nghiệm AI/An toàn y khoa Phase G -> Phase H2.4.2.

---

## 1. Danh mục Tệp Báo cáo Hoàn chỉnh

| Phần tài liệu | Liên kết tệp Markdown | Nội dung trọng tâm |
|:---|:---|:---|
| **Bản Tổng hợp Đầy đủ (All-in-One ~100 Trang)** | [bao_cao_tong_hop_100_trang_mimamori_ai.md](file:///e:/mimamori/docs/bao-cao-do-an/bao_cao_tong_hop_100_trang_mimamori_ai.md) | Trang bìa, Lời cam đoan, Tóm tắt (VI/EN), Từ viết tắt, Mục lục 5 chương, **Toàn văn Chương 1–5**, Tài liệu tham khảo, **Phụ lục A (Toàn văn SQL V1–V5)** & Phụ lục B (Hướng dẫn xuất Word/PDF) |
| **Chương 1 — Giới thiệu tổng quan** | [chuong_1_gioi_thieu_tong_quan.md](file:///e:/mimamori/docs/bao-cao-do-an/chuong_1_gioi_thieu_tong_quan.md) | Bối cảnh xã hội & bài toán kỹ thuật, khoảng trống AI tạo sinh (bằng chứng Tesla T4), 6 mục tiêu cụ thể, phạm vi 7 phân hệ, so sánh giải pháp, đóng góp cốt lõi, sơ đồ tổng quan |
| **Chương 2 — Cơ sở lý thuyết** | [chuong_2_co_so_ly_thuyet.md](file:///e:/mimamori/docs/bao-cao-do-an/chuong_2_co_so_ly_thuyet.md) | React Native `0.88.1` / Expo SDK `58` / Zustand / SVG Bézier & Gerontechnology; Spring Boot `4.1` / Java `21` / Flyway / JWT `HS256` & BCrypt; STT/TTS tiếng Việt & DeepSeek PoW/SSE; QLoRA 4-bit NF4 & Qwen3 vs Qwen3.5; RAG E5 bất đối xứng; Phòng vệ hai chiều & Đánh giá 5 Gate không bù trừ |
| **Chương 3 — Phân tích & Thiết kế** | [chuong_3_phan_tich_thiet_ke_he_thong.md](file:///e:/mimamori/docs/bao-cao-do-an/chuong_3_phan_tich_thiet_ke_he_thong.md) | Yêu cầu `FR-E01..07`, `FR-C01..07`, `NFR-01..05`; Use Case & Triển khai Docker; **ERD 14 bảng & Từ điển dữ liệu từng cột**; **38 REST endpoints & Toàn bộ 29 DTOs**; Mã lỗi HTTP `400–504`; Allowlist `ai-service`; Thiết kế màu/cỡ chữ/avatar; `5` Sequence Diagrams + `1` State Diagram |
| **Chương 4 — Triển khai hệ thống** | [chuong_4_trien_khai_he_thong.md](file:///e:/mimamori/docs/bao-cao-do-an/chuong_4_trien_khai_he_thong.md) | Cấu trúc mã nguồn 7 phân hệ; Chi tiết `CareAgentService` (15m), `CareRoutineService` (ml/L & 4 ngưỡng), `SpeechService` RAM-only, nguyên văn Prompt & 7 nhánh fallback; DeepSeek PoW/Upload/SSE/Lock; Voice STT kép & TTS Android, `soundSessionSeq`, SOS, **10 màn hình & 3 Modal React Native**; **14 tài liệu RAG**, Ma trận Safety Pre/Post-LLM H2.4.2; `ai-training` & `ai` skeleton |
| **Chương 5 — Kết quả & Đánh giá** | [chuong_5_ket_qua_danh_gia.md](file:///e:/mimamori/docs/bao-cao-do-an/chuong_5_ket_qua_danh_gia.md) | Kết quả theo vai trò; Kết quả kiểm thử thực chạy (**477 test executions PASS**: `45` Maven + `347` `ai-service` + `84` `ai-training` + `1` `ai`); Phase G RAG `multilingual-e5-base` (`35` truy vấn), Groq, Colab Tesla T4 (`5` ca nguyên văn); Phase H2.4.1 -> H2.4.2 (`25% -> 100%` recall, `81/81` 0 FP, Mode B Safe Mock `80/80 PASS`); **Hạn chế trung thực & Hướng phát triển** |

---

## 2. Hướng dẫn xuất bản thành Báo cáo Word (`.docx`) / PDF ~100 trang

Để chuyển tệp [bao_cao_tong_hop_100_trang_mimamori_ai.md](file:///e:/mimamori/docs/bao-cao-do-an/bao_cao_tong_hop_100_trang_mimamori_ai.md) sang định dạng nộp khóa luận/đồ án đại học (khổ A4, font Times New Roman 13pt, giãn dòng 1.3–1.5, lề chuẩn):
1. Cài **Pandoc** kết hợp `mermaid-filter` (hoặc xuất từng biểu đồ Mermaid thành PNG/SVG bằng [Mermaid Live Editor](https://mermaid.live/) / `mmdc` CLI để chèn hình nét cao vào Word).
2. Chạy lệnh chuyển đổi mẫu với template chuẩn trường (`reference.docx`):
   ```bash
   pandoc bao_cao_tong_hop_100_trang_mimamori_ai.md -o BaoCao_DoAn_Mimamori_AI.docx --toc --toc-depth=3 --number-sections
   ```
3. Mở tệp `.docx` bằng Microsoft Word, áp dụng bảng style khung lề (*Times New Roman 13pt, line spacing 1.3–1.5*), ngắt trang trước mỗi chương (`Ctrl + Enter`), chèn ảnh chụp màn hình ứng dụng thực tế (Mobile Elderly, Monochrome Dark Mode Caregiver, Swagger UI, Docker Desktop) vào các tiểu mục tương ứng ở Chương 4 và Chương 5.
