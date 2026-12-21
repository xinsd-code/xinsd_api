-- Mock 场景化条件响应（N1）：一接口多场景，运行时按 priority 升序首个命中的场景返回，
-- 无命中回落默认响应。JSON 列存场景数组，结构见 MockService 的 SCENARIOS 校验。
ALTER TABLE mock_apis ADD COLUMN scenarios TEXT NULL;
