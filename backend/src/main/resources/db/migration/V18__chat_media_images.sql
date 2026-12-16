ALTER TABLE family_messages
    MODIFY COLUMN text_body TEXT NULL,
    ADD COLUMN message_type VARCHAR(20) NOT NULL DEFAULT 'TEXT' AFTER client_id,
    ADD COLUMN image_base64 MEDIUMTEXT NULL AFTER text_body,
    ADD COLUMN image_mime_type VARCHAR(64) NULL AFTER image_base64;

SET @chk_name = (
    SELECT CONSTRAINT_NAME
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'friend_messages'
      AND CONSTRAINT_TYPE = 'CHECK'
    LIMIT 1
);
SET @drop_chk_sql = IF(
    @chk_name IS NOT NULL,
    CONCAT('ALTER TABLE friend_messages DROP CHECK `', @chk_name, '`'),
    'SELECT 1'
);
PREPARE drop_chk_stmt FROM @drop_chk_sql;
EXECUTE drop_chk_stmt;
DEALLOCATE PREPARE drop_chk_stmt;

ALTER TABLE friend_messages
    ADD COLUMN message_type VARCHAR(20) NOT NULL DEFAULT 'TEXT' AFTER client_id,
    ADD COLUMN image_base64 MEDIUMTEXT NULL AFTER text_body,
    ADD COLUMN image_mime_type VARCHAR(64) NULL AFTER image_base64;
