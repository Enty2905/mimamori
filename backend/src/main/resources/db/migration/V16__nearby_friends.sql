CREATE TABLE friend_profiles (
    owner BIGINT PRIMARY KEY,
    handle CHAR(36) NOT NULL UNIQUE,
    hobby VARCHAR(16) NOT NULL,
    lat_cell INT,
    lon_cell INT,
    visible_until DATETIME(6),
    last_invite DATETIME(6),
    INDEX (visible_until, lat_cell),
    FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE friend_pairs (
    first_id BIGINT NOT NULL,
    second_id BIGINT NOT NULL,
    actor BIGINT NOT NULL,
    state VARCHAR(12) NOT NULL,
    updated DATETIME(6) NOT NULL,
    first_hello DATETIME(6),
    second_hello DATETIME(6),
    PRIMARY KEY (first_id, second_id),
    CHECK (first_id < second_id AND actor IN (first_id, second_id)),
    FOREIGN KEY (first_id) REFERENCES friend_profiles(owner) ON DELETE CASCADE,
    FOREIGN KEY (second_id) REFERENCES friend_profiles(owner) ON DELETE CASCADE
);
