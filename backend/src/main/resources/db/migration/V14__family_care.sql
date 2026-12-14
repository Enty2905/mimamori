CREATE TABLE family_voice (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 relationship_id BIGINT NOT NULL,
 sender BIGINT NOT NULL,
 recipient BIGINT NOT NULL,
 client_id CHAR(36) NOT NULL,
 audio MEDIUMBLOB NOT NULL,
 sent TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE(sender,client_id), INDEX(recipient,sent), INDEX(sent),
 FOREIGN KEY(relationship_id) REFERENCES family_relationships(id) ON DELETE CASCADE,
 FOREIGN KEY(sender) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(recipient) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE sos_position (
 incident VARCHAR(180) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,
 latitude DOUBLE NOT NULL, longitude DOUBLE NOT NULL,
 shared TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
);
CREATE INDEX sos_pending ON care_alerts(alert_type,is_resolved,created_at);
