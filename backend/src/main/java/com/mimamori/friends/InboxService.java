package com.mimamori.friends;

import com.mimamori.common.ApiException;
import com.mimamori.common.ChatImageHelper;
import java.nio.ByteBuffer;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class InboxService {
    private final JdbcTemplate db;

    public InboxService(JdbcTemplate db) { this.db = db; }

    public record Contact(String kind, String handle, String name, String preview, Instant lastSent, String avatarUrl, String peerRole) {}
    public record FriendMessage(long id, boolean mine, String text, Instant sent, String kind, String imageBase64, String imageMimeType) {}
    private record Pair(long first, long second) {}

    @Transactional(readOnly=true)
    public List<Contact> contacts(long owner) {
        // Family contacts use the existing family endpoints. Never expose a friend's account ID.
        var result = db.query("""
            SELECT u.id,u.full_name,u.avatar_url,u.role,
              (SELECT text_body FROM family_messages WHERE relationship_id=r.id
               AND sent>NOW()-INTERVAL 7 DAY ORDER BY sent DESC,id DESC LIMIT 1) body,
              (SELECT message_type FROM family_messages WHERE relationship_id=r.id
               AND sent>NOW()-INTERVAL 7 DAY ORDER BY sent DESC,id DESC LIMIT 1) body_type,
              (SELECT MAX(sent) FROM family_messages WHERE relationship_id=r.id AND sent>NOW()-INTERVAL 7 DAY) typed,
              (SELECT MAX(sent) FROM family_voice WHERE relationship_id=r.id AND sent>NOW()-INTERVAL 7 DAY) voiced
            FROM family_relationships r JOIN users u ON u.id=IF(r.elderly_id=?,r.caregiver_id,r.elderly_id)
            WHERE r.status='ACCEPTED' AND ? IN (r.elderly_id,r.caregiver_id)
            """,(r,i) -> {
                var typed = r.getTimestamp("typed");
                var voiced = r.getTimestamp("voiced");
                boolean voice = voiced != null && (typed == null || voiced.after(typed));
                String body = r.getString("body");
                String bodyType = r.getString("body_type");
                String preview = voice ? null : ("IMAGE".equals(bodyType) && (body == null || body.isBlank()) ? "[Hình ảnh]" : body);
                return new Contact("FAMILY",r.getString("id"),r.getString("full_name"),
                    preview,voice ? voiced.toInstant() : typed == null ? null : typed.toInstant(),
                    r.getString("avatar_url"), r.getString("role"));
            },owner,owner);
        result.addAll(db.query("""
            SELECT f.handle,m.text_body,m.message_type,m.sent,u.avatar_url
            FROM friend_pairs p JOIN friend_profiles f ON f.owner=IF(p.first_id=?,p.second_id,p.first_id)
            JOIN users u ON u.id=f.owner AND u.role='ELDERLY'
            JOIN users me ON me.id=? AND me.role='ELDERLY'
            LEFT JOIN friend_messages m ON m.id=(
                SELECT id FROM friend_messages WHERE first_id=p.first_id AND second_id=p.second_id
                AND sent>NOW()-INTERVAL 7 DAY ORDER BY sent DESC,id DESC LIMIT 1)
            WHERE p.state='FRIEND' AND ? IN (p.first_id,p.second_id)
            """,(r,i) -> {
                String body = r.getString(2);
                String msgType = r.getString(3);
                String preview = "IMAGE".equals(msgType) && (body == null || body.isBlank()) ? "[Hình ảnh]" : body;
                return new Contact("FRIEND",r.getString(1),null,preview,
                    r.getTimestamp(4)==null ? null : r.getTimestamp(4).toInstant(),
                    r.getString(5), "ELDERLY");
            },owner,owner,owner));
        result.sort(Comparator.comparing(Contact::kind)
            .thenComparing(Contact::lastSent,Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Contact::handle));
        return result;
    }

    // A locking read serializes each message with removal and blocking, even during retries.
    private Pair requireFriend(long owner, UUID handle) {
        return db.query("""
            SELECT p.first_id,p.second_id FROM friend_profiles f
            JOIN friend_pairs p ON p.first_id=LEAST(?,f.owner) AND p.second_id=GREATEST(?,f.owner)
            JOIN users me ON me.id=? AND me.role='ELDERLY'
            JOIN users peer ON peer.id=f.owner AND peer.role='ELDERLY'
            WHERE f.handle=? AND p.state='FRIEND' FOR UPDATE
            """,(r,i) -> new Pair(r.getLong(1),r.getLong(2)),owner,owner,owner,handle.toString())
            .stream().findFirst().orElseThrow(() -> new ApiException(403,"Friendship required"));
    }

    public List<FriendMessage> thread(long owner, UUID handle) {
        var p = requireFriend(owner,handle);
        var messages = db.query("""
            SELECT id,sender,text_body,sent,message_type,image_base64,image_mime_type FROM friend_messages
            WHERE first_id=? AND second_id=? AND sent>NOW()-INTERVAL 7 DAY
            ORDER BY sent DESC,id DESC LIMIT 60
            """,(r,i) -> new FriendMessage(r.getLong(1),r.getLong(2)==owner,r.getString(3),
                r.getTimestamp(4).toInstant(),r.getString(5),r.getString(6),r.getString(7)),p.first,p.second);
        Collections.reverse(messages);
        return messages;
    }

    public String listen(long owner, UUID handle, long id) {
        var p = requireFriend(owner,handle);
        return db.query("""
            SELECT audio FROM friend_messages WHERE first_id=? AND second_id=? AND id=?
              AND audio IS NOT NULL AND sent>NOW()-INTERVAL 7 DAY
            """,(r,i) -> Base64.getEncoder().encodeToString(r.getBytes(1)),p.first,p.second,id)
            .stream().findFirst().orElseThrow(() -> new ApiException(404,"Voice message unavailable"));
    }

    public void send(long owner, UUID handle, UUID client, String text, String encoded) {
        byte[] audio = null;
        if (encoded != null) {
            try { audio = Base64.getDecoder().decode(encoded); }
            catch (IllegalArgumentException e) { throw new ApiException(400,"Invalid audio"); }
            if (audio.length < 32 || audio.length > 750000 || ByteBuffer.wrap(audio).getInt(4) != 0x66747970)
                throw new ApiException(400,"Expected M4A");
        }
        String type = audio != null ? "VOICE" : "TEXT";
        insertMessage(owner, handle, client, type, text, audio, null, null);
    }

    public void sendImage(long owner, UUID handle, UUID client, String rawBase64, String rawMimeType, String caption) {
        var validated = ChatImageHelper.validateAndNormalizeImage(
                rawBase64, rawMimeType, "Vui lòng chọn ảnh để gửi.");
        var stored = ChatImageHelper.createThumbnailForStorage(
                validated.bytes(), validated.cleanBase64(), validated.mimeType(), 800);
        if (stored.base64() == null || stored.base64().isBlank()) {
            throw new ApiException(413, "Ảnh quá lớn, vui lòng chọn ảnh nhẹ hơn.");
        }
        String trimmedCaption = caption == null ? null : caption.strip();
        if (trimmedCaption != null && trimmedCaption.isEmpty()) trimmedCaption = null;
        if (trimmedCaption != null && trimmedCaption.length() > 1000) {
            trimmedCaption = trimmedCaption.substring(0, 1000);
        }
        insertMessage(owner, handle, client, "IMAGE", trimmedCaption, null, stored.base64(), stored.mimeType());
    }

    private void insertMessage(
            long owner, UUID handle, UUID client, String messageType, String text, byte[] audio, String imageBase64, String imageMimeType) {
        var p = requireFriend(owner,handle);
        if (db.queryForObject("SELECT COUNT(*) FROM friend_messages WHERE sender=? AND client_id=?",
                Integer.class,owner,client.toString()) > 0) return;
        int limit = "TEXT".equals(messageType) ? 300 : 30;
        if (db.queryForObject("""
            SELECT COUNT(*) FROM friend_messages WHERE sender=? AND sent>NOW()-INTERVAL 1 HOUR
              AND message_type=?
            """,Integer.class,owner,messageType) >= limit)
            throw new ApiException(429,"Message limit");
        db.update("""
            INSERT INTO friend_messages(first_id,second_id,sender,client_id,message_type,text_body,audio,image_base64,image_mime_type)
            VALUES(?,?,?,?,?,?,?,?,?)
            """,p.first,p.second,owner,client.toString(),messageType,text,audio,imageBase64,imageMimeType);
    }

    @Scheduled(fixedDelay=3600000,initialDelay=60000)
    public void expireMessages() {
        db.update("DELETE FROM friend_messages WHERE sent<=NOW()-INTERVAL 7 DAY");
    }
}
