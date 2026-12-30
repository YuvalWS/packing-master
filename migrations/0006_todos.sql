-- Pre-departure to-do catalog and per-trip to-do rows (DESIGN.md 17.2).
-- Additive: no existing table changes.

CREATE TABLE todos (
  id            VARCHAR(64)  NOT NULL PRIMARY KEY,
  display_name  VARCHAR(255) NOT NULL,
  category      VARCHAR(64)  NULL,
  per           VARCHAR(16)  NOT NULL DEFAULT 'family',
  split         BOOLEAN      NOT NULL DEFAULT TRUE,
  person_id     VARCHAR(64)  NULL,
  is_optional   BOOLEAN      NOT NULL DEFAULT FALSE,
  include_when  JSON         NOT NULL,
  notes         TEXT         NULL,
  sort_order    INT          NOT NULL DEFAULT 0,
  archived_at   TIMESTAMP    NULL DEFAULT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_todos_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE trip_todos (
  id                     INT          AUTO_INCREMENT PRIMARY KEY,
  trip_id                INT          NOT NULL,
  todo_id                VARCHAR(64)  NULL,
  person_id              VARCHAR(64)  NOT NULL DEFAULT '',
  display_name_override  VARCHAR(255) NULL,
  is_checked             BOOLEAN      NOT NULL DEFAULT FALSE,
  is_manual              BOOLEAN      NOT NULL DEFAULT FALSE,
  notes                  TEXT         NULL,
  rule_snapshot          JSON         NULL,
  created_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_trip_todos_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  CONSTRAINT fk_trip_todos_todo FOREIGN KEY (todo_id) REFERENCES todos(id),
  UNIQUE KEY uq_trip_todo_person (trip_id, todo_id, person_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE trip_dismissed_todos (
  trip_id     INT          NOT NULL,
  todo_id     VARCHAR(64)  NOT NULL,
  person_id   VARCHAR(64)  NOT NULL DEFAULT '',
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (trip_id, todo_id, person_id),
  CONSTRAINT fk_trip_dismissed_todos_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
