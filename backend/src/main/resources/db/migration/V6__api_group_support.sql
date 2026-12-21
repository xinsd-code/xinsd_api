-- 正式接口支持分组：继承源接口的 api_group
ALTER TABLE official_apis ADD COLUMN api_group VARCHAR(255) DEFAULT '未分组';

-- 分组名区分大小写：api_groups.name 主键排序规则改为二进制比较（"User" 与 "user" 视为不同分组）
ALTER TABLE api_groups MODIFY name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
