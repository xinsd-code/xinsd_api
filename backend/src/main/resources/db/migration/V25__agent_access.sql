CREATE TABLE agent_tokens (
  id VARCHAR(64) PRIMARY KEY, token_hash CHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL, issuer VARCHAR(64) NOT NULL, workspace_id VARCHAR(64) NOT NULL,
  resources VARCHAR(255) NOT NULL, actions VARCHAR(128) NOT NULL, expires_at BIGINT NOT NULL
);
CREATE TABLE agent_creations (
  token_id VARCHAR(64) NOT NULL, request_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fingerprint CHAR(64) NOT NULL, response TEXT, PRIMARY KEY(token_id, request_key),
  FOREIGN KEY(token_id) REFERENCES agent_tokens(id) ON DELETE CASCADE
);
ALTER TABLE mock_apis ADD workspace_id VARCHAR(64) NOT NULL DEFAULT 'default-workspace';
ALTER TABLE api_clients ADD workspace_id VARCHAR(64) NOT NULL DEFAULT 'default-workspace', ADD agent_mock_id VARCHAR(32);
ALTER TABLE db_apis ADD workspace_id VARCHAR(64) NOT NULL DEFAULT 'default-workspace';
ALTER TABLE api_forwards ADD workspace_id VARCHAR(64) NOT NULL DEFAULT 'default-workspace';
