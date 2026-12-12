ALTER TABLE care_alerts
    ADD incident_key VARCHAR(180),
    ADD call_owner_id BIGINT,
    ADD call_status VARCHAR(16),
    ADD call_updated_at TIMESTAMP(6),
    ADD INDEX idx_alert_incident (elderly_id, incident_key, id),
    ADD CONSTRAINT fk_alert_call_owner FOREIGN KEY (call_owner_id) REFERENCES users(id);

-- Existing event keys end with the recipient id. Unkeyed notices stay independent.
UPDATE care_alerts SET incident_key = LEFT(event_key, LENGTH(event_key) - LENGTH(SUBSTRING_INDEX(event_key, ':', -1)) - 1)
WHERE event_key LIKE CONCAT(elderly_id, ':%:', COALESCE(caregiver_id, elderly_id));
