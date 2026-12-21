-- 接口路径全局唯一。应用层先查再写挡不住并发插入，由唯一索引收口。
ALTER TABLE db_apis ADD UNIQUE KEY uk_db_api_path (path);
