package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.ExternalDatabaseClient;
import com.xinsd.apiforge.integration.ScheduledTaskMapping;
import com.xinsd.apiforge.integration.UpsertSql;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
public class ScheduledTaskSink {
  private final DatabaseInstanceService databaseInstanceService;
  private final ExternalDatabaseClient databaseClient;

  public ScheduledTaskSink(DatabaseInstanceService databaseInstanceService, ExternalDatabaseClient databaseClient) {
    this.databaseInstanceService = databaseInstanceService;
    this.databaseClient = databaseClient;
  }

  public void validate(Map<String, Object> databaseSink, Map<String, Object> redisSink, List<Map<String, Object>> databaseMappings, List<Map<String, Object>> redisMappings) {
    boolean databaseEnabled = Values.bool(databaseSink.get("enabled"), false);
    boolean redisEnabled = Values.bool(redisSink.get("enabled"), false);
    if (!databaseEnabled && !redisEnabled) {
      throw ApiException.badRequest("请至少启用数据库入库或 Redis 缓存");
    }
    if (databaseEnabled) {
      validateMappings(databaseMappings, "数据库入库");
      DatabaseInstanceRecord instance = databaseInstanceService.getDecrypted(Values.trim(databaseSink.get("instanceId"), ""));
      if (!"mysql".equals(instance.getType()) && !"pgsql".equals(instance.getType()) && !"mongo".equals(instance.getType())) {
        throw ApiException.badRequest("数据库入库请选择 MySQL、PostgreSQL 或 MongoDB 数据源");
      }
      String table = Values.trim(databaseSink.get("table"), "");
      Set<String> schemaColumns = columnsOf(instance, table);
      List<String> matchColumns = stringList(databaseSink.get("matchColumns"));
      if (matchColumns.isEmpty()) {
        throw ApiException.badRequest("请选择用于判断数据是否存在的匹配列");
      }
      for (String column : matchColumns) {
        if (!schemaColumns.contains(column) || !mappingColumns(databaseMappings).contains(column)) {
          throw ApiException.badRequest("匹配列必须来自目标表，并且出现在字段映射中");
        }
      }
      for (String column : mappingColumns(databaseMappings)) {
        if (!schemaColumns.contains(column)) {
          throw ApiException.badRequest("目标表不存在字段 " + column);
        }
      }
      if (!"mongo".equals(instance.getType())) {
        UpsertSql.quote(instance.getType(), table);
        for (String column : mappingColumns(databaseMappings)) {
          UpsertSql.quote(instance.getType(), column);
        }
      }
    }
    if (redisEnabled) {
      validateMappings(redisMappings, "Redis 缓存");
      DatabaseInstanceRecord instance = databaseInstanceService.getDecrypted(Values.trim(redisSink.get("instanceId"), ""));
      if (!"redis".equals(instance.getType())) {
        throw ApiException.badRequest("请选择有效的 Redis 数据源");
      }
      if (Values.blank(redisSink.get("key"))) {
        throw ApiException.badRequest("请填写 Redis Key");
      }
      Object expire = redisSink.get("expireSeconds");
      if (expire != null && Values.integer(expire, 0) <= 0) {
        throw ApiException.badRequest("缓存有效时间必须是大于 0 的整数");
      }
    }
  }

  private void validateMappings(List<Map<String, Object>> mappings, String label) {
    if (mappings == null || mappings.isEmpty()) {
      throw ApiException.badRequest("请配置" + label + "的字段映射");
    }
    Set<String> columns = new LinkedHashSet<>();
    for (Map<String, Object> mapping : mappings) {
      String column = Values.trim(mapping.get("column"), "");
      String source = Values.trim(mapping.get("source"), "");
      if (!column.matches("[A-Za-z0-9_]+")) {
        throw ApiException.badRequest("映射字段名不合法");
      }
      if (!columns.add(column)) {
        throw ApiException.badRequest("映射字段重复：" + column);
      }
      if (!ScheduledTaskMapping.validSource(source)) {
        throw ApiException.badRequest("映射来源需以 params 或 response 开头");
      }
    }
  }

  private Set<String> mappingColumns(List<Map<String, Object>> mappings) {
    Set<String> columns = new LinkedHashSet<>();
    for (Map<String, Object> mapping : mappings) {
      columns.add(Values.trim(mapping.get("column"), ""));
    }
    return columns;
  }

  public Result write(String apiType, Map<String, Object> params, Object response, Map<String, Object> databaseSink, Map<String, Object> redisSink, List<Map<String, Object>> databaseMappings, List<Map<String, Object>> redisMappings, String fallbackRecordPath) {
    if (response == null) {
      throw ApiException.badRequest("接口没有返回数据");
    }
    // 运行期只做轻量结构校验（表结构在任务创建/编辑时已校验过），避免每次调度都全量扫 schema
    validateForRun(databaseSink, redisSink, databaseMappings, redisMappings);
    boolean databaseEnabled = Values.bool(databaseSink.get("enabled"), false);
    boolean redisEnabled = Values.bool(redisSink.get("enabled"), false);
    int databaseRows = 0;
    int redisKeys = 0;
    if (databaseEnabled) {
      List<Object> records = ScheduledTaskMapping.records(response, "db-api".equals(apiType), sinkRecordPath(databaseSink, fallbackRecordPath));
      DatabaseInstanceRecord instance = databaseInstanceService.getDecrypted(String.valueOf(databaseSink.get("instanceId")));
      Map<String, Object> runtime = databaseInstanceService.toRuntime(instance);
      String table = String.valueOf(databaseSink.get("table"));
      List<String> matchColumns = stringList(databaseSink.get("matchColumns"));
      List<Map<String, Object>> mappedRows = new ArrayList<>();
      for (Object record : records) {
        mappedRows.add(ScheduledTaskMapping.mapRow(databaseMappings, params, record));
      }
      if ("mongo".equals(instance.getType())) {
        for (Map<String, Object> row : mappedRows) {
          databaseClient.upsertMongo(runtime, table, matchColumns, row);
          databaseRows++;
        }
      } else {
        // 关系库多行共用一个连接、一个事务
        databaseRows = databaseClient.upsertRelationalBatch(runtime, table, matchColumns, mappedRows);
      }
    }
    if (redisEnabled) {
      List<Object> records = ScheduledTaskMapping.records(response, "db-api".equals(apiType), sinkRecordPath(redisSink, fallbackRecordPath));
      DatabaseInstanceRecord instance = databaseInstanceService.getDecrypted(String.valueOf(redisSink.get("instanceId")));
      Map<String, Object> runtime = databaseInstanceService.toRuntime(instance);
      String template = String.valueOf(redisSink.get("key"));
      Integer expireSeconds = Values.integerOrNull(redisSink.get("expireSeconds"));
      List<String> matchColumns = databaseEnabled ? stringList(databaseSink.get("matchColumns")) : List.of();
      List<Map<String, Object>> mappedRows = new ArrayList<>();
      for (Object record : records) {
        mappedRows.add(ScheduledTaskMapping.mapRow(redisMappings, params, record));
      }
      for (int i = 0; i < mappedRows.size(); i++) {
        String key = ScheduledTaskMapping.cacheKey(template, params, records.get(i), mappedRows.get(i), mappedRows.size(), i, matchColumns);
        databaseClient.writeCache(runtime, key, Jsons.write(mappedRows.get(i)), expireSeconds);
        redisKeys++;
      }
    }
    List<String> parts = new ArrayList<>();
    if (databaseEnabled) {
      parts.add("数据库写入 " + databaseRows + " 行");
    }
    if (redisEnabled) {
      parts.add("Redis 写入 " + redisKeys + " 个 Key");
    }
    return new Result(databaseRows, redisKeys, String.join("，", parts));
  }

  /** 运行期轻量校验：只查配置结构与标识符合法性，不做 schema 查询。 */
  private void validateForRun(Map<String, Object> databaseSink, Map<String, Object> redisSink, List<Map<String, Object>> databaseMappings, List<Map<String, Object>> redisMappings) {
    boolean databaseEnabled = Values.bool(databaseSink.get("enabled"), false);
    boolean redisEnabled = Values.bool(redisSink.get("enabled"), false);
    if (!databaseEnabled && !redisEnabled) {
      throw ApiException.badRequest("请至少启用数据库入库或 Redis 缓存");
    }
    Set<String> columns = new LinkedHashSet<>();
    if (databaseEnabled) {
      if (databaseMappings == null || databaseMappings.isEmpty()) {
        throw ApiException.badRequest("请配置数据库入库的字段映射");
      }
      for (Map<String, Object> mapping : databaseMappings) {
        String column = Values.trim(mapping.get("column"), "");
        if (!column.matches("[A-Za-z0-9_]+")) {
          throw ApiException.badRequest("映射字段名不合法");
        }
        columns.add(column);
      }
      String table = Values.trim(databaseSink.get("table"), "");
      if (table.isBlank()) {
        throw ApiException.badRequest("请选择目标表");
      }
      if (stringList(databaseSink.get("matchColumns")).isEmpty()) {
        throw ApiException.badRequest("请选择用于判断数据是否存在的匹配列");
      }
      if (Values.blank(databaseSink.get("instanceId"))) {
        throw ApiException.badRequest("请选择数据库数据源");
      }
      // 仅按主键取实例拿类型做标识符校验，不再全量扫 schema
      DatabaseInstanceRecord instance = databaseInstanceService.getDecrypted(Values.trim(databaseSink.get("instanceId"), ""));
      if (!"mongo".equals(instance.getType())) {
        UpsertSql.quote(instance.getType(), table);
        for (String column : columns) {
          UpsertSql.quote(instance.getType(), column);
        }
      }
    }
    if (redisEnabled) {
      if (redisMappings == null || redisMappings.isEmpty()) {
        throw ApiException.badRequest("请配置 Redis 缓存的字段映射");
      }
      if (Values.blank(redisSink.get("instanceId"))) {
        throw ApiException.badRequest("请选择 Redis 数据源");
      }
      if (Values.blank(redisSink.get("key"))) {
        throw ApiException.badRequest("请填写 Redis Key");
      }
    }
  }

  /** sink 级 recordPath 与任务级 fallback 的统一取值口径（调试预览与真实写入共用）。 */
  public static String effectiveRecordPath(Map<String, Object> sink, String fallbackRecordPath) {
    if (sink != null && sink.containsKey("recordPath")) {
      Object path = sink.get("recordPath");
      String value = path == null ? "" : String.valueOf(path);
      if (!value.isBlank()) {
        return value;
      }
    }
    return fallbackRecordPath == null ? "" : fallbackRecordPath;
  }

  private String sinkRecordPath(Map<String, Object> sink, String fallbackRecordPath) {
    return effectiveRecordPath(sink, fallbackRecordPath);
  }

  @SuppressWarnings("unchecked")
  private Set<String> columnsOf(DatabaseInstanceRecord instance, String table) {
    if (table.isBlank()) {
      throw ApiException.badRequest("请选择目标表");
    }
    Map<String, Object> schema = databaseClient.schema(databaseInstanceService.toRuntime(instance));
    List<Map<String, Object>> collections = (List<Map<String, Object>>) schema.getOrDefault("collections", List.of());
    for (Map<String, Object> collection : collections) {
      if (!table.equals(String.valueOf(collection.get("name")))) {
        continue;
      }
      Set<String> names = new LinkedHashSet<>();
      for (Object column : Values.list(collection.get("columns"))) {
        names.add(String.valueOf(Jsons.map(column).get("name")));
      }
      if (names.isEmpty()) {
        throw ApiException.badRequest("目标表没有可映射字段");
      }
      return names;
    }
    throw ApiException.badRequest("目标表不存在");
  }

  private List<String> stringList(Object value) {
    List<String> result = new ArrayList<>();
    for (Object item : Values.list(value)) {
      String text = Values.trim(item, "");
      if (!text.isBlank()) {
        result.add(text);
      }
    }
    return result;
  }

  public record Result(int databaseRows, int redisKeys, String message) {}
}
