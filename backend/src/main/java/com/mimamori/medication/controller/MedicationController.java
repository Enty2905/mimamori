package com.mimamori.medication.controller;

import com.mimamori.common.ApiException;
import com.mimamori.common.ApiResponse;
import com.mimamori.common.ChatImageHelper;
import com.mimamori.common.DeepSeekService;
import com.mimamori.medication.dto.ConfirmMedicationRequest;
import com.mimamori.medication.dto.CreateMedicationRequest;
import com.mimamori.medication.dto.MedicationDto;
import com.mimamori.medication.dto.MedicationLogDto;
import com.mimamori.medication.service.MedicationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/medications")
@Tag(name = "Medication Management", description = "Endpoints for managing medications, schedules, reminders and confirmation")
public class MedicationController {

    private final MedicationService medicationService;
    private DeepSeekService deepSeekService;

    public MedicationController(MedicationService medicationService) {
        this.medicationService = medicationService;
    }

    @Autowired(required = false)
    public void setDeepSeekService(DeepSeekService deepSeekService) {
        this.deepSeekService = deepSeekService;
    }

    public record ScanMedicationRequest(@NotBlank String imageBase64, String mimeType) {}

    @PostMapping("/scan")
    @Operation(summary = "Scan medication box or prescription image to prefill form fields")
    public ApiResponse<DeepSeekService.MedicationScanResult> scanMedication(
            @AuthenticationPrincipal Long userId,
            @Valid @RequestBody ScanMedicationRequest request) {
        var validated = ChatImageHelper.validateAndNormalizeImage(
                request.imageBase64(), request.mimeType(), "Vui lòng chọn hoặc chụp ảnh hộp thuốc để quét.");
        if (deepSeekService == null || !deepSeekService.isEnabled()) {
            throw new ApiException(503, "Chức năng quét ảnh thuốc bằng AI hiện chưa được bật.");
        }
        var scanned = deepSeekService.extractMedicationFromImage(validated.cleanBase64(), validated.mimeType());
        if (scanned == null) {
            throw new ApiException(503, "Chưa đọc rõ thông tin thuốc từ ảnh này. Vui lòng chụp rõ nét hơn hoặc nhập thủ công.");
        }
        return ApiResponse.ok(scanned);
    }

    @PostMapping
    @Operation(summary = "Create a new medication with reminder schedules")
    public ApiResponse<MedicationDto> createMedication(
            @AuthenticationPrincipal Long userId,
            @Valid @RequestBody CreateMedicationRequest request) {
        return ApiResponse.ok("Medication created successfully", medicationService.createMedication(userId, request));
    }

    @GetMapping
    @Operation(summary = "Get list of active medications for user or linked elderly")
    public ApiResponse<List<MedicationDto>> getMedications(
            @AuthenticationPrincipal Long userId,
            @RequestParam(value = "elderlyId", required = false) Long elderlyId) {
        return ApiResponse.ok(medicationService.getMedications(userId, elderlyId));
    }

    @PutMapping("/{id}")
    public ApiResponse<MedicationDto> updateMedication(@AuthenticationPrincipal Long userId,
            @PathVariable("id") Long id, @Valid @RequestBody CreateMedicationRequest request) {
        return ApiResponse.ok(medicationService.updateMedication(userId, id, request));
    }

    @GetMapping("/today")
    @Operation(summary = "Get today's medication reminder schedules and statuses")
    public ApiResponse<List<MedicationLogDto>> getTodaySchedule(
            @AuthenticationPrincipal Long userId,
            @RequestParam(value = "elderlyId", required = false) Long elderlyId) {
        return ApiResponse.ok(medicationService.getTodaySchedule(userId, elderlyId));
    }

    @PostMapping("/logs/{id}/confirm")
    @Operation(summary = "Confirm medication has been taken or skipped")
    public ApiResponse<MedicationLogDto> confirmMedication(
            @AuthenticationPrincipal Long userId,
            @PathVariable("id") Long logId,
            @RequestBody ConfirmMedicationRequest request) {
        return ApiResponse.ok("Medication confirmation recorded", medicationService.confirmMedication(userId, logId, request));
    }

    @GetMapping("/logs/{id}")
    public ApiResponse<MedicationLogDto> dose(@AuthenticationPrincipal Long userId, @PathVariable("id") Long id) {
        return ApiResponse.ok(medicationService.getDose(userId,id));
    }

    @GetMapping("/history")
    @Operation(summary = "Get medication adherence history")
    public ApiResponse<List<MedicationLogDto>> getHistory(
            @AuthenticationPrincipal Long userId,
            @RequestParam(value = "elderlyId", required = false) Long elderlyId) {
        return ApiResponse.ok(medicationService.getHistory(userId, elderlyId));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Deactivate/delete a medication")
    public ApiResponse<Void> deleteMedication(
            @AuthenticationPrincipal Long userId,
            @PathVariable("id") Long medicationId) {
        medicationService.deleteMedication(userId, medicationId);
        return ApiResponse.ok("Medication deactivated successfully", null);
    }
}
