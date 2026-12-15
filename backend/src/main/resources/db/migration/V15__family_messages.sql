CREATE TABLE family_messages (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 relationship_id BIGINT NOT NULL,
 sender BIGINT NOT NULL,
 recipient BIGINT NOT NULL,
 client_id CHAR(36) NOT NULL,
 text_body TEXT NOT NULL,
 sent TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE(sender,client_id), INDEX(sender,recipient,sent), INDEX(recipient,sent),
 FOREIGN KEY(relationship_id) REFERENCES family_relationships(id) ON DELETE CASCADE,
 FOREIGN KEY(sender) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(recipient) REFERENCES users(id) ON DELETE CASCADE
);
