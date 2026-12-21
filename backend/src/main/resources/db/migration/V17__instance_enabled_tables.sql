-- 数据库实例开放表白名单：NULL/空数组 = 不限制（兼容存量）；配置后 DB API 与自然语言取数仅可访问列表内的表
ALTER TABLE database_instances ADD COLUMN enabled_tables LONGTEXT NULL AFTER semantic_model;
