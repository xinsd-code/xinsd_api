ALTER TABLE project_app_apis ADD COLUMN daily_limit INT NULL, ADD COLUMN concurrent_limit INT NULL;

CREATE TABLE project_api_usage (
  binding_id VARCHAR(32) NOT NULL,
  usage_day DATE NOT NULL,
  accepted BIGINT NOT NULL DEFAULT 0,
  rejected BIGINT NOT NULL DEFAULT 0,
  second_window BIGINT NOT NULL DEFAULT 0,
  second_count INT NOT NULL DEFAULT 0,
  minute_window BIGINT NOT NULL DEFAULT 0,
  minute_count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (binding_id, usage_day)
);
CREATE TABLE project_api_leases (
  id VARCHAR(32) PRIMARY KEY,
  binding_id VARCHAR(32) NOT NULL,
  process_id VARCHAR(32) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  INDEX idx_quota_lease (binding_id, expires_at)
);
CREATE TABLE api_test_cases (
  id VARCHAR(32) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  config LONGTEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_test_workspace (workspace_id, updated_at)
);
CREATE TABLE api_test_runs (
  id VARCHAR(32) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL,
  total INT NOT NULL,
  passed INT NOT NULL DEFAULT 0,
  failed INT NOT NULL DEFAULT 0,
  results LONGTEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  finished_at VARCHAR(40),
  lease_until DATETIME NOT NULL,
  INDEX idx_test_run_workspace (workspace_id, created_at)
);
