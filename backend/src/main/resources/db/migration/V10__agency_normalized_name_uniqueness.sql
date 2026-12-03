ALTER TABLE agencies ADD COLUMN normalized_name VARCHAR(160);

UPDATE agencies SET normalized_name = LOWER(TRIM(name));

ALTER TABLE agencies ALTER COLUMN normalized_name SET NOT NULL;

ALTER TABLE agencies ADD CONSTRAINT uk_agencies_normalized_name UNIQUE (normalized_name);
