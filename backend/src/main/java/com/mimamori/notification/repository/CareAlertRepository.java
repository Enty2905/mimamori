package com.mimamori.notification.repository;

import com.mimamori.notification.entity.CareAlert;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CareAlertRepository extends JpaRepository<CareAlert, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    List<CareAlert> findByElderlyIdAndIncidentKeyOrderById(Long elderlyId, String incidentKey);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select a from CareAlert a where a.id = :id")
    java.util.Optional<CareAlert> lockById(@org.springframework.data.repository.query.Param("id") Long id);
    interface Incident {
        Long getElderlyId();
        String getIncidentKey();
    }
    java.util.Optional<Incident> findProjectedById(Long id);
    java.util.Optional<CareAlert> findByEventKey(String eventKey);
    List<CareAlert> findByElderlyIdOrderByCreatedAtDesc(Long elderlyId);
    List<CareAlert> findByCaregiverIdOrderByCreatedAtDesc(Long caregiverId);
    List<CareAlert> findByCaregiverIdAndIsReadFalse(Long caregiverId);
    List<CareAlert> findByElderlyIdAndIsResolvedFalse(Long elderlyId);
    long countByCaregiverIdAndIsReadFalse(Long caregiverId);
}

