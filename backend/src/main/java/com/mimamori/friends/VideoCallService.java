package com.mimamori.friends;

import com.mimamori.common.ApiException;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class VideoCallService {
    public enum VideoAction { POLL, ACCEPT, OFFER, ANSWER, CONNECTED, END }
    public enum VideoStage { RINGING, ACCEPTED, OFFER, ANSWER, CONNECTED, ENDED }
    public record VideoInvite(UUID id, String peer, String peerName) {}
    public record VideoState(VideoStage stage, String sdp, String stun) {}
    private record Pair(long caller, String source, long receiver, String target, boolean isFamily, String callerName) {}

    private static final VideoState ENDED = new VideoState(VideoStage.ENDED, null, null);
    private static final class Call {
        final Pair pair;
        final UUID id = UUID.randomUUID();
        final long deadline = Instant.now().getEpochSecond() + 45;
        long callerSeen = deadline - 45;
        long receiverSeen;
        VideoStage stage = VideoStage.RINGING;
        String description;

        Call(Pair pair) { this.pair = pair; }
        boolean expired(long now) {
            return now - callerSeen > 20 || (stage == VideoStage.RINGING ? now >= deadline : now - receiverSeen > 20);
        }
    }

    // One JVM, two entries per call. Never persist media or session descriptions.
    private final Map<Long, Call> active = new HashMap<>();
    private final JdbcTemplate db;
    private final String stun;

    public VideoCallService(JdbcTemplate db, @Value("${VIDEO_STUN_URL:stun:stun.l.google.com:19302}") String stun) {
        this.db = db;
        this.stun = stun;
    }

    private Optional<Pair> friends(long owner, UUID target) {
        return db.query("""
            SELECT a.handle, b.owner FROM friend_profiles a
            JOIN friend_profiles b ON b.handle=? AND a.owner<>b.owner
            JOIN friend_pairs p ON p.first_id=LEAST(a.owner,b.owner) AND p.second_id=GREATEST(a.owner,b.owner)
            JOIN users u ON u.id=a.owner AND u.role='ELDERLY'
            JOIN users v ON v.id=b.owner AND v.role='ELDERLY'
            WHERE a.owner=? AND p.state='FRIEND'
            """, (rs, i) -> new Pair(owner, rs.getString(1), rs.getLong(2), target.toString(), false, null),
            target.toString(), owner).stream().findFirst();
    }

    private Optional<Pair> family(long owner, long targetId) {
        if (owner == targetId) return Optional.empty();
        return db.query("""
            SELECT u.full_name FROM family_relationships r
            JOIN users u ON u.id=?
            WHERE ((r.caregiver_id=? AND r.elderly_id=?) OR (r.elderly_id=? AND r.caregiver_id=?))
              AND r.status='ACCEPTED'
            """, (rs, i) -> new Pair(owner, String.valueOf(owner), targetId, String.valueOf(targetId), true, rs.getString(1)),
            owner, owner, targetId, owner, targetId).stream().findFirst();
    }

    private Optional<Pair> resolvePair(long owner, String peer) {
        if (peer != null && peer.matches("[1-9]\\d*")) {
            try {
                return family(owner, Long.parseLong(peer));
            } catch (NumberFormatException ex) {
                throw new ApiException(400, "Invalid peer");
            }
        }
        try {
            return friends(owner, UUID.fromString(peer));
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new ApiException(400, "Invalid peer");
        }
    }

    @Scheduled(fixedDelay = 5000)
    public synchronized void expireCalls() {
        long now = Instant.now().getEpochSecond();
        active.values().removeIf(call -> call.expired(now));
    }

    public VideoInvite invite(long owner, String target) {
        Pair pair = resolvePair(owner, target)
            .orElseThrow(() -> new ApiException(403, "Friendship or family link required"));
        synchronized (this) {
            expireCalls();
            if (active.containsKey(owner) || active.containsKey(pair.receiver()))
                throw new ApiException(409, "Busy");
            Call call = new Call(pair);
            active.put(owner, call);
            active.put(pair.receiver(), call);
            return new VideoInvite(call.id, pair.target(), null);
        }
    }

    private synchronized Call current(long owner) {
        Call call = active.get(owner);
        if (call != null && call.expired(Instant.now().getEpochSecond())) {
            close(call);
            return null;
        }
        return call;
    }

    private void close(Call call) {
        active.remove(call.pair.caller(), call);
        active.remove(call.pair.receiver(), call);
        call.description = null;
    }

    private boolean linked(Call call) {
        if (call.pair.isFamily()) {
            return family(call.pair.caller(), call.pair.receiver()).isPresent();
        }
        return friends(call.pair.caller(), UUID.fromString(call.pair.target())).filter(call.pair::equals).isPresent();
    }

    public List<VideoInvite> incoming(long owner) {
        Call call = current(owner);
        if (call == null || owner != call.pair.receiver()) return List.of();
        boolean allowed = linked(call);
        synchronized (this) {
            if (!allowed) close(call);
            if (current(owner) != call || call.stage != VideoStage.RINGING) return List.of();
            return List.of(new VideoInvite(call.id, call.pair.source(), call.pair.callerName()));
        }
    }

    public VideoState signal(long owner, UUID id, VideoAction action, String sdp) {
        Call call = current(owner);
        if (call == null || !call.id.equals(id)) return ENDED;
        boolean allowed = action != VideoAction.END && linked(call);
        synchronized (this) {
            if (current(owner) != call) return ENDED;
            if (!allowed) {
                close(call);
                return ENDED;
            }
            boolean caller = owner == call.pair.caller();
            switch (action) {
                case ACCEPT -> {
                    require(!caller && call.stage == VideoStage.RINGING);
                    call.stage = VideoStage.ACCEPTED;
                }
                case OFFER, ANSWER -> {
                    require(action == VideoAction.OFFER ? caller && call.stage == VideoStage.ACCEPTED
                            : !caller && call.stage == VideoStage.OFFER);
                    require(sdp != null && sdp.startsWith("v=0"));
                    call.description = sdp;
                    call.stage = caller ? VideoStage.OFFER : VideoStage.ANSWER;
                }
                case CONNECTED -> {
                    require(caller && call.stage == VideoStage.ANSWER);
                    call.description = null;
                    call.stage = VideoStage.CONNECTED;
                }
                case POLL -> {}
                default -> throw new ApiException(400, "Invalid action");
            }
            long now = Instant.now().getEpochSecond();
            if (caller) call.callerSeen = now;
            else call.receiverSeen = now;
            boolean receive = caller ? call.stage == VideoStage.ANSWER : call.stage == VideoStage.OFFER;
            return new VideoState(call.stage, receive ? call.description : null, stun);
        }
    }

    private static void require(boolean valid) {
        if (!valid) throw new ApiException(409, "Invalid call state");
    }
}
