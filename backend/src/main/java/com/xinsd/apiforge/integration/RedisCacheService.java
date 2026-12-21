package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

@Component
public class RedisCacheService {
  private final DatabaseInstanceService databaseInstanceService;
  private final ExternalDatabaseClient databaseClient;

  public RedisCacheService(DatabaseInstanceService databaseInstanceService, ExternalDatabaseClient databaseClient) {
    this.databaseInstanceService = databaseInstanceService;
    this.databaseClient = databaseClient;
  }

  /**
   * 读取缓存。命中时返回 {enabled, hit:true, key, payload}；未命中/未启用/故障返回 hit:false，
   * 调用方据此决定直查后写入。任何异常都降级为未命中，不阻断主流程。
   */
  public Map<String, Object> read(String ownerId, Map<String, Object> redisConfig, Object params) {
    Map<String, Object> config = RedisConfigs.sanitize(redisConfig);
    if (!Boolean.TRUE.equals(config.get("enabled"))) {
      Map<String, Object> skipped = new LinkedHashMap<>();
      skipped.put("enabled", false);
      skipped.put("hit", false);
      skipped.put("skipped", true);
      return skipped;
    }
    try {
      // 与 write 一致走 getDecrypted：/forward 匿名运行时无会话，requireAccess 会在读缓存时抛未登录，
      // 导致缓存只写不读（数据面读操作，key 由服务端 ownerId 前缀构造，无越权风险）
      var instance = databaseInstanceService.getDecrypted(String.valueOf(config.get("instanceId")));
      if (!"redis".equals(instance.getType())) {
        throw new IllegalArgumentException("所选数据源不是 Redis");
      }
      String key = RedisKeys.buildCacheKey(ownerId, String.valueOf(config.get("keyRule")), params);
      String cached = databaseClient.readCache(databaseInstanceService.toRuntime(instance), key);
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("enabled", true);
      result.put("hit", cached != null);
      result.put("key", key);
      if (cached != null) {
        result.put("payload", cached);
      }
      return result;
    } catch (Exception e) {
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("enabled", true);
      result.put("hit", false);
      result.put("ok", false);
      result.put("error", e.getMessage());
      return result;
    }
  }

  /** 配置变更/删除后的缓存失效：清理该实例下 ownerId 前缀的全部 key，失败静默降级。 */
  public Map<String, Object> evict(String ownerId, Map<String, Object> redisConfig) {
    Map<String, Object> config = RedisConfigs.sanitize(redisConfig);
    if (!Boolean.TRUE.equals(config.get("enabled")) || Values.blank(config.get("instanceId"))) {
      return Map.of("skipped", true);
    }
    try {
      var instance = databaseInstanceService.requireAccess(String.valueOf(config.get("instanceId")));
      if (!"redis".equals(instance.getType())) {
        return Map.of("ok", false, "error", "所选数据源不是 Redis");
      }
      int deleted = databaseClient.deleteByPattern(databaseInstanceService.toRuntime(instance), ownerId + ":*");
      return Map.of("ok", true, "deleted", deleted);
    } catch (Exception e) {
      return Map.of("ok", false, "error", e.getMessage() == null ? "缓存清理失败" : e.getMessage());
    }
  }

  public Map<String, Object> write(String ownerId, Map<String, Object> redisConfig, Object params, Object payload) {
    Map<String, Object> config = RedisConfigs.sanitize(redisConfig);
    if (!Boolean.TRUE.equals(config.get("enabled"))) {
      Map<String, Object> skipped = new LinkedHashMap<>();
      skipped.put("enabled", false);
      skipped.put("skipped", true);
      return skipped;
    }
    try {
      var instance = databaseInstanceService.getDecrypted(String.valueOf(config.get("instanceId")));
      if (!"redis".equals(instance.getType())) {
        throw new IllegalArgumentException("所选数据源不是 Redis");
      }
      String key = RedisKeys.buildCacheKey(ownerId, String.valueOf(config.get("keyRule")), params);
      Integer expire = config.get("expireSeconds") instanceof Number number ? number.intValue() : null;
      Integer effectiveExpire = withJitter(expire);
      String serialized = payload instanceof String text ? text : Jsons.write(payload);
      databaseClient.writeCache(databaseInstanceService.toRuntime(instance), key, serialized, effectiveExpire);
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("enabled", true);
      result.put("ok", true);
      result.put("instanceId", instance.getId());
      result.put("key", key);
      if (effectiveExpire != null) {
        result.put("expireSeconds", effectiveExpire);
      }
      return result;
    } catch (Exception e) {
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("enabled", true);
      result.put("ok", false);
      result.put("error", e.getMessage());
      return result;
    }
  }

  /**
   * TTL 抖动：长 TTL（>60s）加 ±10% 随机偏移，避免大量同配置 key 同时过期
   * 在同一瞬间全部回源（缓存雪崩）。短 TTL 抖动占比过大，保持原值。
   */
  private static Integer withJitter(Integer expireSeconds) {
    if (expireSeconds == null || expireSeconds <= 60) {
      return expireSeconds;
    }
    int jitter = (int) (expireSeconds * 0.1 * (ThreadLocalRandom.current().nextDouble() * 2 - 1));
    return Math.max(1, expireSeconds + jitter);
  }
}
