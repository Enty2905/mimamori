package com.mimamori.common;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Base64;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;

/**
 * Shared validation and thumbnail compression helpers for user-uploaded chat and scan images.
 */
public final class ChatImageHelper {
    public static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;
    public static final int MAX_STORED_RAW_BASE64_LENGTH = 700_000;
    public static final Set<String> ALLOWED_IMAGE_MIMES = Set.of(
            "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"
    );
    private static final Pattern DATA_URI_PATTERN =
            Pattern.compile("^data:([^;]+);base64,(.*)$", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

    private ChatImageHelper() {}

    public static ValidatedImage validateAndNormalizeImage(String rawBase64, String rawMimeType, String emptyPrompt) {
        if (rawBase64 == null || rawBase64.isBlank()) {
            throw new ApiException(400, emptyPrompt);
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
            throw new ApiException(400, "Định dạng ảnh không được hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WEBP.");
        }
        String cleanBase64 = trimmed.replaceAll("\\s+", "");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(cleanBase64);
        } catch (IllegalArgumentException e) {
            throw new ApiException(400, "Dữ liệu ảnh không hợp lệ. Vui lòng chụp hoặc chọn lại ảnh.");
        }
        if (bytes.length == 0) {
            throw new ApiException(400, "Dữ liệu ảnh trống. Vui lòng chụp hoặc chọn lại ảnh.");
        }
        if (bytes.length > MAX_IMAGE_BYTES) {
            throw new ApiException(413, "Ảnh vượt quá dung lượng tối đa 10MB. Vui lòng chọn ảnh nhẹ hơn.");
        }
        return new ValidatedImage(cleanBase64, mime, bytes);
    }

    public static String normalizeImageMime(String rawMime) {
        if (rawMime == null || rawMime.isBlank()) return null;
        int semicolon = rawMime.indexOf(';');
        String base = (semicolon >= 0 ? rawMime.substring(0, semicolon) : rawMime).trim().toLowerCase(Locale.ROOT);
        return "image/jpg".equals(base) ? "image/jpeg" : base.isEmpty() ? null : base;
    }

    public static String resolveMultipartImageMime(String contentType, String originalFilename) {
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

    public static StoredThumbnail createThumbnailForStorage(
            byte[] originalBytes,
            String cleanBase64,
            String mimeType,
            int maxDimension) {
        try {
            BufferedImage source = ImageIO.read(new ByteArrayInputStream(originalBytes));
            if (source != null && source.getWidth() > 0 && source.getHeight() > 0) {
                double scale = Math.min(1.0, (double) maxDimension / Math.max(source.getWidth(), source.getHeight()));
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

    public record ValidatedImage(String cleanBase64, String mimeType, byte[] bytes) {}

    public record StoredThumbnail(String base64, String mimeType) {}
}
