-- NL2Data 参考 SQL 闭环：历史记录可被标记为「参考」，同数据源下作为 few-shot 回灌生成 prompt
ALTER TABLE nl2data_session_history
  ADD COLUMN is_reference TINYINT(1) NOT NULL DEFAULT 0;

CREATE INDEX idx_nl2data_ref ON nl2data_session_history (datasource, is_reference);
