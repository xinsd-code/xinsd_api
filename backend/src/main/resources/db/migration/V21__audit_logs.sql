-- 管理面操作审计日志（H5）：记录管理台全部变更类请求（POST/PUT/DELETE /api/**，剔除高流量调试通道），
-- 不含请求体（避免密钥/凭据落库），target 存请求路径。量级=管理操作频率，加时间索引支撑翻页。
CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(32) PRIMARY KEY,
  actor VARCHAR(128) DEFAULT NULL,
  workspace_id VARCHAR(64) DEFAULT NULL,
  module VARCHAR(32) NOT NULL,
  action VARCHAR(32) NOT NULL,
  target VARCHAR(512) DEFAULT NULL,
  status INT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  KEY idx_audit_created (created_at),
  KEY idx_audit_module (module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
