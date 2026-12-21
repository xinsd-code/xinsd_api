-- API 接入支持保存运行调试样例（请求+响应快照），在配置设计右侧展示
ALTER TABLE api_clients ADD COLUMN sample JSON NULL AFTER request_body;
