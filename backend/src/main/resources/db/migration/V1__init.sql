CREATE TABLE IF NOT EXISTS sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  workspace_id VARCHAR(64) NOT NULL,
  created_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS mock_apis (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  path VARCHAR(512) NOT NULL,
  method VARCHAR(16) NOT NULL DEFAULT 'GET',
  description TEXT,
  enabled TINYINT NOT NULL DEFAULT 1,
  request_headers JSON,
  request_params JSON,
  request_body LONGTEXT,
  response_status INT NOT NULL DEFAULT 200,
  response_headers JSON,
  response_body LONGTEXT,
  response_delay INT NOT NULL DEFAULT 0,
  is_stream TINYINT NOT NULL DEFAULT 0,
  stream_config JSON,
  api_group VARCHAR(255) DEFAULT '未分组',
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS api_clients (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  url VARCHAR(2048) NOT NULL,
  method VARCHAR(16) NOT NULL DEFAULT 'GET',
  description TEXT,
  request_headers JSON,
  request_params JSON,
  request_body LONGTEXT,
  api_group VARCHAR(255) DEFAULT '未分组',
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS api_groups (
  name VARCHAR(255) PRIMARY KEY,
  variables JSON
);

CREATE TABLE IF NOT EXISTS api_forwards (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  api_group VARCHAR(255) DEFAULT '未分组',
  description TEXT,
  method VARCHAR(16) NOT NULL DEFAULT 'GET',
  path VARCHAR(512) NOT NULL,
  custom_params JSON,
  target_type VARCHAR(32) NOT NULL,
  target_id VARCHAR(32) NOT NULL,
  param_bindings JSON,
  orchestration JSON,
  redis_config JSON,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_model_profiles (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  model_type VARCHAR(32) NOT NULL DEFAULT 'chat',
  base_url VARCHAR(1024) NOT NULL,
  auth_type VARCHAR(32) NOT NULL DEFAULT 'bearer',
  auth_token TEXT,
  auth_header_name VARCHAR(255),
  model_ids JSON,
  default_model_id VARCHAR(255),
  is_default TINYINT NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS database_instances (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  type VARCHAR(16) NOT NULL,
  connection_uri TEXT NOT NULL,
  username VARCHAR(255),
  password TEXT,
  owner_id VARCHAR(64) DEFAULT 'default-user',
  workspace_id VARCHAR(64) DEFAULT 'default-workspace',
  metric_mappings JSON,
  semantic_model JSON,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS db_apis (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  api_group VARCHAR(255) DEFAULT '未分组',
  description TEXT,
  method VARCHAR(16) NOT NULL DEFAULT 'GET',
  path VARCHAR(512) NOT NULL,
  custom_params JSON,
  database_instance_id VARCHAR(32) NOT NULL,
  sql_template LONGTEXT,
  param_bindings JSON,
  redis_config JSON,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS nl2data_session_history (
  id VARCHAR(64) PRIMARY KEY,
  timestamp VARCHAR(40) NOT NULL,
  question TEXT,
  title VARCHAR(512),
  `trigger` VARCHAR(16) NOT NULL,
  `sql` LONGTEXT NOT NULL,
  summary TEXT,
  datasource VARCHAR(255),
  engine VARCHAR(16) NOT NULL,
  columns_json JSON,
  rows_json JSON,
  prompt LONGTEXT,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS forward_compat_hits (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  path VARCHAR(1024) NOT NULL,
  method VARCHAR(16) NOT NULL,
  hit_at VARCHAR(40) NOT NULL
);
