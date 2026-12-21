CREATE TABLE IF NOT EXISTS official_apis (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  method VARCHAR(16) NOT NULL DEFAULT 'GET',
  path VARCHAR(512) NOT NULL,
  source_type VARCHAR(32) NOT NULL,
  source_id VARCHAR(32) NOT NULL,
  source_name VARCHAR(255) NULL,
  description TEXT,
  current_version INT NOT NULL DEFAULT 0,
  enabled TINYINT NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_official_source (source_type, source_id),
  KEY idx_official_method_path (method, path)
);

CREATE TABLE IF NOT EXISTS official_api_versions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  official_api_id VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  config JSON NOT NULL,
  comment VARCHAR(255) NULL,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_official_version (official_api_id, version),
  KEY idx_official_api_id (official_api_id)
);
