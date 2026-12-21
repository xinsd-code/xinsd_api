package com.xinsd.apiforge.integration;

import java.util.LinkedHashMap;
import java.util.Map;

public final class RedisConfigs {
  private RedisConfigs() {}

  public static Map<String, Object> sanitize(Object input) {
    Map<String, Object> source = input instanceof Map<?, ?> map ? new LinkedHashMap<>(JsonsMap(map)) : Map.of();
    boolean enabled = Boolean.TRUE.equals(source.get("enabled")) || "true".equalsIgnoreCase(String.valueOf(source.getOrDefault("enabled", "false")));
    if (!enabled) {
      return Map.of("enabled", false);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("enabled", true);
    String instanceId = String.valueOf(source.getOrDefault("instanceId", "")).trim();
    String keyRule = String.valueOf(source.getOrDefault("keyRule", "")).trim();
    if (!instanceId.isEmpty() && !"null".equals(instanceId)) {
      result.put("instanceId", instanceId);
    }
    if (!keyRule.isEmpty() && !"null".equals(keyRule)) {
      result.put("keyRule", keyRule);
    }
    Object expire = source.get("expireSeconds");
    if (expire instanceof Number number && number.intValue() > 0) {
      result.put("expireSeconds", number.intValue());
    }
    return result;
  }

  public static String validate(Map<String, Object> config) {
    if (config == null || !Boolean.TRUE.equals(config.get("enabled"))) {
      return null;
    }
    if (config.get("instanceId") == null || String.valueOf(config.get("instanceId")).isBlank()) {
      return "请选择 Redis 数据源";
    }
    if (config.get("keyRule") == null || String.valueOf(config.get("keyRule")).isBlank()) {
      return "请填写 Redis Key 规则";
    }
    return null;
  }

  private static Map<String, Object> JsonsMap(Map<?, ?> map) {
    Map<String, Object> result = new LinkedHashMap<>();
    map.forEach((k, v) -> result.put(String.valueOf(k), v));
    return result;
  }
}
