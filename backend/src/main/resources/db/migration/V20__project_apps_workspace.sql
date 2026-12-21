-- GAP-46：项目应用纳入 workspace 隔离（业务决议 2026-11-11）。
-- 存量行归 default-workspace（与匿名/默认会话口径一致）；api_forge_keys 经所属项目继承隔离，token 鉴权保持全局。
ALTER TABLE project_apps ADD COLUMN workspace_id varchar(40) NOT NULL DEFAULT 'default-workspace';
