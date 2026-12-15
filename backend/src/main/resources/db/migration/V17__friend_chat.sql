CREATE TABLE friend_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    first_id BIGINT NOT NULL,
    second_id BIGINT NOT NULL,
    sender BIGINT NOT NULL,
    client_id CHAR(36) NOT NULL,
    text_body VARCHAR(1000),
    audio MEDIUMBLOB,
    sent TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (sender, client_id),
    INDEX (first_id, second_id, sent, id),
    INDEX (sender, sent),
    INDEX (sent),
    CHECK ((text_body IS NULL) <> (audio IS NULL)),
    FOREIGN KEY (first_id,second_id) REFERENCES friend_pairs(first_id,second_id) ON DELETE CASCADE
);
