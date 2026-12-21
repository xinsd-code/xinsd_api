CREATE TABLE IF NOT EXISTS scheduled_task_versions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  task_id VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  config JSON NOT NULL,
  comment VARCHAR(255) NULL,
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_task_version (task_id, version),
  KEY idx_task_id (task_id)
);
