package com.mimamori.notification.service;

import com.mimamori.common.ApiException;
import com.mimamori.userprofile.repository.FamilyRelationshipRepository;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Sends a refresh hint only. Existing APIs enforce access to all care data. */
@Component
public class CareUpdates {
    private final FamilyRelationshipRepository links;
    private final Map<Long, Set<Client>> clients = new HashMap<>();
    private final java.util.concurrent.ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();
    private int openCount;

    private final NotificationService notices;

    public void familyEvent(Long elder, String key) {
        changed(elder);
        for (Long family : links.findAcceptedCaregiverIds(elder))
            notices.sendOnce(family, "CARE", null, key);
    }

    public CareUpdates(FamilyRelationshipRepository links, NotificationService notices) {
        this.notices = notices;
        this.links = links;
    }

    public void changed(Long elderlyId) {
        var recipients = new HashSet<>(links.findAcceptedCaregiverIds(elderlyId));
        recipients.add(elderlyId);
        signal(recipients);
    }

    public void linkChanged(Long caregiver, Long elderly) {
        signal(Set.of(caregiver,elderly));
    }

    private void signal(Set<Long> recipients) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() {
                    deliver(recipients);
                }
            });
        } else {
            deliver(recipients);
        }
    }

    private void deliver(Set<Long> recipients) {
        synchronized (clients) {
            for (Long id : recipients) {
                for (Client client : clients.getOrDefault(id, Set.of())) client.pending.offer(true);
            }
        }
    }

    public SseEmitter subscribe(Long owner, Instant tokenExpiry) {
        var lifetime = Math.min(60_000, Duration.between(Instant.now(), tokenExpiry).toMillis());
        if (lifetime <= 0) throw new ApiException(401, "Expired session");
        var expires = Instant.now().plusMillis(lifetime);
        var client = new Client(new SseEmitter(lifetime));
        synchronized (clients) {
            if (openCount >= 256 || clients.getOrDefault(owner, Set.of()).size() >= 4)
                throw new ApiException(429, "Too many live connections");
            clients.computeIfAbsent(owner, key -> new HashSet<>()).add(client);
            openCount++;
        }
        Runnable cleanup = () -> {
            synchronized (clients) {
                var owned = clients.get(owner);
                if (owned != null && owned.remove(client)) {
                    openCount--;
                    if (owned.isEmpty()) clients.remove(owner);
                }
            }
            client.closed = true;
            client.pending.offer(true);
        };
        client.emitter.onCompletion(cleanup);
        client.emitter.onTimeout(cleanup);
        client.emitter.onError(error -> cleanup.run());
        workers.submit(() -> {
            try {
                send(client, "ready");
                while (!client.closed && Instant.now().isBefore(expires)) {
                    long remaining = Duration.between(Instant.now(), expires).toMillis();
                    if (remaining <= 0) break;
                    boolean changed = client.pending.poll(Math.min(remaining, 10_000), TimeUnit.MILLISECONDS) != null;
                    if (!client.closed && Instant.now().isBefore(expires)) send(client, changed ? "changed" : "heartbeat");
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } catch (java.io.IOException | IllegalStateException disconnected) {
                // The next connection refetches current data.
            } finally {
                cleanup.run();
                client.emitter.complete();
            }
        });
        return client.emitter;
    }

    private void send(Client client, String event) throws java.io.IOException {
        client.emitter.send(SseEmitter.event().name(event).data("{}"));
    }

    @PreDestroy void shutdown() { workers.shutdownNow(); }

    private static class Client {
        final SseEmitter emitter;
        final ArrayBlockingQueue<Boolean> pending = new ArrayBlockingQueue<>(1);
        volatile boolean closed;
        Client(SseEmitter emitter) { this.emitter = emitter; }
    }
}
