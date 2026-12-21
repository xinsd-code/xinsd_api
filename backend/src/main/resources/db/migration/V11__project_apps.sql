CREATE TABLE IF NOT EXISTS project_apps (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  token VARCHAR(64) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_project_apps_token (token)
);

CREATE TABLE IF NOT EXISTS project_app_apis (
  id VARCHAR(32) PRIMARY KEY,
  project_app_id VARCHAR(32) NOT NULL,
  official_api_id VARCHAR(32) NOT NULL,
  qps INT NULL,
  qpm INT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_project_app_api (project_app_id, official_api_id),
  KEY idx_project_app_apis_official (official_api_id)
);
