CREATE TABLE IF NOT EXISTS api_forge_keys (
  id VARCHAR(32) PRIMARY KEY,
  token VARCHAR(64) NOT NULL,
  api_kind VARCHAR(16) NOT NULL,
  api_id VARCHAR(64) NOT NULL,
  method VARCHAR(16) NOT NULL,
  path VARCHAR(512) NOT NULL,
  expires_at VARCHAR(40) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_api_forge_keys_token (token),
  KEY idx_api_forge_keys_expires (expires_at)
);
