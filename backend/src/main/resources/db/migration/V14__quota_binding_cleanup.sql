-- 配额计数只属于当前绑定；解绑或删除项目/接口时一并清理。
DELETE u FROM project_api_usage u LEFT JOIN project_app_apis b ON b.id=u.binding_id WHERE b.id IS NULL;
DELETE l FROM project_api_leases l LEFT JOIN project_app_apis b ON b.id=l.binding_id WHERE b.id IS NULL;
ALTER TABLE project_api_usage ADD CONSTRAINT fk_quota_usage_binding
  FOREIGN KEY (binding_id) REFERENCES project_app_apis(id) ON DELETE CASCADE;
ALTER TABLE project_api_leases ADD CONSTRAINT fk_quota_lease_binding
  FOREIGN KEY (binding_id) REFERENCES project_app_apis(id) ON DELETE CASCADE;
