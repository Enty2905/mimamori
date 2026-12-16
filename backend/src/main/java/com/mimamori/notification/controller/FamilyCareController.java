package com.mimamori.notification.controller;

import com.mimamori.common.ApiResponse;
import com.mimamori.notification.service.FamilyCare;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/care")
public class FamilyCareController {
    private final FamilyCare care;
    public FamilyCareController(FamilyCare care) { this.care=care; }

    public record Voice(@NotNull UUID clientId,@NotBlank @Size(max=1000000) String audio) {}
    public record ChatText(@NotNull UUID clientId,@NotBlank @Size(max=1000) String text) {}
    public record ChatImage(@NotNull UUID clientId,@NotBlank String imageBase64,String mimeType,@Size(max=1000) String caption) {}
    public record Point(@NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
                        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude) {}

    @GetMapping("/report/{peer}")
    public ApiResponse<FamilyCare.Report> report(@AuthenticationPrincipal Long owner,@PathVariable long peer) {
        return ApiResponse.ok(care.report(owner,peer));
    }

    @GetMapping("/voice/{peer}")
    public ApiResponse<List<FamilyCare.Clip>> list(@AuthenticationPrincipal Long owner,@PathVariable long peer) {
        return ApiResponse.ok(care.history(owner,peer));
    }

    @PostMapping("/voice/{peer}")
    public ApiResponse<Boolean> send(@AuthenticationPrincipal Long owner,@PathVariable long peer,@Valid @RequestBody Voice voice) {
        care.send(owner,peer,voice.clientId(),voice.audio());
        return ApiResponse.ok(true);
    }

    @GetMapping("/voice/{peer}/{id}")
    public ApiResponse<String> listen(@AuthenticationPrincipal Long owner,@PathVariable long peer,@PathVariable long id) {
        return ApiResponse.ok(care.listen(owner,peer,id));
    }

    @GetMapping("/messages/{peer}")
    public ApiResponse<List<FamilyCare.MessageItem>> messages(@AuthenticationPrincipal Long owner,@PathVariable long peer) {
        return ApiResponse.ok(care.messages(owner,peer));
    }

    @PostMapping("/messages/{peer}")
    public ApiResponse<Boolean> sendText(@AuthenticationPrincipal Long owner,@PathVariable long peer,@Valid @RequestBody ChatText body) {
        care.sendText(owner,peer,body.clientId(),body.text());
        return ApiResponse.ok(true);
    }

    @PostMapping("/images/{peer}")
    public ApiResponse<Boolean> sendImage(@AuthenticationPrincipal Long owner,@PathVariable long peer,@Valid @RequestBody ChatImage body) {
        care.sendImage(owner,peer,body.clientId(),body.imageBase64(),body.mimeType(),body.caption());
        return ApiResponse.ok(true);
    }

    @PostMapping("/position/{request}")
    public ApiResponse<Boolean> share(@AuthenticationPrincipal Long owner,@PathVariable UUID request,@Valid @RequestBody Point point) {
        care.share(owner,request,point.latitude(),point.longitude());
        return ApiResponse.ok(true);
    }

    @GetMapping("/position/{id}")
    public ApiResponse<List<FamilyCare.Position>> position(@AuthenticationPrincipal Long owner,@PathVariable long id) {
        return ApiResponse.ok(care.position(owner,id));
    }
}
