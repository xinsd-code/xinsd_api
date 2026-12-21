CREATE TABLE api_contracts (
  id VARCHAR(32) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  official_api_id VARCHAR(32) NOT NULL,
  title VARCHAR(255) NOT NULL,
  api_group VARCHAR(255) NOT NULL,
  source_version INT NOT NULL,
  specification LONGTEXT NOT NULL,
  revision INT NOT NULL DEFAULT 1,
  published_version INT NOT NULL DEFAULT 0,
  visible TINYINT NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_contract_target (workspace_id, official_api_id)
);
CREATE TABLE api_contract_versions (
  contract_id VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  source_version INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  api_group VARCHAR(255) NOT NULL,
  specification LONGTEXT NOT NULL,
  comment VARCHAR(1000) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (contract_id, version),
  FOREIGN KEY (contract_id) REFERENCES api_contracts(id) ON DELETE CASCADE
);
