CREATE TABLE IF NOT EXISTS api_client_versions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  client_id VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  config JSON NOT NULL,
  comment VARCHAR(255) NULL,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_api_client_version (client_id, version),
  KEY idx_api_client_versions_client (client_id)
);

CREATE TABLE IF NOT EXISTS db_api_versions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  db_api_id VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  config JSON NOT NULL,
  comment VARCHAR(255) NULL,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_db_api_version (db_api_id, version),
  KEY idx_db_api_versions_api (db_api_id)
);

CREATE TABLE IF NOT EXISTS forward_versions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  forward_id VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  config JSON NOT NULL,
  comment VARCHAR(255) NULL,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_forward_version (forward_id, version),
  KEY idx_forward_versions_forward (forward_id)
);

ALTER TABLE api_forwards
  ADD COLUMN current_orchestration_version INT NOT NULL DEFAULT 0,
  ADD COLUMN target_version INT NULL;

ALTER TABLE scheduled_tasks ADD COLUMN api_version INT NULL;
