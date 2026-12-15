package com.mimamori.friends;

import com.mimamori.common.ApiException;
import com.mimamori.friends.FriendsController.*;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FriendsService {
    private final JdbcTemplate db;

    public FriendsService(JdbcTemplate db) { this.db = db; }

    public record Neighbor(String handle, Hobby hobby, String status, boolean greeted, boolean sent) {}
    public record Circle(String handle, Hobby hobby, int secondsLeft, List<Neighbor> people) {}

    // Cells are hundredths of a degree. Never return cells to clients.
    private static final String DISTANCE = """
        ST_Distance_Sphere(POINT(IF(a.lon_cell=-18000,180,a.lon_cell/100),a.lat_cell/100),
                           POINT(IF(b.lon_cell=-18000,180,b.lon_cell/100),b.lat_cell/100))
        """;
    private static final String NEAR = """
        FROM friend_profiles a JOIN friend_profiles b ON a.owner <> b.owner
        JOIN users u ON u.id=b.owner AND u.role='ELDERLY'
        WHERE a.owner=? AND a.visible_until>UTC_TIMESTAMP(6) AND b.visible_until>UTC_TIMESTAMP(6)
          AND ABS(a.lat_cell-b.lat_cell)<=5 AND
        """ + DISTANCE + " <=5000 ";

    private void elderly(long owner) {
        if (db.queryForObject("SELECT COUNT(*) FROM users WHERE id=? AND role='ELDERLY'", Integer.class, owner) != 1)
            throw new ApiException(403, "Elderly account required");
    }

    @Transactional
    public void show(long owner, Discovery input) {
        elderly(owner);
        db.update("""
            INSERT INTO friend_profiles(owner,handle,hobby,lat_cell,lon_cell,visible_until)
            VALUES(?,?,?,?,?,UTC_TIMESTAMP(6)+INTERVAL 1 HOUR)
            ON DUPLICATE KEY UPDATE hobby=?,lat_cell=?,lon_cell=?,visible_until=UTC_TIMESTAMP(6)+INTERVAL 1 HOUR
            """, owner, UUID.randomUUID().toString(), input.hobby().name(), input.latCell(), input.lonCell(),
            input.hobby().name(), input.latCell(), input.lonCell());
    }

    public void hide(long owner) {
        elderly(owner);
        db.update("UPDATE friend_profiles SET lat_cell=NULL,lon_cell=NULL,visible_until=NULL WHERE owner=?", owner);
    }

    @Scheduled(fixedDelay = 60000, initialDelay = 60000)
    public void expire() {
        db.update("UPDATE friend_profiles SET lat_cell=NULL,lon_cell=NULL,visible_until=NULL WHERE visible_until<=UTC_TIMESTAMP(6)");
    }

    @Transactional(readOnly = true)
    public Circle circle(long owner) {
        elderly(owner);
        var profiles = db.query("""
            SELECT handle,hobby,GREATEST(0,TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(6),visible_until)) remaining
            FROM friend_profiles WHERE owner=?
            """, (r,i) -> new Circle(r.getString(1), Hobby.valueOf(r.getString(2)), r.getInt(3), new ArrayList<>()), owner);
        if (profiles.isEmpty()) return new Circle("", Hobby.WALK, 0, List.of());
        var circle = profiles.getFirst();
        circle.people().addAll(db.query("""
            SELECT b.handle,b.hobby,
              IF(p.state='PENDING',IF(p.actor=?,'SENT','RECEIVED'),p.state),
              IF(p.first_id=?,p.second_hello,p.first_hello)>UTC_TIMESTAMP(6)-INTERVAL 1 DAY,
              IF(p.first_id=?,p.first_hello,p.second_hello)>UTC_TIMESTAMP(6)-INTERVAL 1 DAY
            FROM friend_pairs p JOIN friend_profiles b ON b.owner=IF(p.first_id=?,p.second_id,p.first_id)
            JOIN users u ON u.id=b.owner AND u.role='ELDERLY'
            WHERE ? IN (p.first_id,p.second_id) AND (p.state<>'BLOCKED' OR p.actor=?)
            ORDER BY p.updated DESC
            """, (r,i) -> new Neighbor(r.getString(1), Hobby.valueOf(r.getString(2)), r.getString(3),
                r.getBoolean(4), r.getBoolean(5)), owner,owner,owner,owner,owner,owner));
        if (circle.secondsLeft() > 0) {
            circle.people().addAll(db.query("SELECT b.handle,b.hobby," + DISTANCE + "<=2000 " + NEAR + """
                AND NOT EXISTS (SELECT 1 FROM friend_pairs p
                  WHERE p.first_id=LEAST(a.owner,b.owner) AND p.second_id=GREATEST(a.owner,b.owner))
                ORDER BY b.hobby=a.hobby DESC,b.handle LIMIT 20
                """, (r,i) -> new Neighbor(r.getString(1), Hobby.valueOf(r.getString(2)),
                    r.getBoolean(3) ? "CLOSE" : "NEAR", false, false), owner));
        }
        return circle;
    }

    @Transactional
    public void act(long owner, UUID handle, Action action) {
        elderly(owner);
        long peer = db.query("SELECT owner FROM friend_profiles WHERE handle=?", (r,i) -> r.getLong(1),
            handle.toString()).stream().findFirst().orElseThrow(FriendsService::invalid);
        if (owner == peer) throw invalid();
        long a = Math.min(owner,peer), b = Math.max(owner,peer);
        // Lock in a consistent order for simultaneous invitations or changes to visibility.
        if (db.queryForList("SELECT owner FROM friend_profiles WHERE owner IN (?,?) ORDER BY owner FOR UPDATE",
                Long.class,a,b).size() != 2) throw invalid();
        elderly(peer);
        String pair = " WHERE first_id=? AND second_id=?";
        switch (action) {
            case INVITE, BLOCK -> {
                var existing = db.query("SELECT state FROM friend_pairs" + pair + " FOR UPDATE",
                    (r,i) -> r.getString(1), a,b);
                if (existing.contains("BLOCKED")) throw invalid();
                if (existing.isEmpty()) {
                    if (db.queryForList("SELECT b.owner " + NEAR + " AND b.owner=? FOR UPDATE", Long.class,owner,peer).isEmpty())
                        throw invalid();
                } else if (action == Action.INVITE) throw invalid();
                else if (existing.contains("FRIEND")) {
                    db.update("DELETE FROM friend_messages WHERE first_id=? AND second_id=?", a,b);
                }
                if (action == Action.INVITE && db.update("""
                    UPDATE friend_profiles SET last_invite=UTC_TIMESTAMP(6)
                    WHERE owner=? AND (last_invite IS NULL OR last_invite<UTC_TIMESTAMP(6)-INTERVAL 10 SECOND)
                    """,owner) != 1) throw new ApiException(429, "Wait before inviting again");
                db.update("""
                    INSERT INTO friend_pairs(first_id,second_id,actor,state,updated) VALUES(?,?,?,?,UTC_TIMESTAMP(6))
                    ON DUPLICATE KEY UPDATE actor=?,state='BLOCKED',updated=UTC_TIMESTAMP(6),first_hello=NULL,second_hello=NULL
                    """,a,b,owner,action == Action.BLOCK ? "BLOCKED" : "PENDING",owner);
            }
            case ACCEPT -> changed(db.update("UPDATE friend_pairs SET state='FRIEND',updated=UTC_TIMESTAMP(6)" +
                pair + " AND state='PENDING' AND actor=?",a,b,peer));
            case DECLINE, CANCEL, UNBLOCK -> changed(db.update("DELETE FROM friend_pairs" + pair +
                " AND state=? AND actor=?",a,b,action == Action.UNBLOCK ? "BLOCKED" : "PENDING",
                action == Action.DECLINE ? peer : owner));
            case REMOVE -> changed(db.update("DELETE FROM friend_pairs" + pair + " AND state='FRIEND'",a,b));
            case HELLO -> {
                String field = owner == a ? "first_hello" : "second_hello";
                changed(db.update("UPDATE friend_pairs SET " + field + "=UTC_TIMESTAMP(6),updated=UTC_TIMESTAMP(6)" +
                    pair + " AND state='FRIEND' AND (" + field + " IS NULL OR " + field +
                    "<=UTC_TIMESTAMP(6)-INTERVAL 1 DAY)",a,b));
            }
        }
    }

    private static ApiException invalid() { return new ApiException(409, "Friend action unavailable"); }
    private static void changed(int count) { if (count != 1) throw invalid(); }
}
