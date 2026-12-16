package com.mimamori.common;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class DeepSeekService {

    private static final Logger log = LoggerFactory.getLogger(DeepSeekService.class);
    private static final int MAX_HISTORY_MESSAGES = 6;
    private static final Pattern TIME_PATTERN = Pattern.compile("^([01]?\\d|2[0-3]):[0-5]\\d$");

    public record MedicationScanResult(
            String name,
            String dosage,
            List<String> times,
            String instructions,
            String notes) {}

    private final RestClient restClient;
    private final boolean enabled;
    private final boolean thinkingEnabled;
    private final ObjectMapper objectMapper;

    @Autowired
    public DeepSeekService(
            @Value("${mimamori.deepseek.url:http://localhost:8001}") String baseUrl,
            @Value("${mimamori.deepseek.enabled:true}") boolean enabled,
            @Value("${mimamori.deepseek.thinking-enabled:false}") boolean thinkingEnabled,
            @Value("${mimamori.deepseek.read-timeout-seconds:65}") long readTimeoutSeconds,
            ObjectMapper objectMapper) {
        this(buildDefaultRestClient(baseUrl, readTimeoutSeconds), enabled, thinkingEnabled, objectMapper);
    }

    DeepSeekService(
            RestClient restClient,
            boolean enabled,
            boolean thinkingEnabled,
            ObjectMapper objectMapper) {
        this.restClient = restClient;
        this.enabled = enabled;
        this.thinkingEnabled = thinkingEnabled;
        this.objectMapper = objectMapper;
    }

    private static RestClient buildDefaultRestClient(String baseUrl, long readTimeoutSeconds) {
        HttpClient httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(5))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(Math.max(15, readTimeoutSeconds)));
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader("Content-Type", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    public boolean isEnabled() {
        return enabled;
    }

    public String generateCompanionReply(String userMessage, String elderlyName, List<Map<String, String>> history) {
        if (!enabled || userMessage == null || userMessage.isBlank()) {
            return null;
        }
        String name = (elderlyName != null && !elderlyName.isBlank()) ? elderlyName : "ông/bà";
        String systemPrompt = String.format(
                "Bạn là Mimamori AI - trợ lý chăm sóc người cao tuổi ấm áp, lễ phép (xưng 'cháu', gọi 'cụ'/'bác') đang trò chuyện cùng %s. "
                + "Trả lời ngắn gọn, rõ ràng bằng ngôn ngữ của người dùng. TUYỆT ĐỐI KHÔNG dùng ký tự Markdown như dấu sao (** hoặc *), dấu # hay dấu `. "
                + "Không chẩn đoán bệnh hay kê đơn thuốc; với dấu hiệu cấp cứu luôn khuyên gọi 115 hoặc báo người thân ngay.",
                name
        );
        return cleanMarkdown(callDeepSeekEndpoint("/chat", buildMessageWithHistory(userMessage, history), systemPrompt, null, null));
    }

    public String analyzeMedicineImage(
            String question,
            String elderlyName,
            String imageBase64,
            String mimeType,
            List<Map<String, String>> history) {
        if (!enabled || imageBase64 == null || imageBase64.isBlank()) {
            return null;
        }
        String name = (elderlyName != null && !elderlyName.isBlank()) ? elderlyName : "ông/bà";
        String userQuestion = (question != null && !question.isBlank())
                ? question.trim()
                : "Đây là thuốc gì? Công dụng, liều dùng và lưu ý an toàn như thế nào?";

        String systemPrompt = String.format(
                "Bạn là Mimamori AI - trợ lý đọc nhãn thuốc ấm áp, kính trọng người cao tuổi Việt Nam (xưng 'cháu', gọi 'bác'/'cụ') đang hỗ trợ %s.\n"
                + "QUY TẮC QUAN TRỌNG:\n"
                + "1. CHỈ đọc tên thuốc, hoạt chất, hàm lượng, công dụng và hướng dẫn mà bạn NHÌN THẤY RÕ trên ảnh.\n"
                + "2. TUYỆT ĐỐI KHÔNG tự đoán hay bịa tên thuốc khi chữ mờ, lóa hoặc bị khuất; nếu mờ hãy nói thật phần nào nhìn thấy và khuyên chụp lại rõ hơn hoặc nhờ người thân/dược sĩ kiểm tra.\n"
                + "3. Nếu đọc được rõ ràng, hãy giải thích dễ hiểu bằng tiếng Việt với bố cục ngắn gọn, trình bày văn bản thuần dễ đọc (TUYỆT ĐỐI KHÔNG dùng dấu sao **, *, dấu # hay ký hiệu Markdown):\n"
                + "   1) Tên thuốc, hoạt chất và hàm lượng.\n"
                + "   2) Công dụng chính.\n"
                + "   3) Cách dùng tham khảo trên nhãn (nếu thấy) và các lưu ý an toàn quan trọng.\n"
                + "   4) Trả lời thẳng câu hỏi kèm theo của bác (nếu có).\n"
                + "4. Luôn nhắc uống theo chỉ dẫn của bác sĩ/dược sĩ, không tự ý đổi liều; nếu có phản ứng nặng (khó thở, đau ngực, phát ban) cần ngừng thuốc và gọi 115 hoặc báo người thân ngay.",
                name
        );

        String messagePayload = buildMessageWithHistory(userQuestion, history);
        return cleanMarkdown(callDeepSeekEndpoint("/chat-vision", messagePayload, systemPrompt, imageBase64, mimeType));
    }

    public MedicationScanResult extractMedicationFromImage(String imageBase64, String mimeType) {
        if (!enabled || imageBase64 == null || imageBase64.isBlank()) {
            return null;
        }
        String systemPrompt = "Bạn là trợ lý OCR đọc nhãn hộp thuốc / đơn thuốc tiếng Việt hoặc tiếng Anh.\n"
                + "CHỈ trích xuất thông tin nhìn thấy rõ trên ảnh. Tuyệt đối KHÔNG đoán hoặc bịa.\n"
                + "Trả về DUY NHẤT một JSON object hợp lệ (không bọc markdown, không giải thích thêm) theo mẫu:\n"
                + "{\"name\":\"tên thuốc\",\"dosage\":\"liều dùng mỗi lần ví dụ 1 viên\",\"times\":[\"08:00\",\"20:00\"],\"instructions\":\"cách dùng ví dụ Sau ăn 15 phút\",\"notes\":\"lưu ý ngắn nếu thấy\"}.\n"
                + "Nếu trường nào không nhìn thấy rõ trên ảnh hãy để chuỗi rỗng \"\" (hoặc mảng rỗng [] cho times). Giờ trong times phải ở định dạng HH:mm 24h (ví dụ 08:00, 12:00, 20:00).";
        String raw = callDeepSeekEndpoint(
                "/chat-vision",
                "Đọc thông tin hộp thuốc hoặc đơn thuốc trong ảnh này và trả về đúng JSON.",
                systemPrompt,
                imageBase64,
                mimeType);
        if (raw == null || raw.isBlank()) {
            return null;
        }
        int start = raw.indexOf('{');
        int end = raw.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return null;
        }
        try {
            JsonNode node = objectMapper.readTree(raw.substring(start, end + 1));
            String name = node.path("name").asText("").trim();
            String dosage = node.path("dosage").asText("").trim();
            String instructions = node.path("instructions").asText("").trim();
            String notes = node.path("notes").asText("").trim();
            List<String> times = new ArrayList<>();
            if (node.path("times").isArray()) {
                for (JsonNode t : node.path("times")) {
                    String val = t.asText("").trim();
                    if (TIME_PATTERN.matcher(val).matches()) {
                        String normalized = val.length() == 4 ? "0" + val : val;
                        if (!times.contains(normalized) && times.size() < 8) {
                            times.add(normalized);
                        }
                    }
                }
            }
            return new MedicationScanResult(name, dosage, List.copyOf(times), instructions, notes);
        } catch (Exception e) {
            log.warn("Failed to parse medication scan JSON: {}", e.getMessage());
            return null;
        }
    }

    private static String cleanMarkdown(String raw) {
        if (raw == null || raw.isBlank()) return raw;
        String cleaned = raw
                .replaceAll("(?m)^\\s{0,3}#{1,6}\\s+", "")
                .replaceAll("\\*{1,3}([^*\\n]+?)\\*{1,3}", "$1")
                .replace("*", "")
                .replace("`", "")
                .replaceAll("(?m)^\\s*-\\s+", "• ");
        return cleaned.trim();
    }

    private String buildMessageWithHistory(String userMessage, List<Map<String, String>> history) {
        if (history == null || history.isEmpty()) {
            return userMessage;
        }
        StringBuilder sb = new StringBuilder("Ngữ cảnh hội thoại gần đây:\n");
        int start = Math.max(0, history.size() - MAX_HISTORY_MESSAGES);
        boolean hasEntries = false;
        for (int i = start; i < history.size(); i++) {
            Map<String, String> entry = history.get(i);
            if (entry == null) continue;
            String content = entry.get("content");
            if (content == null || content.isBlank()) continue;
            String role = "user".equalsIgnoreCase(entry.get("role")) ? "Bác" : "Mimamori";
            sb.append("- ").append(role).append(": ").append(content.trim()).append('\n');
            hasEntries = true;
        }
        if (!hasEntries) return userMessage;
        sb.append("\nTin nhắn mới nhất của người cao tuổi: ").append(userMessage);
        return sb.toString();
    }

    private String callDeepSeekEndpoint(
            String uri,
            String message,
            String systemPrompt,
            String imageBase64,
            String mimeType) {
        try {
            Map<String, Object> requestBody = new HashMap<>();
            requestBody.put("message", message);
            requestBody.put("system_prompt", systemPrompt);
            requestBody.put("thinking_enabled", thinkingEnabled);
            requestBody.put("new_chat", false);
            if (imageBase64 != null && !imageBase64.isBlank()) {
                requestBody.put("image_base64", imageBase64);
                if (mimeType != null && !mimeType.isBlank()) {
                    requestBody.put("image_mime_type", mimeType);
                }
            }

            String responseJson = restClient.post()
                    .uri(uri)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(String.class);

            if (responseJson != null && !responseJson.isBlank()) {
                JsonNode root = objectMapper.readTree(responseJson);
                String content = root.path("response").asText("");
                if (!content.isBlank()) {
                    return content.trim();
                }
            }
        } catch (Exception e) {
            log.warn("DeepSeek proxy call ({}) failed: {}", uri, e.getMessage());
        }
        return null;
    }
}
