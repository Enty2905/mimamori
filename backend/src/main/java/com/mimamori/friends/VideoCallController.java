package com.mimamori.friends;

import com.mimamori.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/video-calls")
public class VideoCallController {
    private final VideoCallService calls;

    public VideoCallController(VideoCallService calls) { this.calls = calls; }

    public record VideoSignal(@Size(max = 50000) String sdp) {}

    @GetMapping("/incoming")
    public ApiResponse<List<VideoCallService.VideoInvite>> incoming(@AuthenticationPrincipal Long owner) {
        return ApiResponse.ok(calls.incoming(owner));
    }

    @PostMapping("/{peer}")
    public ApiResponse<VideoCallService.VideoInvite> invite(@AuthenticationPrincipal Long owner, @PathVariable String peer) {
        return ApiResponse.ok(calls.invite(owner, peer));
    }

    @PostMapping("/{id}/{action}")
    public ApiResponse<VideoCallService.VideoState> signal(@AuthenticationPrincipal Long owner, @PathVariable UUID id,
            @PathVariable VideoCallService.VideoAction action, @Valid @RequestBody VideoSignal signal) {
        return ApiResponse.ok(calls.signal(owner, id, action, signal.sdp()));
    }
}
