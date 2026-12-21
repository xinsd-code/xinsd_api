package com.xinsd.apiforge.module.databaseinstance;

import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.security.CryptoService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

@Component
@Order(20)
public class PlatformInstanceSeeder implements ApplicationRunner {
  private static final Logger LOG = LoggerFactory.getLogger(PlatformInstanceSeeder.class);
  private static final String REDIS_ID = "platform-redis";
  /** 历史版本曾把平台自身 MySQL 注册为可查询实例，存在任意 SQL 风险，启动时删除该实例。 */
  private static final String LEGACY_MYSQL_ID = "local-mysql";

  private final DatabaseInstanceMapper mapper;
  private final CryptoService cryptoService;
  private final String redisHost;
  private final int redisPort;

  public PlatformInstanceSeeder(
      DatabaseInstanceMapper mapper,
      CryptoService cryptoService,
      @Value("${spring.data.redis.host}") String redisHost,
      @Value("${spring.data.redis.port}") int redisPort
  ) {
    this.mapper = mapper;
    this.cryptoService = cryptoService;
    this.redisHost = redisHost;
    this.redisPort = redisPort;
  }

  @Override
  public void run(ApplicationArguments args) {
    removeLegacyMysql();
    seedRedis();
  }

  private void removeLegacyMysql() {
    if (mapper.delete(LEGACY_MYSQL_ID) > 0) {
      LOG.warn("已移除历史版本注册的平台 MySQL 实例 {}（平台自身数据库不允许作为查询实例暴露）", LEGACY_MYSQL_ID);
    }
  }

  private void seedRedis() {
    if (mapper.findById(REDIS_ID) != null) {
      return;
    }
    DatabaseInstanceRecord record = base("platform-redis", "平台 Redis", "redis");
    record.setConnectionUri(cryptoService.encrypt("redis://" + redisHost + ":" + redisPort));
    record.setUsername("");
    record.setPassword(cryptoService.encrypt(""));
    mapper.insert(record);
    LOG.info("已写入默认 Redis 数据源 {}", REDIS_ID);
  }

  private DatabaseInstanceRecord base(String id, String name, String type) {
    DatabaseInstanceRecord record = new DatabaseInstanceRecord();
    record.setId(id);
    record.setName(name);
    record.setType(type);
    record.setOwnerId("default-user");
    record.setWorkspaceId("default-workspace");
    record.setMetricMappings("{}");
    record.setSemanticModel(null);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    return record;
  }
}
