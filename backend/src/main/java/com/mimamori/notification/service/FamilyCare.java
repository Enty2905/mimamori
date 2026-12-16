package com.mimamori.notification.service;

import com.mimamori.common.ApiException;
import com.mimamori.common.ChatImageHelper;
import com.mimamori.userprofile.repository.FamilyRelationshipRepository;
import java.util.*;
import java.time.*;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class FamilyCare {
    private final JdbcTemplate db;
    private final FamilyRelationshipRepository links;
    private final NotificationService notices;
    private final CareUpdates updates;

    public FamilyCare(JdbcTemplate db, FamilyRelationshipRepository links, NotificationService notices, CareUpdates updates) {
        this.db = db;
        this.links = links;
        this.notices = notices;
        this.updates = updates;
    }

    private long elder(long owner, long peer) {
        if (links.existsByCaregiverIdAndElderlyId(owner, peer)) return peer;
        if (links.existsByCaregiverIdAndElderlyId(peer, owner)) return owner;
        throw new ApiException(403, "Link required");
    }

    public record Report(LocalDate fromDate, LocalDate toDate, int days, int flags,
                         int priorDays, int priorFlags, int taken, int due, String trend, int skipDays, int confirmedDays,
                         int priorSkipDays, int priorConfirmedDays, String medicationTrend) {}

    // Posterior predictive upper tail under a Beta(1,1) prior, updated with
    // the previous 28 days. Missing check-ins are excluded from both windows.
    public static String trend(int days,int flags,int priorDays,int priorFlags) {
        if (priorDays<10 || days<4) return "SPARSE";
        double tail=0;
        double a=priorFlags+1, b=priorDays-priorFlags+1;
        for (int k=flags;k<=days;k++) {
            double p=1;
            for (int i=0;i<days;i++) {
                p *= (i<k ? a+i : b+i-k)/(a+b+i);
                if (i<k) p *= (double)(days-i)/(i+1);
            }
            tail+=p;
        }
        return flags>=2 && tail<0.05 ? "CHANGE" : "STEADY";
    }

    public Report report(long owner,long peer) {
        if (elder(owner,peer)!=peer) throw new ApiException(403,"Caregiver required");
        var zone=ZoneId.of(db.queryForObject("SELECT time_zone FROM users WHERE id=?",String.class,peer));
        var today=LocalDate.now(zone);
        var start=today.minusDays(6);
        int[] counts=new int[4];
        db.query("SELECT checkin_date,concerning_flag FROM daily_checkins WHERE elderly_id=? AND checkin_date BETWEEN ? AND ?",
            (org.springframework.jdbc.core.RowCallbackHandler) r->{
                int index=r.getDate(1).toLocalDate().isBefore(start)?2:0;
                counts[index]++;
                if (r.getBoolean(2)) counts[index+1]++;
            },peer,today.minusDays(34),today);
        // Only explicit decisions count as observations. A pending offline sync is unknown.
        var decisions=new HashMap<LocalDate,Boolean>();
        db.query("""
            SELECT scheduled_at,status FROM medication_logs WHERE elderly_id=? AND canceled=0
              AND status IN ('TAKEN','SKIPPED') AND scheduled_at BETWEEN ? AND ?
            """,(org.springframework.jdbc.core.RowCallbackHandler) r->{
                var day=r.getTimestamp(1).toInstant().atZone(zone).toLocalDate();
                decisions.merge(day,"SKIPPED".equals(r.getString(2)),Boolean::logicalOr);
            },peer,java.sql.Timestamp.from(today.minusDays(34).atStartOfDay(zone).toInstant()),java.sql.Timestamp.from(Instant.now()));
        int[] meds=new int[4];
        decisions.forEach((day,skipped)->{
            int index=day.isBefore(start)?2:0;
            meds[index]++;
            if (skipped) meds[index+1]++;
        });
        return db.queryForObject("""
            SELECT COUNT(*), COUNT(CASE WHEN status='TAKEN' THEN 1 END) FROM medication_logs
            WHERE elderly_id=? AND canceled=0 AND scheduled_at BETWEEN ? AND ?
            """,(r,i)->new Report(start,today,counts[0],counts[1],counts[2],counts[3],r.getInt(2),r.getInt(1),
                trend(counts[0],counts[1],counts[2],counts[3]),meds[1],meds[0],meds[3],meds[2],
                trend(meds[0],meds[1],meds[2],meds[3])),peer,
                java.sql.Timestamp.from(start.atStartOfDay(zone).toInstant()),java.sql.Timestamp.from(Instant.now()));
    }

    public record Clip(long id, long sender, Instant sent) {}
    public List<Clip> history(long owner, long peer) {
        elder(owner, peer);
        return db.query("""
            SELECT id,sender,sent FROM family_voice WHERE sent>NOW()-INTERVAL 7 DAY
            AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) ORDER BY id DESC LIMIT 10
            """, (r,i)->new Clip(r.getLong(1),r.getLong(2),r.getTimestamp(3).toInstant()), owner,peer,peer,owner);
    }

    public String listen(long owner, long peer, long id) {
        elder(owner, peer);
        return db.query("""
            SELECT audio FROM family_voice WHERE id=? AND sent>NOW()-INTERVAL 7 DAY
            AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))
            """, (r,i)->Base64.getEncoder().encodeToString(r.getBytes(1)), id,owner,peer,peer,owner)
            .stream().findFirst().orElseThrow(()->new ApiException(404,"Clip unavailable"));
    }

    public void send(long owner, long peer, UUID client, String encoded) {
        long elder = elder(owner,peer);
        byte[] audio;
        try { audio = Base64.getDecoder().decode(encoded); }
        catch (IllegalArgumentException e) { throw new ApiException(400,"Invalid audio"); }
        if (audio.length < 32 || java.nio.ByteBuffer.wrap(audio).getInt(4) != 0x66747970)
            throw new ApiException(400,"Expected M4A");
        db.queryForObject("SELECT id FROM users WHERE id=? FOR UPDATE",Long.class,owner);
        if (db.queryForObject("SELECT COUNT(*) FROM family_voice WHERE sender=? AND client_id=?",Integer.class,owner,client.toString())>0) return;
        if (db.queryForObject("SELECT COUNT(*) FROM family_voice WHERE sender=? AND sent>NOW()-INTERVAL 1 HOUR",Integer.class,owner)>=30)
            throw new ApiException(429,"Voice limit");
        long caregiver=owner==elder?peer:owner;
        var link=links.findByCaregiverIdAndElderlyId(caregiver,elder).orElseThrow(()->new ApiException(403,"Link required"));
        db.update("INSERT INTO family_voice(relationship_id,sender,recipient,client_id,audio) VALUES(?,?,?,?,?)",
                link.getId(),owner,peer,client.toString(),audio);
        notices.sendOnce(peer,"VOICE",null,"VOICE:"+client);
        updates.changed(elder);
    }

    public record MessageItem(String uid, String kind, long id, long sender, String text, Instant sent, String imageBase64, String imageMimeType) {}

    public List<MessageItem> messages(long owner, long peer) {
        elder(owner, peer);
        var items = db.query("""
            SELECT uid, kind, id, sender, text_body, sent, image_base64, image_mime_type FROM (
                SELECT CONCAT(IF(message_type = 'IMAGE', 'IMAGE', 'TEXT'), ':', id) AS uid,
                       message_type AS kind, id, sender, text_body, sent, image_base64, image_mime_type
                FROM family_messages
                WHERE sent > NOW() - INTERVAL 7 DAY
                  AND ((sender = ? AND recipient = ?) OR (sender = ? AND recipient = ?))
                UNION ALL
                SELECT CONCAT('VOICE:', id) AS uid, 'VOICE' AS kind, id, sender, NULL AS text_body, sent, NULL AS image_base64, NULL AS image_mime_type
                FROM family_voice
                WHERE sent > NOW() - INTERVAL 7 DAY
                  AND ((sender = ? AND recipient = ?) OR (sender = ? AND recipient = ?))
            ) combined
            ORDER BY sent DESC, id DESC
            LIMIT 60
            """,
            (r, i) -> new MessageItem(
                r.getString(1),
                r.getString(2),
                r.getLong(3),
                r.getLong(4),
                r.getString(5),
                r.getTimestamp(6).toInstant(),
                r.getString(7),
                r.getString(8)
            ),
            owner, peer, peer, owner, owner, peer, peer, owner
        );
        Collections.reverse(items);
        return items;
    }

    public void sendText(long owner, long peer, UUID client, String text) {
        String trimmed = text == null ? "" : text.strip();
        if (trimmed.isEmpty() || trimmed.length() > 1000) throw new ApiException(400, "Invalid message");
        insertFamilyMessage(owner, peer, client, "TEXT", trimmed, null, null);
    }

    public void sendImage(long owner, long peer, UUID client, String rawBase64, String rawMimeType, String caption) {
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
        insertFamilyMessage(owner, peer, client, "IMAGE", trimmedCaption, stored.base64(), stored.mimeType());
    }

    private void insertFamilyMessage(
            long owner, long peer, UUID client, String messageType, String textBody, String imageBase64, String imageMimeType) {
        long elder = elder(owner, peer);
        db.queryForObject("SELECT id FROM users WHERE id=? FOR UPDATE", Long.class, owner);
        if (db.queryForObject("SELECT COUNT(*) FROM family_messages WHERE sender=? AND client_id=?", Integer.class, owner, client.toString()) > 0) return;
        if (db.queryForObject("SELECT COUNT(*) FROM family_messages WHERE sender=? AND sent>NOW()-INTERVAL 1 HOUR", Integer.class, owner) >= 60)
            throw new ApiException(429, "Message limit");
        long caregiver = owner == elder ? peer : owner;
        var link = links.findByCaregiverIdAndElderlyId(caregiver, elder).orElseThrow(() -> new ApiException(403, "Link required"));
        db.update(
                "INSERT INTO family_messages(relationship_id,sender,recipient,client_id,message_type,text_body,image_base64,image_mime_type) VALUES(?,?,?,?,?,?,?,?)",
                link.getId(), owner, peer, client.toString(), messageType, textBody, imageBase64, imageMimeType);
        notices.sendOnce(peer, "MESSAGE", null, "MSG:" + client);
        updates.changed(elder);
    }

    public record Position(double latitude,double longitude,Instant shared) {}
    public void share(long owner, UUID request, double lat, double lon) {
        String key = owner + ":SOS:" + request;
        int changed = db.update("""
            INSERT INTO sos_position(incident,latitude,longitude)
            SELECT incident_key,?,? FROM care_alerts WHERE incident_key=? AND elderly_id=? AND alert_type='EMERGENCY'
            AND is_resolved=0 AND created_at>NOW()-INTERVAL 5 MINUTE LIMIT 1
            """,lat,lon,key,owner);
        if (changed==0) throw new ApiException(409,"Inactive SOS");
        updates.changed(owner);
    }

    public List<Position> position(long owner,long id) {
        return db.query("""
            SELECT p.latitude,p.longitude,p.shared FROM sos_position p JOIN care_alerts a ON a.incident_key=p.incident
            JOIN family_relationships f ON f.elderly_id=a.elderly_id AND f.caregiver_id=a.caregiver_id
            WHERE a.id=? AND a.caregiver_id=? AND f.status='ACCEPTED' AND a.is_resolved=0 AND p.shared>NOW()-INTERVAL 1 HOUR
            """,(r,i)->new Position(r.getDouble(1),r.getDouble(2),r.getTimestamp(3).toInstant()),id,owner);
    }

    @Scheduled(fixedDelay=10000)
    public void remind() {
        var ids = db.queryForList("""
            SELECT a.id FROM care_alerts a WHERE alert_type='EMERGENCY' AND is_resolved=0
            AND created_at BETWEEN NOW()-INTERVAL 1 HOUR AND NOW()-INTERVAL 60 SECOND
            AND (call_status IS NULL OR call_status='UNREACHED')
            AND EXISTS (SELECT 1 FROM family_relationships f WHERE f.caregiver_id=a.caregiver_id
                AND f.elderly_id=a.elderly_id AND f.status='ACCEPTED')
            AND NOT EXISTS (SELECT 1 FROM notifications WHERE event_key=CONVERT(CONCAT(a.caregiver_id,':SOS_RETRY:',a.id) USING utf8mb4) COLLATE utf8mb4_unicode_ci)
            ORDER BY a.id LIMIT 100 FOR UPDATE SKIP LOCKED
            """,Long.class);
        for (long id:ids) {
            var row=db.queryForMap("SELECT caregiver_id,elderly_id FROM care_alerts WHERE id=?",id);
            Long peer=(Long)row.get("caregiver_id");
            if (peer!=null && links.existsByCaregiverIdAndElderlyId(peer,(Long)row.get("elderly_id")))
                notices.sendOnce(peer,"ALERT",id,"SOS_RETRY:"+id);
        }
    }

    @Scheduled(fixedDelay=600000)
    public void purge() {
        db.update("DELETE FROM family_messages WHERE sent<=NOW()-INTERVAL 7 DAY");
        db.update("DELETE FROM family_voice WHERE sent<=NOW()-INTERVAL 7 DAY");
        db.update("DELETE FROM sos_position WHERE shared<=NOW()-INTERVAL 1 HOUR");
    }
}
