-- Mock 路径全局唯一：应用层先查再写挡不住并发插入，与 V7 db_apis 同口径由唯一索引收口（GAP-20）。
-- 存量口径核查：当前 17 行均为裸路径（无 /mock 前缀污染），直接加唯一索引。
ALTER TABLE mock_apis ADD UNIQUE KEY uk_mock_api_path (path);
