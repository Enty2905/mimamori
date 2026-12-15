package com.mimamori.friends;

import com.mimamori.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/friends")
public class FriendsController {
    private final FriendsService friends;

    public FriendsController(FriendsService friends) { this.friends = friends; }

    public enum Hobby { WALK, GARDEN, MUSIC }
    public enum Action { INVITE, ACCEPT, DECLINE, CANCEL, REMOVE, BLOCK, UNBLOCK, HELLO }
    public record Discovery(@NotNull @Min(-9000) @Max(9000) Integer latCell,
                            @NotNull @Min(-18000) @Max(18000) Integer lonCell,
                            @NotNull Hobby hobby) {}

    @GetMapping
    public ApiResponse<FriendsService.Circle> circle(@AuthenticationPrincipal Long owner) {
        return ApiResponse.ok(friends.circle(owner));
    }

    @PutMapping("/visibility")
    public ApiResponse<Boolean> show(@AuthenticationPrincipal Long owner, @Valid @RequestBody Discovery input) {
        friends.show(owner, input);
        return ApiResponse.ok(true);
    }

    @DeleteMapping("/visibility")
    public ApiResponse<Boolean> hide(@AuthenticationPrincipal Long owner) {
        friends.hide(owner);
        return ApiResponse.ok(true);
    }

    @PostMapping("/{handle}/{action}")
    public ApiResponse<Boolean> act(@AuthenticationPrincipal Long owner, @PathVariable UUID handle,
                                    @PathVariable Action action) {
        friends.act(owner, handle, action);
        return ApiResponse.ok(true);
    }
}
