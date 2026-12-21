CREATE TABLE scheduled_task_sync (
  task_id VARCHAR(32) PRIMARY KEY,
  policy LONGTEXT NOT NULL,
  cursor_value LONGTEXT,
  cursor_policy LONGTEXT,
  lease_owner VARCHAR(32),
  lease_until DATETIME(3),
  FOREIGN KEY (task_id) REFERENCES scheduled_tasks(id) ON DELETE CASCADE
);
CREATE TABLE scheduled_task_batches (
  id VARCHAR(32) PRIMARY KEY,
  task_id VARCHAR(32) NOT NULL,
  workspace_id VARCHAR(64) NOT NULL,
  mode VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL,
  snapshot LONGTEXT NOT NULL,
  pages LONGTEXT NOT NULL,
  row_count INT NOT NULL DEFAULT 0,
  database_rows INT NOT NULL DEFAULT 0,
  redis_keys INT NOT NULL DEFAULT 0,
  error TEXT,
  created_at VARCHAR(40) NOT NULL,
  finished_at VARCHAR(40),
  INDEX idx_sync_task (task_id, created_at),
  FOREIGN KEY (task_id) REFERENCES scheduled_tasks(id) ON DELETE CASCADE
);
CREATE TABLE query_assets (
  id VARCHAR(32) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  config LONGTEXT NOT NULL,
  verified_config LONGTEXT,
  verification LONGTEXT,
  verified_at VARCHAR(40),
  published_api_id VARCHAR(32),
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_query_asset_workspace (workspace_id, updated_at)
);
