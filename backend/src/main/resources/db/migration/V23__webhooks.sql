-- Webhook 事件通知：定时任务完成、正式接口 5xx 失败时主动外推。
-- events 为逗号分隔的事件名（task.completed / official.call.failed）。
CREATE TABLE IF NOT EXISTS webhooks (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  url VARCHAR(512) NOT NULL,
  secret VARCHAR(128) DEFAULT NULL,
  events VARCHAR(255) NOT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
