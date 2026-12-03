-- Items the user deleted from a trip, so rule runs do not add them back (DESIGN.md 16.1).
-- Additive: no existing table changes.
CREATE TABLE trip_dismissed_items (
  trip_id     INT          NOT NULL,
  item_id     VARCHAR(64)  NOT NULL,
  person_id   VARCHAR(64)  NOT NULL DEFAULT '',
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (trip_id, item_id, person_id),
  CONSTRAINT fk_trip_dismissed_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
