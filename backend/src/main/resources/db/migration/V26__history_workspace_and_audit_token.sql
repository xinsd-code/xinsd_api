-- 旧记录没有可信的归属，空工作区保留原数据，待管理员核实后分配。
ALTER TABLE nl2data_session_history
  ADD COLUMN workspace_id VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  DROP PRIMARY KEY, ADD PRIMARY KEY (workspace_id, id),
  ADD INDEX idx_history_workspace_time (workspace_id, timestamp),
  ADD INDEX idx_history_workspace_reference (workspace_id, is_reference, datasource);
ALTER TABLE audit_logs ADD COLUMN agent_token_id VARCHAR(64) DEFAULT NULL;
