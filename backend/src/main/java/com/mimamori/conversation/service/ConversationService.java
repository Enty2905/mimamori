package com.mimamori.conversation.service;

import com.mimamori.common.ApiException;
import com.mimamori.common.DeepSeekService;
import com.mimamori.conversation.dto.*;
import com.mimamori.conversation.entity.*;
import com.mimamori.conversation.repository.*;
import com.mimamori.userprofile.entity.UserRole;
import com.mimamori.userprofile.repository.*;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ConversationService {
    private static final Logger log = LoggerFactory.getLogger(ConversationService.class);
    static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;
    private static final int MAX_STORED_RAW_BASE64_LENGTH = 700_000;
    private static final int THUMBNAIL_MAX_DIMENSION = 480;
    private static final String DEFAULT_MEDICINE_QUESTION =
            "Đây là thuốc gì? Công dụng, liều dùng và lưu ý an toàn như thế nào?";
    private static final Set<String> ALLOWED_IMAGE_MIMES = Set.of(
            "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"
    );
    private static final Pattern DATA_URI_PATTERN =
            Pattern.compile("^data:([^;]+);base64,(.*)$", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

    private final ConversationRepository conversations;
    private final ChatMessageRepository messages;
    private final UserRepository users;
    private final FamilyRelationshipRepository links;
    private final JdbcTemplate jdbc;
    private DeepSeekService deepSeekService;

    public ConversationService(ConversationRepository conversations, ChatMessageRepository messages, UserRepository users, FamilyRelationshipRepository links, JdbcTemplate jdbc) {
        this.conversations = conversations;
        this.messages = messages;
        this.users = users;
        this.links = links;
        this.jdbc = jdbc;
    }

    @Autowired(required = false)
    public void setDeepSeekService(DeepSeekService deepSeekService) {
        this.deepSeekService = deepSeekService;
    }

    @Transactional
    public ConversationDto getOrCreateActiveConversation(Long userId) {
        var user = users.findLockedById(userId).orElseThrow(() -> new ApiException(401, "Invalid session"));
        if (user.getRole() != UserRole.ELDERLY) throw new ApiException(403, "Only elderly users can use the companion");
        var conversation = conversations.findFirstByElderlyIdOrderByLastMessageAtDesc(userId)
                .orElseGet(() -> conversations.save(new Conversation(user, "Mimamori")));
        return ConversationDto.fromEntity(conversation, false);
    }

    public record Turn(UUID requestId, UUID lease, Long conversationId, Long userId, String text, List<Map<String, String>> history, ChatMessageDto replay) {
        @Override public String toString() { return "ConversationTurn[redacted]"; }
    }

    @Transactional
    public Turn prepare(Long userId, Long conversationId, ChatMessageRequest request) {
        var conversation = conversations.findLockedById(conversationId).orElseThrow(() -> new ApiException(404, "Conversation not found"));
        if (!conversation.getElderly().getId().equals(userId)) throw new ApiException(403, "Not authorized");
        if (request.getContent().isBlank() || request.getContent().length() > 4000) throw new ApiException(400, "Invalid message");
        UUID id = request.getRequestId() == null ? UUID.randomUUID() : request.getRequestId();
        UUID lease = UUID.randomUUID();
        var existing = jdbc.queryForList("SELECT * FROM conversation_turns WHERE request_id=? FOR UPDATE", id.toString());
        if (!existing.isEmpty()) {
            var row = existing.getFirst();
            if (((Number) row.get("user_id")).longValue() != userId || ((Number) row.get("conversation_id")).longValue() != conversationId) throw new ApiException(403, "Not authorized");
            if ("COMPLETE".equals(row.get("status"))) return new Turn(id, lease, conversationId, userId, "", List.of(), ChatMessageDto.fromEntity(messages.findById(((Number) row.get("reply_message_id")).longValue()).orElseThrow()));
            if ("PROCESSING".equals(row.get("status")) && ((Timestamp) row.get("lease_until")).toInstant().isAfter(Instant.now())) throw new ApiException(409, "A reply is already being generated");
            jdbc.update("UPDATE conversation_turns SET status='PROCESSING',lease_id=?,lease_until=? WHERE request_id=?", lease.toString(), Timestamp.from(Instant.now().plusSeconds(20)), id.toString());
        } else {
            messages.saveAndFlush(new ChatMessage(conversation, MessageSender.USER, request.getContent()));
            jdbc.update("INSERT INTO conversation_turns(request_id,conversation_id,user_id,status,lease_id,lease_until) VALUES (?,?,?,'PROCESSING',?,?)", id.toString(), conversationId, userId, lease.toString(), Timestamp.from(Instant.now().plusSeconds(20)));
        }
        var history = recentHistory(conversationId);
        if (!history.isEmpty() && history.getLast().get("content").equals(request.getContent())) history.removeLast();
        return new Turn(id, lease, conversationId, userId, request.getContent(), List.copyOf(history), null);
    }

    @Transactional
    public ChatMessageDto finish(Turn turn, String reply) {
        var conversation = conversations.findLockedById(turn.conversationId()).orElseThrow();
        var rows = jdbc.queryForList("SELECT status,lease_id FROM conversation_turns WHERE request_id=? FOR UPDATE", turn.requestId().toString());
        if (rows.isEmpty() || !"PROCESSING".equals(rows.getFirst().get("status")) || !turn.lease().toString().equals(rows.getFirst().get("lease_id"))) throw new ApiException(409, "Reply was canceled");
        if (reply.isBlank() || reply.length() > 16000) throw new ApiException(503, "Reply unavailable");
        var message = messages.saveAndFlush(new ChatMessage(conversation, MessageSender.AI, reply));
        conversation.setLastMessageAt(Instant.now());
        jdbc.update("UPDATE conversation_turns SET status='COMPLETE',reply_message_id=? WHERE request_id=?", message.getId(), turn.requestId().toString());
        return ChatMessageDto.fromEntity(message);
    }

    @Transactional
    public void cancel(Turn turn) {
        jdbc.update("UPDATE conversation_turns SET status='CANCELED' WHERE request_id=? AND lease_id=? AND status='PROCESSING'", turn.requestId().toString(), turn.lease().toString());
    }

    @Transactional
    public ChatMessageDto sendMedicineImageMessage(
            Long elderlyId,
            Long conversationId,
            MultipartFile imageFile,
            String question) {
        if (imageFile == null || imageFile.isEmpty()) {
            throw new ApiException(400, "Vui lòng chọn hoặc chụp ảnh thuốc để cháu xem giúp bác nhé.");
        }
        if (imageFile.getSize() > MAX_IMAGE_BYTES) {
            throw new ApiException(413, "Ảnh vượt quá dung lượng tối đa 10MB. Bác vui lòng chọn ảnh nhẹ hơn nhé.");
        }
        String mime = resolveMultipartImageMime(imageFile.getContentType(), imageFile.getOriginalFilename());
        try {
            String base64 = Base64.getEncoder().encodeToString(imageFile.getBytes());
            return sendMedicineImageMessage(elderlyId, conversationId, base64, mime, question);
        } catch (IOException e) {
            throw new ApiException(400, "Không thể đọc dữ liệu ảnh. Bác vui lòng thử lại.");
        }
    }

    @Transactional
    public ChatMessageDto sendMedicineImageMessage(
            Long elderlyId,
            Long conversationId,
            String rawBase64,
            String rawMimeType,
            String question) {
        var conversation = conversations.findLockedById(conversationId)
                .orElseThrow(() -> new ApiException(404, "Conversation not found"));
        if (!conversation.getElderly().getId().equals(elderlyId)) {
            throw new ApiException(403, "Not authorized");
        }

        ValidatedImage validated = validateAndNormalizeImage(rawBase64, rawMimeType);
        String resolvedQuestion = (question != null && !question.isBlank())
                ? question.trim()
                : DEFAULT_MEDICINE_QUESTION;

        StoredThumbnail thumbnail = createThumbnailForStorage(
                validated.bytes(), validated.cleanBase64(), validated.mimeType());

        ChatMessage userMsg = new ChatMessage(conversation, MessageSender.USER, resolvedQuestion);
        userMsg.setMessageType("MEDICINE_IMAGE");
        userMsg.setImageBase64(thumbnail.base64());
        userMsg.setImageMimeType(thumbnail.mimeType());
        messages.saveAndFlush(userMsg);

        List<Map<String, String>> history = recentHistory(conversationId);
        if (!history.isEmpty() && history.getLast().get("content").equals(resolvedQuestion)) {
            history.removeLast();
        }

        String name = conversation.getElderly() != null ? conversation.getElderly().getFullName() : "bác";
        String reply = null;
        if (deepSeekService != null && deepSeekService.isEnabled()) {
            reply = deepSeekService.analyzeMedicineImage(
                    resolvedQuestion, name, validated.cleanBase64(), validated.mimeType(), history);
        }
        if (reply == null || reply.isBlank()) {
            log.warn("Medicine vision unavailable for conversationId={}", conversationId);
            throw new ApiException(
                    503,
                    "Hiện tại cháu chưa đọc được ảnh thuốc lúc này. Bác vui lòng chụp lại rõ nét hơn hoặc thử lại sau ít phút nhé ạ."
            );
        }

        ChatMessage aiMsg = messages.saveAndFlush(new ChatMessage(conversation, MessageSender.AI, reply));
        conversation.setLastMessageAt(Instant.now());
        conversations.save(conversation);
        return ChatMessageDto.fromEntity(aiMsg);
    }

    private List<Map<String, String>> recentHistory(Long conversationId) {
        var history = new ArrayList<Map<String, String>>();
        var recent = new ArrayList<>(messages.findTop6ByConversationIdOrderByCreatedAtDesc(conversationId));
        Collections.reverse(recent);
        for (var message : recent) {
            history.add(Map.of(
                    "role", message.getSender() == MessageSender.USER ? "user" : "assistant",
                    "content", message.getContent()
            ));
        }
        return history;
    }

    @Transactional(readOnly = true)
    public List<ChatMessageDto> getMessages(Long userId, Long conversationId) {
        var conversation = conversations.findById(conversationId).orElseThrow(() -> new ApiException(404, "Conversation not found"));
        Long owner = conversation.getElderly().getId();
        if (!owner.equals(userId)) {
            boolean accepted = links.existsByCaregiverIdAndElderlyId(userId, owner);
            boolean permission = links.findByCaregiverIdAndElderlyId(userId, owner).map(link -> Boolean.TRUE.equals(link.getCanViewConversations())).orElse(false);
            if (!accepted || !permission) throw new ApiException(403, "Not authorized");
        }
        var recent = new ArrayList<>(messages.findTop200ByConversationIdOrderByCreatedAtDesc(conversationId));
        Collections.reverse(recent);
        return recent.stream().map(ChatMessageDto::fromEntity).toList();
    }

    private ValidatedImage validateAndNormalizeImage(String rawBase64, String rawMimeType) {
        if (rawBase64 == null || rawBase64.isBlank()) {
            throw new ApiException(400, "Vui lòng chọn hoặc chụp ảnh thuốc để cháu xem giúp bác nhé.");
        }
        String trimmed = rawBase64.trim();
        String mime = normalizeImageMime(rawMimeType);
        Matcher dataUriMatcher = DATA_URI_PATTERN.matcher(trimmed);
        if (dataUriMatcher.matches()) {
            if (mime == null) mime = normalizeImageMime(dataUriMatcher.group(1));
            trimmed = dataUriMatcher.group(2);
        }
        if (mime == null) mime = "image/jpeg";
        if (!ALLOWED_IMAGE_MIMES.contains(mime)) {
            throw new ApiException(400, "Định dạng ảnh không được hỗ trợ. Bác vui lòng chọn ảnh JPG, PNG hoặc WEBP nhé.");
        }
        String cleanBase64 = trimmed.replaceAll("\\s+", "");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(cleanBase64);
        } catch (IllegalArgumentException e) {
            throw new ApiException(400, "Dữ liệu ảnh không hợp lệ. Bác vui lòng chụp hoặc chọn lại ảnh nhé.");
        }
        if (bytes.length == 0) {
            throw new ApiException(400, "Dữ liệu ảnh trống. Bác vui lòng chụp hoặc chọn lại ảnh nhé.");
        }
        if (bytes.length > MAX_IMAGE_BYTES) {
            throw new ApiException(413, "Ảnh vượt quá dung lượng tối đa 10MB. Bác vui lòng chọn ảnh nhẹ hơn nhé.");
        }
        return new ValidatedImage(cleanBase64, mime, bytes);
    }

    private static String normalizeImageMime(String rawMime) {
        if (rawMime == null || rawMime.isBlank()) return null;
        int semicolon = rawMime.indexOf(';');
        String base = (semicolon >= 0 ? rawMime.substring(0, semicolon) : rawMime).trim().toLowerCase(Locale.ROOT);
        return "image/jpg".equals(base) ? "image/jpeg" : base.isEmpty() ? null : base;
    }

    private static String resolveMultipartImageMime(String contentType, String originalFilename) {
        String normalized = normalizeImageMime(contentType);
        if (normalized != null && ALLOWED_IMAGE_MIMES.contains(normalized)) return normalized;
        if (originalFilename != null) {
            String lower = originalFilename.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".webp")) return "image/webp";
            if (lower.endsWith(".gif")) return "image/gif";
            if (lower.endsWith(".heic")) return "image/heic";
            if (lower.endsWith(".heif")) return "image/heif";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        }
        return normalized != null ? normalized : "image/jpeg";
    }

    private static StoredThumbnail createThumbnailForStorage(byte[] originalBytes, String cleanBase64, String mimeType) {
        try {
            BufferedImage source = ImageIO.read(new ByteArrayInputStream(originalBytes));
            if (source != null && source.getWidth() > 0 && source.getHeight() > 0) {
                double scale = Math.min(1.0, (double) THUMBNAIL_MAX_DIMENSION / Math.max(source.getWidth(), source.getHeight()));
                int targetW = Math.max(1, (int) Math.round(source.getWidth() * scale));
                int targetH = Math.max(1, (int) Math.round(source.getHeight() * scale));
                BufferedImage rgbImage = new BufferedImage(targetW, targetH, BufferedImage.TYPE_INT_RGB);
                Graphics2D g2d = rgbImage.createGraphics();
                try {
                    g2d.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    g2d.fillRect(0, 0, targetW, targetH);
                    g2d.drawImage(source, 0, 0, targetW, targetH, null);
                } finally {
                    g2d.dispose();
                }
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                if (ImageIO.write(rgbImage, "jpg", baos)) {
                    byte[] thumbBytes = baos.toByteArray();
                    if (thumbBytes.length > 0 && thumbBytes.length <= originalBytes.length) {
                        return new StoredThumbnail(Base64.getEncoder().encodeToString(thumbBytes), "image/jpeg");
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to bounded original payload
        }
        if (cleanBase64.length() <= MAX_STORED_RAW_BASE64_LENGTH) {
            return new StoredThumbnail(cleanBase64, mimeType);
        }
        return new StoredThumbnail(null, mimeType);
    }

    private record ValidatedImage(String cleanBase64, String mimeType, byte[] bytes) {}

    private record StoredThumbnail(String base64, String mimeType) {}
}
