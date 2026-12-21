-- 正式接口自持 Redis 结果缓存配置：缓存功能从 DB API 迁移到正式接口（全部来源可用，Key 按入参生成 + 统一 TTL）
ALTER TABLE official_apis ADD COLUMN redis_config JSON NULL AFTER api_group;

-- db-api 源：沿用生效版本快照里的缓存配置，ownerId/keyRule 口径不变，存量缓存 Key 迁移后可继续命中
UPDATE official_apis o
JOIN official_api_versions v ON v.official_api_id = o.id AND v.version = o.current_version
SET o.redis_config = JSON_EXTRACT(v.config, '$.redisConfig')
WHERE o.source_type = 'db-api'
  AND o.current_version > 0
  AND JSON_EXTRACT(v.config, '$.redisConfig') IS NOT NULL;

-- DB API 侧结果缓存功能下线
ALTER TABLE db_apis DROP COLUMN redis_config;
