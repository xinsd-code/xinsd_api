package com.xinsd.apiforge.module.health;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class HealthController {
  private static final Logger LOG = LoggerFactory.getLogger(HealthController.class);

  private final JdbcTemplate jdbcTemplate;

  public HealthController(JdbcTemplate jdbcTemplate) {
    this.jdbcTemplate = jdbcTemplate;
  }

  @GetMapping("/api/health")
  public Map<String, Object> health() {
    Map<String, Object> db = new LinkedHashMap<>();
    try {
      Integer one = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
      db.put("mysql", "ok");
      db.put("ping", one);
    } catch (Exception e) {
      // 该端点公开可访问：错误细节只记日志，不回显给匿名调用方
      LOG.warn("健康检查数据库探测失败", e);
      db.put("mysql", "error");
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("status", "ok");
    body.put("timestamp", Instant.now().toString());
    body.put("nodeEnv", System.getenv().getOrDefault("NODE_ENV", "development"));
    body.put("db", db);
    return body;
  }
}
