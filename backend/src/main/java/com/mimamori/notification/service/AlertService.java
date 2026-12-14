package com.mimamori.notification.service;

import com.mimamori.common.ApiException;
import com.mimamori.notification.dto.CareAlertDto;
import com.mimamori.notification.entity.AlertSeverity;
import com.mimamori.notification.entity.AlertType;
import com.mimamori.notification.entity.CareAlert;
import com.mimamori.notification.repository.CareAlertRepository;
import com.mimamori.userprofile.entity.User;
import com.mimamori.userprofile.entity.UserRole;
import com.mimamori.userprofile.repository.FamilyRelationshipRepository;
import com.mimamori.userprofile.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Service
@Transactional
public class AlertService {

    private final CareAlertRepository alertRepository;
    private final UserRepository userRepository;
    private final FamilyRelationshipRepository relationshipRepository;
    private final NotificationService notificationService;
    private final CareUpdates updates;

    public AlertService(
            CareAlertRepository alertRepository,
            UserRepository userRepository,
            FamilyRelationshipRepository relationshipRepository,
            NotificationService notificationService, CareUpdates updates) {
        this.alertRepository = alertRepository;
        this.userRepository = userRepository;
        this.relationshipRepository = relationshipRepository;
        this.notificationService = notificationService;
        this.updates = updates;
    }

    @Transactional
    public CareAlertDto createAlert(Long elderlyId, AlertType alertType, AlertSeverity severity, String description) {
        return createAlert(elderlyId, alertType, severity, description, alertType.name() + ":" + java.time.LocalDate.now());
    }

    @Transactional
    public CareAlertDto createAlert(Long elderlyId, AlertType alertType, AlertSeverity severity, String description, String eventKey) {
        User elderly = userRepository.findLockedById(elderlyId)
                .orElseThrow(() -> new ApiException(404, "Elderly user not found"));
        var caregivers = relationshipRepository.findByElderlyId(elderlyId).stream()
                .filter(link -> link.getStatus() == com.mimamori.userprofile.entity.RelationshipStatus.ACCEPTED)
                .map(link -> link.getCaregiver()).toList();
        var recipients = new java.util.ArrayList<User>(caregivers);
        if (recipients.isEmpty()) recipients.add(elderly);
        String incidentKey = elderlyId + ":" + eventKey;
        var existing = alertRepository.findByElderlyIdAndIncidentKeyOrderById(elderlyId, incidentKey);
        CareAlertDto first = null;
        boolean created = false;
        for (User recipient : recipients) {
            String key = elderlyId + ":" + eventKey + ":" + recipient.getId();
            CareAlert alert = alertRepository.findByEventKey(key).orElse(null);
            if (alert == null) {
                alert = new CareAlert();
                alert.setElderly(elderly);
                if (!recipient.getId().equals(elderlyId)) alert.setCaregiver(recipient);
                alert.setAlertType(alertType); alert.setSeverity(severity);
                alert.setDescription(description); alert.setEventKey(key);
                alert.setIncidentKey(incidentKey);
                if (!existing.isEmpty()) {
                    var peer = existing.getFirst();
                    alert.recordCall(peer.getCallOwner(), peer.getCallStatus(), peer.getCallUpdatedAt());
                    alert.setIsResolved(peer.getIsResolved());
                    alert.setResolvedAt(peer.getResolvedAt());
                }
                alert = alertRepository.save(alert);
                created = true;
                notificationService.sendNotification(recipient.getId(), "Mimamori", "Mở Mimamori để xem thông báo chăm sóc.", "ALERT", alert.getId());
            }
            if (first == null) first = CareAlertDto.fromEntity(alert);
        }
        if (created) updates.changed(elderlyId);
        return first;
    }

    public List<CareAlertDto> getAlerts(Long currentUserId) {
        User user = userRepository.findById(currentUserId)
                .orElseThrow(() -> new ApiException(404, "User not found"));

        if (user.getRole() == UserRole.CAREGIVER) {
            return alertRepository.findByCaregiverIdOrderByCreatedAtDesc(currentUserId)
                    .stream()
                    .filter(alert -> relationshipRepository.existsByCaregiverIdAndElderlyId(currentUserId,alert.getElderly().getId()))
                    .map(alert -> {
                        var dto = CareAlertDto.fromEntity(alert);
                        dto.setCallAvailable(!Boolean.TRUE.equals(alert.getIsResolved()) &&
                                (alert.getCallStatus() != CareAlert.CallStatus.CALLING ||
                                !relationshipRepository.existsByCaregiverIdAndElderlyId(dto.getCallOwnerId(), dto.getElderlyId())));
                        return dto;
                    })
                    .collect(Collectors.toList());
        } else {
            return alertRepository.findByElderlyIdOrderByCreatedAtDesc(currentUserId)
                    .stream()
                    .map(CareAlertDto::fromEntity)
                    .collect(Collectors.toList());
        }
    }

    @Transactional
    public CareAlertDto markAsRead(Long currentUserId, Long alertId) {
        CareAlert alert = alertRepository.findById(alertId)
                .orElseThrow(() -> new ApiException(404, "Alert not found"));

        requireAccess(currentUserId, alert);
        alert.setIsRead(true);
        alert = alertRepository.save(alert);
        return CareAlertDto.fromEntity(alert);
    }

    @Transactional
    public CareAlertDto resolveAlert(Long currentUserId, Long alertId) {
        return updateIncident(currentUserId, alertId, null);
    }

    public CareAlertDto recordCall(Long userId, Long alertId, CareAlert.CallStatus action) {
        return updateIncident(userId, alertId, java.util.Objects.requireNonNull(action));
    }

    private CareAlertDto updateIncident(Long userId, Long alertId, CareAlert.CallStatus action) {
        var incident = alertRepository.findProjectedById(alertId)
                .orElseThrow(() -> new ApiException(404, "Alert not found"));
        var copies = incident.getIncidentKey() == null
                ? List.of(alertRepository.lockById(alertId).orElseThrow())
                : alertRepository.findByElderlyIdAndIncidentKeyOrderById(incident.getElderlyId(), incident.getIncidentKey());
        var alert = copies.stream().filter(a -> a.getId().equals(alertId)).findFirst().orElseThrow();
        requireAccess(userId, alert);
        if (action != null && (alert.getCaregiver() == null || !userId.equals(alert.getCaregiver().getId())))
            throw new ApiException(403, "Only linked caregivers may coordinate calls");
        var owner = alert.getCallOwner();
        boolean mine = owner != null && owner.getId().equals(userId);
        if (mine && action != null && action == alert.getCallStatus()) return CareAlertDto.fromEntity(alert);
        if (Boolean.TRUE.equals(alert.getIsResolved())) {
            if (action == null) return CareAlertDto.fromEntity(alert);
            throw new ApiException(409, "Alert already resolved");
        }
        boolean calling = alert.getCallStatus() == CareAlert.CallStatus.CALLING;
        if (calling && !mine && relationshipRepository.existsByCaregiverIdAndElderlyId(owner.getId(), incident.getElderlyId()))
            throw new ApiException(409, "Another caregiver is calling");
        if (action != null && action != CareAlert.CallStatus.CALLING && !(calling && mine))
            throw new ApiException(409, "Claim the call first");
        var now = java.time.Instant.now();
        var actor = userRepository.getReferenceById(userId);
        for (var copy : copies) {
            if (action != null) copy.recordCall(actor, action, now);
            if (action == null || action == CareAlert.CallStatus.REACHED) {
                copy.setIsResolved(true);
                copy.setResolvedAt(LocalDateTime.ofInstant(now, java.time.ZoneOffset.UTC));
            }
        }
        if (alert.getAlertType() == AlertType.EMERGENCY && !userId.equals(incident.getElderlyId()))
            notificationService.sendOnce(incident.getElderlyId(), "CARE", null, "RESPONSE:" + alertId + ":" + action);
        updates.changed(incident.getElderlyId());
        return CareAlertDto.fromEntity(alert);
    }

    private void requireAccess(Long userId, CareAlert alert) {
        if (alert.getElderly().getId().equals(userId)) return;
        if (alert.getCaregiver() != null && alert.getCaregiver().getId().equals(userId)
                && relationshipRepository.existsByCaregiverIdAndElderlyId(userId, alert.getElderly().getId())) return;
        throw new ApiException(403, "Access to this alert is not permitted");
    }
}
