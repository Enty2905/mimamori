package com.mimamori.friends;

import com.mimamori.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/inbox")
public class InboxController {
    private final InboxService inbox;

    public InboxController(InboxService inbox) { this.inbox = inbox; }

    public record FriendText(@NotNull UUID clientId, @NotBlank @Size(max=1000) String text) {}
    public record FriendVoice(@NotNull UUID clientId, @NotBlank @Size(max=1000000) String audio) {}
    public record FriendImage(@NotNull UUID clientId, @NotBlank String imageBase64, String mimeType, @Size(max=1000) String caption) {}

    @GetMapping
    public ApiResponse<List<InboxService.Contact>> inbox(@AuthenticationPrincipal Long owner) {
        return ApiResponse.ok(inbox.contacts(owner));
    }

    @GetMapping("/friends/{handle}")
    public ApiResponse<List<InboxService.FriendMessage>> thread(@AuthenticationPrincipal Long owner,
                                                                @PathVariable UUID handle) {
        return ApiResponse.ok(inbox.thread(owner,handle));
    }

    @PostMapping("/friends/{handle}/text")
    public ApiResponse<Boolean> text(@AuthenticationPrincipal Long owner, @PathVariable UUID handle,
                                     @Valid @RequestBody FriendText message) {
        inbox.send(owner,handle,message.clientId(),message.text().strip(),null);
        return ApiResponse.ok(true);
    }

    @PostMapping("/friends/{handle}/voice")
    public ApiResponse<Boolean> voice(@AuthenticationPrincipal Long owner, @PathVariable UUID handle,
                                      @Valid @RequestBody FriendVoice message) {
        inbox.send(owner,handle,message.clientId(),null,message.audio());
        return ApiResponse.ok(true);
    }

    @PostMapping("/friends/{handle}/image")
    public ApiResponse<Boolean> image(@AuthenticationPrincipal Long owner, @PathVariable UUID handle,
                                      @Valid @RequestBody FriendImage message) {
        inbox.sendImage(owner,handle,message.clientId(),message.imageBase64(),message.mimeType(),message.caption());
        return ApiResponse.ok(true);
    }

    @GetMapping("/friends/{handle}/voice/{id}")
    public ApiResponse<String> listen(@AuthenticationPrincipal Long owner, @PathVariable UUID handle,
                                     @PathVariable long id) {
        return ApiResponse.ok(inbox.listen(owner,handle,id));
    }
}
