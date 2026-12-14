package com.mimamori.notification.controller;

import com.mimamori.common.JwtService;
import com.mimamori.notification.service.CareUpdates;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
public class CareUpdatesController {
    private final CareUpdates updates;
    private final JwtService jwt;

    public CareUpdatesController(CareUpdates updates, JwtService jwt) {
        this.updates = updates;
        this.jwt = jwt;
    }

    @GetMapping(value = "/api/care/updates", produces = "text/event-stream")
    public SseEmitter subscribe(Authentication auth, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Accel-Buffering", "no");
        var expiration = (Number) jwt.getClaims((String) auth.getCredentials()).get("exp");
        return updates.subscribe((Long) auth.getPrincipal(), java.time.Instant.ofEpochSecond(expiration.longValue()));
    }
}
