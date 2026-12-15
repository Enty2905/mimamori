package com.mimamori.friends;

import com.mimamori.common.ApiException;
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

    public record Contact(String kind, String handle, String name, String preview, Instant lastSent) {}
    public record FriendMessage(long id, boolean mine, String text, Instant sent) {}
    private record Pair(long first, long second) {}

    @Transactional(readOnly=true)
    public List<Contact> contacts(long owner) {
        // Family contacts use the existing family endpoints. Never expose a friend's account ID.
        var result = db.query("""
            SELECT u.id,u.full_name,
              (SELECT text_body FROM family_messages WHERE relationship_id=r.id
               AND sent>NOW()-INTERVAL 7 DAY ORDER BY sent DESC,id DESC LIMIT 1) body,
              (SELECT MAX(sent) FROM family_messages WHERE relationship_id=r.id AND sent>NOW()-INTERVAL 7 DAY) typed,
              (SELECT MAX(sent) FROM family_voice WHERE relationship_id=r.id AND sent>NOW()-INTERVAL 7 DAY) voiced
            FROM family_relationships r JOIN users u ON u.id=IF(r.elderly_id=?,r.caregiver_id,r.elderly_id)
            WHERE r.status='ACCEPTED' AND ? IN (r.elderly_id,r.caregiver_id)
            """,(r,i) -> {
                var typed = r.getTimestamp("typed");
                var voiced = r.getTimestamp("voiced");
                boolean voice = voiced != null && (typed == null || voiced.after(typed));
                return new Contact("FAMILY",r.getString("id"),r.getString("full_name"),
                    voice ? null : r.getString("body"),voice ? voiced.toInstant() : typed == null ? null : typed.toInstant());
            },owner,owner);
        result.addAll(db.query("""
            SELECT f.handle,m.text_body,m.sent
            FROM friend_pairs p JOIN friend_profiles f ON f.owner=IF(p.first_id=?,p.second_id,p.first_id)
            JOIN users u ON u.id=f.owner AND u.role='ELDERLY'
            JOIN users me ON me.id=? AND me.role='ELDERLY'
            LEFT JOIN friend_messages m ON m.id=(
                SELECT id FROM friend_messages WHERE first_id=p.first_id AND second_id=p.second_id
                AND sent>NOW()-INTERVAL 7 DAY ORDER BY sent DESC,id DESC LIMIT 1)
            WHERE p.state='FRIEND' AND ? IN (p.first_id,p.second_id)
            """,(r,i) -> new Contact("FRIEND",r.getString(1),null,r.getString(2),
                r.getTimestamp(3)==null ? null : r.getTimestamp(3).toInstant()),owner,owner,owner));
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
            SELECT id,sender,text_body,sent FROM friend_messages
            WHERE first_id=? AND second_id=? AND sent>NOW()-INTERVAL 7 DAY
            ORDER BY sent DESC,id DESC LIMIT 60
            """,(r,i) -> new FriendMessage(r.getLong(1),r.getLong(2)==owner,r.getString(3),
                r.getTimestamp(4).toInstant()),p.first,p.second);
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
        var p = requireFriend(owner,handle);
        if (db.queryForObject("SELECT COUNT(*) FROM friend_messages WHERE sender=? AND client_id=?",
                Integer.class,owner,client.toString()) > 0) return;
        byte[] audio = null;
        if (encoded != null) {
            try { audio = Base64.getDecoder().decode(encoded); }
            catch (IllegalArgumentException e) { throw new ApiException(400,"Invalid audio"); }
            if (audio.length < 32 || audio.length > 750000 || ByteBuffer.wrap(audio).getInt(4) != 0x66747970)
                throw new ApiException(400,"Expected M4A");
        }
        if (db.queryForObject("""
            SELECT COUNT(*) FROM friend_messages WHERE sender=? AND sent>NOW()-INTERVAL 1 HOUR
              AND (text_body IS NULL)=?
            """,Integer.class,owner,audio!=null) >= (audio!=null ? 30 : 300))
            throw new ApiException(429,"Message limit");
        db.update("""
            INSERT INTO friend_messages(first_id,second_id,sender,client_id,text_body,audio)
            VALUES(?,?,?,?,?,?)
            """,p.first,p.second,owner,client.toString(),text,audio);
    }

    @Scheduled(fixedDelay=3600000,initialDelay=60000)
    public void expireMessages() {
        db.update("DELETE FROM friend_messages WHERE sent<=NOW()-INTERVAL 7 DAY");
    }
}
