package com.mimamori.medication.repository;

import com.mimamori.medication.entity.MedicationLog;
import com.mimamori.medication.entity.MedicationStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface MedicationLogRepository extends JpaRepository<MedicationLog, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT l FROM MedicationLog l WHERE l.id=:id")
    Optional<MedicationLog> findLockedById(@Param("id") Long id);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT l FROM MedicationLog l WHERE l.occurrenceId=:id")
    Optional<MedicationLog> findLockedByOccurrenceId(@Param("id") String id);
    Optional<MedicationLog> findByOccurrenceId(String id);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT l FROM MedicationLog l WHERE l.elderly.id = :elderlyId AND l.canceled = false " +
            "AND l.status = 'PENDING' AND l.scheduledAt < :cutoff ORDER BY l.scheduledAt, l.id")
    List<MedicationLog> findOverdueForUpdate(@Param("elderlyId") Long elderlyId, @Param("cutoff") java.time.Instant cutoff);
    List<MedicationLog> findByMedicationId(Long medicationId);
    List<MedicationLog> findByElderlyIdAndScheduledAtBetweenOrderByScheduledAt(Long userId, java.time.Instant start, java.time.Instant end);

    List<MedicationLog> findByElderlyIdAndCanceledFalseAndScheduledAtBetweenOrderByScheduledAtDesc(
            Long elderlyId, java.time.Instant start, java.time.Instant end);

    List<MedicationLog> findByElderlyIdOrderByScheduledTimeDesc(Long elderlyId);

    List<MedicationLog> findByElderlyIdAndScheduledTimeBetweenOrderByScheduledTimeAsc(
            Long elderlyId, LocalDateTime start, LocalDateTime end);

    List<MedicationLog> findByElderlyIdAndStatus(Long elderlyId, MedicationStatus status);

    Optional<MedicationLog> findByScheduleIdAndScheduledTime(Long scheduleId, LocalDateTime scheduledTime);

    @Modifying
    @Query("DELETE FROM MedicationLog l WHERE l.medication.id = :medicationId AND l.status = 'PENDING' AND l.scheduledTime >= :fromTime")
    void deletePendingLogsFrom(@Param("medicationId") Long medicationId, @Param("fromTime") LocalDateTime fromTime);

    @Modifying
    @Query("UPDATE MedicationLog l SET l.schedule = null WHERE l.medication.id = :medicationId")
    void clearScheduleLinks(@Param("medicationId") Long medicationId);

    @Query("SELECT COUNT(l) FROM MedicationLog l WHERE l.elderly.id = :elderlyId AND l.scheduledTime BETWEEN :start AND :end")
    long countTotalScheduled(@Param("elderlyId") Long elderlyId, @Param("start") LocalDateTime start, @Param("end") LocalDateTime end);

    @Query("SELECT COUNT(l) FROM MedicationLog l WHERE l.elderly.id = :elderlyId AND l.status = 'TAKEN' AND l.scheduledTime BETWEEN :start AND :end")
    long countTaken(@Param("elderlyId") Long elderlyId, @Param("start") LocalDateTime start, @Param("end") LocalDateTime end);
}

