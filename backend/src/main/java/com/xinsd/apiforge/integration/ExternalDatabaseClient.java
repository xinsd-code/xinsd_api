package com.xinsd.apiforge.integration;

import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.UpdateOptions;
import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.UpstreamException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import io.lettuce.core.KeyScanCursor;
import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.ScanArgs;
import io.lettuce.core.ScanCursor;
import io.lettuce.core.api.StatefulRedisConnection;
import io.lettuce.core.api.sync.RedisCommands;
import jakarta.annotation.PreDestroy;
import org.bson.Document;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.net.URI;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

@Component
public class ExternalDatabaseClient {
  private static final Set<String> REDIS_READONLY = Set.of(
      "get", "mget", "hget", "hgetall", "hmget", "hkeys", "hvals", "hlen",
      "lrange", "lindex", "llen", "smembers", "scard",
      "zrange", "zrevrange", "zscore", "zcard", "zrank", "zrevrank",
      "type", "ttl", "exists", "strlen", "getrange", "scan"
  );
  /** Mongo 查询命令/聚合管道中禁止出现的服务端执行类操作符。 */
  private static final Set<String> MONGO_BLOCKED_OPERATORS = Set.of("$out", "$merge", "$where", "$function", "$accumulator");
  private final ConcurrentHashMap<String, HikariDataSource> sqlPools = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, MongoClient> mongoClients = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, RedisClient> redisClients = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, StatefulRedisConnection<String, String>> redisConnections = new ConcurrentHashMap<>();
  private final int maxRows;
  private final int timeoutSeconds;
  /** 缓存写入未显式配置过期时间时的默认 TTL，避免产生永久 key */
  private final int defaultCacheTtlSeconds;

  public ExternalDatabaseClient(
      @Value("${app.query.max-rows:500}") int maxRows,
      @Value("${app.query.timeout-seconds:15}") int timeoutSeconds,
      @Value("${app.cache.default-ttl-seconds:300}") int defaultCacheTtlSeconds
  ) {
    this.maxRows = maxRows;
    this.timeoutSeconds = timeoutSeconds;
    this.defaultCacheTtlSeconds = defaultCacheTtlSeconds;
  }

  public Map<String, Object> verify(Map<String, Object> instance) {
    String type = String.valueOf(instance.get("type"));
    try {
      switch (type) {
        case "mysql", "pgsql" -> querySql(instance, "SELECT 1 AS ok", List.of());
        case "mongo" -> withMongo(instance, db -> { db.runCommand(new Document("ping", 1)); return null; });
        case "redis" -> withRedis(instance, commands -> { commands.ping(); return null; });
        default -> throw new IllegalArgumentException("不支持的数据源类型");
      }
      return Map.of("ok", true, "message", type.toUpperCase() + " 连接验证通过");
    } catch (Exception e) {
      // 验证失败时 create/update 会因异常中止、不会走到常规 evict 生命周期，本次创建的连接池/客户端会永久滞留，
      // 按实例 id 清理（poolKey 的 id 段为 String.valueOf，id 缺失时为 "null"，marker 同样命中）
      evict(String.valueOf(instance.get("id")));
      return Map.of("ok", false, "message", connectionFailureMessage(e));
    }
  }

  /** 连接失败文案脱敏（DEF-07）：驱动原始消息可能含主机、端口、用户名等内部信息，只保留我们自己的可展示文案。 */
  private static String connectionFailureMessage(Exception e) {
    if (e instanceof ApiException || e instanceof IllegalArgumentException) {
      return e.getMessage() == null ? "连接验证失败" : e.getMessage();
    }
    return "连接验证失败：无法与目标数据源建立连接。请检查地址、端口、账号、密码与网络可达性（详见服务端日志）";
  }

  public Map<String, Object> schema(Map<String, Object> instance) {
    String type = String.valueOf(instance.get("type"));
    return switch (type) {
      case "mysql" -> mysqlSchema(instance);
      case "pgsql" -> pgsqlSchema(instance);
      case "mongo" -> mongoSchema(instance);
      case "redis" -> redisSchema(instance);
      default -> throw ApiException.badRequest("不支持的数据源类型");
    };
  }

  /**
   * 仅 NL2Data prompt 使用的表/列注释补充（additive，不影响既有 schema() 行为）：
   * MySQL 查表级 COMMENT（列注释已在 schema() 中），PostgreSQL 补表/列注释（schema() 未查 pg_description），
   * Mongo 无注释概念返回空。返回 {"tables": {表名: 注释}, "columns": {"表.列": 注释}}，
   * 表名口径与 schema() 一致（PG 的 public schema 不带前缀）。
   */
  public Map<String, Object> sqlComments(Map<String, Object> instance) {
    String type = String.valueOf(instance.get("type"));
    if ("mysql".equals(type)) {
      Map<String, Object> payload = querySql(instance, """
          SELECT table_name AS tableName, table_comment AS tableComment
          FROM information_schema.tables
          WHERE table_schema = ? AND table_type = 'BASE TABLE'
          """, List.of(sqlDatabase(String.valueOf(instance.get("connectionUri")))), Integer.MAX_VALUE);
      Map<String, Object> tables = new LinkedHashMap<>();
      for (Map<String, Object> row : rowsOf(payload)) {
        tables.put(String.valueOf(row.get("tableName")), String.valueOf(row.getOrDefault("tableComment", "")));
      }
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("tables", tables);
      result.put("columns", Map.of());
      return result;
    }
    if ("pgsql".equals(type)) {
      Map<String, Object> payload = querySql(instance, """
          SELECT
            CASE WHEN n.nspname = 'public' THEN c.relname ELSE n.nspname || '.' || c.relname END AS "tableName",
            obj_description(c.oid, 'pg_class') AS "tableComment",
            a.attname AS "columnName",
            col_description(c.oid, a.attnum) AS "columnComment"
          FROM pg_class c
          INNER JOIN pg_namespace n ON n.oid = c.relnamespace
          LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND c.relkind = 'r'
          """, List.of(), Integer.MAX_VALUE);
      Map<String, Object> tables = new LinkedHashMap<>();
      Map<String, Object> columns = new LinkedHashMap<>();
      for (Map<String, Object> row : rowsOf(payload)) {
        String tableName = String.valueOf(row.get("tableName"));
        Object tableComment = row.get("tableComment");
        if (tableComment != null && !String.valueOf(tableComment).isBlank() && !tables.containsKey(tableName)) {
          tables.put(tableName, String.valueOf(tableComment));
        }
        Object columnName = row.get("columnName");
        Object columnComment = row.get("columnComment");
        if (columnName != null && columnComment != null && !String.valueOf(columnComment).isBlank()) {
          columns.put(tableName + "." + columnName, String.valueOf(columnComment));
        }
      }
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("tables", tables);
      result.put("columns", columns);
      return result;
    }
    return Map.of("tables", Map.of(), "columns", Map.of());
  }

  @SuppressWarnings("unchecked")
  private List<Map<String, Object>> rowsOf(Map<String, Object> payload) {
    return (List<Map<String, Object>>) payload.getOrDefault("rows", List.of());
  }

  public Map<String, Object> preview(Map<String, Object> instance, String name) {
    String type = String.valueOf(instance.get("type"));
    if ("mysql".equals(type) || "pgsql".equals(type)) {
      // 结构预览与 query/执行同受开放表白名单约束（GAP-10：此前绕过）
      ensureTablesAllowed(instance, List.of(name));
      Map<String, Object> payload = querySql(instance, "SELECT * FROM " + quoteIdentifier(type, name) + " LIMIT 50", List.of());
      payload.put("name", name);
      payload.put("category", "table");
      payload.put("summary", "预览 " + name + " 表前 50 条记录");
      return payload;
    }
    if ("mongo".equals(type)) {
      return withMongo(instance, db -> {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Document document : db.getCollection(name).find().limit(50)) {
          rows.add(serializeDocument(document));
        }
        return previewPayload("mongo", name, "table", rows, "预览 " + name + " 集合前 50 条记录");
      });
    }
    return withRedis(instance, commands -> redisPreview(commands, name));
  }

  public Map<String, Object> query(Map<String, Object> instance, String sql, List<Object> values) {
    String type = String.valueOf(instance.get("type"));
    if ("mysql".equals(type) || "pgsql".equals(type)) {
      ensureTablesAllowed(instance, SqlSupport.extractSqlTables(sql));
      SqlSupport.ensureReadonlySql(sql);
      return querySql(instance, SqlSupport.normalizeSqlForExecution(type, sql), values == null ? List.of() : values);
    }
    if ("mongo".equals(type)) {
      return queryMongo(instance, sql);
    }
    return queryRedis(instance, sql);
  }

  /** 实例开放表白名单：未配置（空）不限制；配置后 SQL/Mongo 命令只能引用列表内的表 */
  private List<String> allowedTables(Map<String, Object> instance) {
    List<String> allowed = new ArrayList<>();
    for (Object item : instance.get("enabledTables") instanceof List<?> list ? list : List.of()) {
      String name = String.valueOf(item).trim();
      if (!name.isEmpty()) {
        allowed.add(name);
      }
    }
    return allowed;
  }

  private void ensureTablesAllowed(Map<String, Object> instance, java.util.Collection<String> tables) {
    List<String> allowed = allowedTables(instance);
    if (allowed.isEmpty() || tables == null || tables.isEmpty()) {
      return;
    }
    Set<String> lowered = new HashSet<>();
    for (String name : allowed) {
      lowered.add(name.toLowerCase(Locale.ROOT));
    }
    for (String table : tables) {
      if (!lowered.contains(table.toLowerCase(Locale.ROOT))) {
        // UpstreamException：管理端（调试/预览）保留详细文案，运行时（/db-api/**）由 GlobalExceptionHandler 统一脱敏为「请求无法完成」，防表名泄露（DEF-02）
        throw new UpstreamException("表 " + table + " 未在该数据库实例中开放；请在数据库实例的结构浏览中激活后再使用");
      }
    }
  }

  /** 读取缓存值；key 不存在返回 null，连接故障返回 null（调用方降级直查）。 */
  public String readCache(Map<String, Object> redisInstance, String key) {
    try {
      return withRedis(redisInstance, commands -> commands.get(key));
    } catch (Exception e) {
      return null;
    }
  }

  /** 按 pattern 批量删除缓存 key（SCAN 增量遍历），用于配置变更后的缓存失效；任何异常静默降级。 */
  public int deleteByPattern(Map<String, Object> redisInstance, String pattern) {
    try {
      return withRedis(redisInstance, commands -> {
        int deleted = 0;
        io.lettuce.core.ScanCursor cursor = io.lettuce.core.ScanCursor.of("0");
        do {
          io.lettuce.core.KeyScanCursor<String> scan = commands.scan(cursor, ScanArgs.Builder.matches(pattern).limit(200));
          cursor = scan;
          java.util.List<String> keys = scan.getKeys();
          if (!keys.isEmpty()) {
            deleted += commands.del(keys.toArray(String[]::new));
          }
        } while (!cursor.isFinished() && deleted <= 1000);
        return deleted;
      });
    } catch (Exception e) {
      return 0;
    }
  }

  public Map<String, Object> writeCache(Map<String, Object> redisInstance, String key, String payload, Integer expireSeconds) {
    int effectiveExpire = expireSeconds != null && expireSeconds > 0 ? expireSeconds : defaultCacheTtlSeconds;
    return withRedis(redisInstance, commands -> {
      commands.setex(key, effectiveExpire, payload);
      return Map.of("ok", true, "key", key, "expireSeconds", effectiveExpire);
    });
  }

  private Map<String, Object> mysqlSchema(Map<String, Object> instance) {
    String database = sqlDatabase(String.valueOf(instance.get("connectionUri")));
    // 外键引用用子查询取：直接 JOIN key_column_usage 会把同属主键+外键的列查成两行（表结构浏览出现重复列）
    Map<String, Object> payload = querySql(instance, """
        SELECT
          cols.table_name AS tableName,
          cols.column_name AS columnName,
          cols.data_type AS dataType,
          cols.is_nullable AS isNullable,
          cols.column_default AS columnDefault,
          cols.column_key AS columnKey,
          cols.extra AS extra,
          cols.column_comment AS columnComment,
          (SELECT k.referenced_table_name FROM information_schema.key_column_usage k
            WHERE k.table_schema = cols.table_schema AND k.table_name = cols.table_name AND k.column_name = cols.column_name
              AND k.referenced_table_name IS NOT NULL LIMIT 1) AS referencedTableName,
          (SELECT k.referenced_column_name FROM information_schema.key_column_usage k
            WHERE k.table_schema = cols.table_schema AND k.table_name = cols.table_name AND k.column_name = cols.column_name
              AND k.referenced_table_name IS NOT NULL LIMIT 1) AS referencedColumnName
        FROM information_schema.columns cols
        WHERE cols.table_schema = ?
        ORDER BY cols.table_name, cols.ordinal_position
        """, List.of(database), Integer.MAX_VALUE);
    return collectionsFromColumnRows("mysql", payload);
  }

  private Map<String, Object> pgsqlSchema(Map<String, Object> instance) {
    Map<String, Object> payload = querySql(instance, """
        SELECT
          CASE WHEN cols.table_schema = 'public' THEN cols.table_name ELSE cols.table_schema || '.' || cols.table_name END AS "tableName",
          cols.column_name AS "columnName",
          cols.data_type AS "dataType",
          cols.is_nullable AS "isNullable",
          cols.column_default AS "columnDefault",
          EXISTS (
            SELECT 1 FROM information_schema.table_constraints tc
            INNER JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema AND tc.table_name = kcu.table_name
            WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = cols.table_schema AND tc.table_name = cols.table_name AND kcu.column_name = cols.column_name
          ) AS "isPrimary"
        FROM information_schema.columns cols
        INNER JOIN information_schema.tables tbl
          ON cols.table_schema = tbl.table_schema AND cols.table_name = tbl.table_name
        WHERE tbl.table_type = 'BASE TABLE' AND cols.table_schema NOT IN ('pg_catalog', 'information_schema')
        ORDER BY cols.table_schema, cols.table_name, cols.ordinal_position
        """, List.of(), Integer.MAX_VALUE);
    return collectionsFromColumnRows("pgsql", payload);
  }

  private Map<String, Object> mongoSchema(Map<String, Object> instance) {
    return withMongo(instance, db -> {
      List<Map<String, Object>> collections = new ArrayList<>();
      for (Document info : db.listCollections().into(new ArrayList<>())) {
        String name = String.valueOf(info.get("name"));
        try {
          List<Document> docs = db.getCollection(name).find().limit(24).into(new ArrayList<>());
          List<Map<String, Object>> columns = inferMongoColumns(docs);
          Map<String, Object> collection = new LinkedHashMap<>();
          collection.put("name", name);
          collection.put("category", "table");
          collection.put("detail", docs.size() + " 条文档 · " + columns.size() + " 个字段");
          collection.put("columns", columns);
          collections.add(collection);
        } catch (Exception e) {
          // 单集合失败（权限/索引/兼容性）不拖垮整体结构浏览（DEF-14 附带加固）
          Map<String, Object> collection = new LinkedHashMap<>();
          collection.put("name", name);
          collection.put("category", "table");
          collection.put("detail", "枚举失败：" + e.getMessage());
          collection.put("columns", new ArrayList<>());
          collections.add(collection);
        }
      }
      return Map.of("engine", "mongo", "collections", collections);
    });
  }

  private Map<String, Object> redisSchema(Map<String, Object> instance) {
    return withRedis(instance, commands -> {
      List<Map<String, Object>> collections = new ArrayList<>();
      String cursor = "0";
      List<String> keys = new ArrayList<>();
      do {
        io.lettuce.core.KeyScanCursor<String> scan = commands.scan(io.lettuce.core.ScanCursor.of(cursor));
        cursor = scan.getCursor();
        keys.addAll(scan.getKeys());
      } while (!"0".equals(cursor) && keys.size() < 200);
      for (String key : keys.stream().limit(200).toList()) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("name", key);
        item.put("category", "key");
        item.put("detail", commands.type(key));
        collections.add(item);
      }
      return Map.of("engine", "redis", "collections", collections);
    });
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> collectionsFromColumnRows(String engine, Map<String, Object> payload) {
    Map<String, Map<String, Object>> map = new LinkedHashMap<>();
    for (Map<String, Object> row : (List<Map<String, Object>>) payload.getOrDefault("rows", List.of())) {
      String tableName = String.valueOf(row.getOrDefault("tableName", row.get("TABLENAME")));
      Map<String, Object> current = map.computeIfAbsent(tableName, key -> {
        Map<String, Object> table = new LinkedHashMap<>();
        table.put("name", key);
        table.put("category", "table");
        table.put("columns", new ArrayList<Map<String, Object>>());
        return table;
      });
      Map<String, Object> column = new LinkedHashMap<>();
      column.put("name", String.valueOf(row.getOrDefault("columnName", row.get("COLUMNNAME"))));
      column.put("type", String.valueOf(row.getOrDefault("dataType", row.get("DATATYPE"))));
      column.put("nullable", "YES".equalsIgnoreCase(String.valueOf(row.getOrDefault("isNullable", row.get("ISNULLABLE")))));
      column.put("defaultValue", row.getOrDefault("columnDefault", row.get("COLUMNDEFAULT")));
      Object key = row.getOrDefault("columnKey", row.get("COLUMNKEY"));
      Object isPrimary = row.getOrDefault("isPrimary", row.get("ISPRIMARY"));
      column.put("isPrimary", "PRI".equals(String.valueOf(key)) || Boolean.TRUE.equals(isPrimary) || "true".equalsIgnoreCase(String.valueOf(isPrimary)));
      column.put("extra", String.valueOf(row.getOrDefault("extra", "")));
      column.put("comment", String.valueOf(row.getOrDefault("columnComment", "")));
      Object refTable = row.get("referencedTableName");
      Object refColumn = row.get("referencedColumnName");
      column.put("referencesTable", refTable == null ? "" : String.valueOf(refTable));
      column.put("referencesColumn", refColumn == null ? "" : String.valueOf(refColumn));
      ((List<Map<String, Object>>) current.get("columns")).add(column);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("engine", engine);
    result.put("collections", new ArrayList<>(map.values()));
    return result;
  }

  private Map<String, Object> querySql(Map<String, Object> instance, String sql, List<Object> values) {
    return querySql(instance, sql, values, maxRows);
  }

  private Map<String, Object> querySql(Map<String, Object> instance, String sql, List<Object> values, int rowLimit) {
    DataSource dataSource = sqlPool(instance);
    try (Connection connection = dataSource.getConnection()) {
      boolean previousAutoCommit = connection.getAutoCommit();
      connection.setAutoCommit(false);
      try {
        armReadOnly(connection, String.valueOf(instance.get("type")));
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
          return readQuery(instance, statement, values, rowLimit);
        }
      } finally {
        try {
          connection.rollback();
        } catch (SQLException ignored) {
          // 只读事务没有需要提交的内容；回滚失败不能挡住把连接交还连接池
        }
        try {
          connection.setReadOnly(false);
          connection.setAutoCommit(previousAutoCommit);
        } catch (SQLException e) {
          throw new IllegalArgumentException(e.getMessage() == null ? "查询失败" : e.getMessage(), e);
        }
      }
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException(e.getMessage() == null ? "查询失败" : e.getMessage(), e);
    }
  }

  /**
   * 连接池还要给写入用，不能把整个池设成只读。
   * PostgreSQL 的 readOnlyMode=transaction 在自动提交下不会开启只读事务，EXPLAIN ANALYZE 里的 DDL 仍会落库。
   */
  private static void armReadOnly(Connection connection, String type) throws SQLException {
    try {
      connection.setReadOnly(true);
    } catch (SQLException ignored) {
      // 部分驱动在特定状态下不支持切只读，下面的事务语句才是边界
    }
    String statementSql = "mysql".equals(type) ? "START TRANSACTION READ ONLY" : "SET TRANSACTION READ ONLY";
    try (java.sql.Statement statement = connection.createStatement()) {
      statement.execute(statementSql);
    }
  }

  private Map<String, Object> readQuery(Map<String, Object> instance, PreparedStatement statement, List<Object> values, int rowLimit) throws Exception {
      statement.setQueryTimeout(timeoutSeconds);
      // schema 探查以 Integer.MAX_VALUE 表示不限行数，此时不设 setMaxRows（MySQL 驱动上限 5000 万）
      if (rowLimit >= 0 && rowLimit != Integer.MAX_VALUE) {
        statement.setMaxRows(rowLimit);
      }
      for (int i = 0; i < values.size(); i++) {
        statement.setObject(i + 1, values.get(i));
      }
      boolean hasResult = statement.execute();
      List<Map<String, Object>> rows = new ArrayList<>();
      List<String> columns = new ArrayList<>();
      if (hasResult) {
        try (ResultSet resultSet = statement.getResultSet()) {
          ResultSetMetaData meta = resultSet.getMetaData();
          for (int i = 1; i <= meta.getColumnCount(); i++) {
            columns.add(meta.getColumnLabel(i));
          }
          int count = 0;
          while (resultSet.next() && count < rowLimit) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (String column : columns) {
              row.put(column, serialize(resultSet.getObject(column)));
            }
            rows.add(row);
            count++;
          }
        }
      }
      Map<String, Object> payload = new LinkedHashMap<>();
      payload.put("engine", instance.get("type"));
      payload.put("columns", columns);
      payload.put("rows", rows);
      payload.put("summary", "共返回 " + rows.size() + " 行");
      return payload;
  }

  public static Map<String, Object> parseReadonlyMongoQuery(String query) {
    String normalized = MongoQueryCompat.normalizeMongoQueryText(query);
    Object parsed = Jsons.parse(normalized);
    if (!(parsed instanceof Map<?, ?>)) {
      throw new IllegalArgumentException("Mongo 查询请使用 JSON 命令格式");
    }
    Map<String, Object> command = Jsons.map(parsed);
    rejectMongoWriteOperators(command);
    String collectionName = Values.trim(command.get("collection"), "");
    if (collectionName.isBlank()) {
      throw new IllegalArgumentException("Mongo 查询命令缺少 collection 字段");
    }
    String operation = Values.trim(command.get("operation"), "find");
    if (!List.of("find", "aggregate", "count", "distinct").contains(operation)) {
      throw new IllegalArgumentException("当前仅允许执行只读 Mongo 查询命令");
    }
    return command;
  }

  private Map<String, Object> queryMongo(Map<String, Object> instance, String query) {
    Map<String, Object> command = parseReadonlyMongoQuery(query);
    String collectionName = Values.trim(command.get("collection"), "");
    ensureTablesAllowed(instance, List.of(collectionName));
    String operation = Values.trim(command.get("operation"), "find");
    return withMongo(instance, db -> {
      MongoCollection<Document> collection = db.getCollection(collectionName);
      int limit = Math.min(Values.integer(command.get("limit"), 20), maxRows);
      int skip = Values.integer(command.get("skip"), 0);
      Document filter = command.get("filter") instanceof Map<?, ?> map ? new Document(Jsons.map(map)) : new Document();
      if ("count".equals(operation)) {
        long count = collection.countDocuments(filter);
        return Map.of("engine", "mongo", "columns", List.of("count"), "rows", List.of(Map.of("count", count)), "summary", "集合 " + collectionName + " 命中 " + count + " 条记录");
      }
      if ("distinct".equals(operation)) {
        String field = Values.trim(command.get("field"), "");
        if (field.isBlank()) {
          throw new IllegalArgumentException("distinct 命令缺少 field 字段");
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        int index = 0;
        for (Object value : collection.distinct(field, filter, Object.class)) {
          if (index++ < skip) continue;
          if (rows.size() >= limit) break;
          rows.add(Map.of("value", serialize(value)));
        }
        return Map.of("engine", "mongo", "columns", List.of("value"), "rows", rows, "summary", "集合 " + collectionName + " 的 " + field + " 去重返回 " + rows.size() + " 行");
      }
      if ("aggregate".equals(operation)) {
        List<Document> pipeline = new ArrayList<>();
        for (Object stage : Values.list(command.get("pipeline"))) {
          Document document = new Document(Jsons.map(stage));
          for (String operator : document.keySet()) {
            if (MONGO_BLOCKED_OPERATORS.contains(operator)) {
              throw new IllegalArgumentException("聚合管道不允许包含写操作或服务端脚本阶段: " + operator);
            }
          }
          if (document.containsKey("$limit")) {
            int requested = Values.integer(document.get("$limit"), limit);
            document.put("$limit", Math.min(Math.max(requested, 1), maxRows));
          }
          pipeline.add(document);
        }
        boolean hasLimit = pipeline.stream().anyMatch(stage -> stage.containsKey("$limit"));
        if (!hasLimit) {
          pipeline.add(new Document("$limit", limit));
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Document document : collection.aggregate(pipeline)) {
          if (rows.size() >= maxRows) {
            break;
          }
          rows.add(serializeDocument(document));
        }
        return previewPayload("mongo", collectionName, "table", rows, "集合 " + collectionName + " 聚合返回 " + rows.size() + " 行");
      }
      FindIterable<Document> find = collection.find(filter).skip(skip).limit(limit);
      if (command.get("sort") instanceof Map<?, ?> sort) {
        find.sort(new Document(Jsons.map(sort)));
      }
      if (command.get("projection") instanceof Map<?, ?> projection) {
        find.projection(new Document(Jsons.map(projection)));
      }
      List<Map<String, Object>> rows = new ArrayList<>();
      for (Document document : find) {
        rows.add(serializeDocument(document));
      }
      return previewPayload("mongo", collectionName, "table", rows, "集合 " + collectionName + " 返回 " + rows.size() + " 行");
    });
  }

  private static void rejectMongoWriteOperators(Map<String, Object> command) {
    String serialized = Jsons.write(command);
    for (String operator : MONGO_BLOCKED_OPERATORS) {
      if (serialized.contains("\"" + operator + "\"")) {
        throw new IllegalArgumentException("当前仅允许执行只读 Mongo 查询命令，禁止使用 " + operator);
      }
    }
  }

  private Map<String, Object> queryRedis(Map<String, Object> instance, String query) {
    List<String> tokens = tokenizeRedis(query);
    if (tokens.isEmpty()) {
      throw new IllegalArgumentException("请输入 Redis 查询语句");
    }
    if (!REDIS_READONLY.contains(tokens.get(0).toLowerCase())) {
      throw new IllegalArgumentException("当前仅允许执行只读 Redis 查询命令");
    }
    return withRedis(instance, commands -> executeRedis(commands, tokens));
  }

  private Map<String, Object> executeRedis(RedisCommands<String, String> commands, List<String> tokens) {
    String command = tokens.get(0).toLowerCase();
    try {
      if ("scan".equals(command)) {
        return redisScan(commands, tokens);
      }
      Object raw = switch (command) {
        case "get" -> tokens.size() > 1 ? commands.get(tokens.get(1)) : null;
        case "mget" -> mget(commands, tokens);
        case "hget" -> tokens.size() > 2 ? commands.hget(tokens.get(1), tokens.get(2)) : null;
        case "hgetall" -> tokens.size() > 1 ? limitRedisMap(commands.hgetall(tokens.get(1))) : Map.of();
        case "hmget" -> hmget(commands, tokens);
        case "hkeys" -> tokens.size() > 1 ? limitRedis(new ArrayList<>(commands.hkeys(tokens.get(1)))) : List.of();
        case "hvals" -> tokens.size() > 1 ? limitRedis(new ArrayList<>(commands.hvals(tokens.get(1)))) : List.of();
        case "hlen" -> tokens.size() > 1 ? commands.hlen(tokens.get(1)) : null;
        case "lrange" -> tokens.size() > 3 ? commands.lrange(tokens.get(1), parseRedisLong(tokens.get(2)), parseRedisLong(tokens.get(3))) : List.of();
        case "lindex" -> tokens.size() > 2 ? commands.lindex(tokens.get(1), parseRedisLong(tokens.get(2))) : null;
        case "llen" -> tokens.size() > 1 ? commands.llen(tokens.get(1)) : null;
        case "smembers" -> tokens.size() > 1 ? limitRedis(new ArrayList<>(commands.smembers(tokens.get(1)))) : List.of();
        case "scard" -> tokens.size() > 1 ? commands.scard(tokens.get(1)) : null;
        case "zrange" -> zrange(commands, tokens, false);
        case "zrevrange" -> zrange(commands, tokens, true);
        case "zscore" -> tokens.size() > 2 ? commands.zscore(tokens.get(1), tokens.get(2)) : null;
        case "zcard" -> tokens.size() > 1 ? commands.zcard(tokens.get(1)) : null;
        case "zrank" -> tokens.size() > 2 ? commands.zrank(tokens.get(1), tokens.get(2)) : null;
        case "zrevrank" -> tokens.size() > 2 ? commands.zrevrank(tokens.get(1), tokens.get(2)) : null;
        case "strlen" -> tokens.size() > 1 ? commands.strlen(tokens.get(1)) : null;
        case "getrange" -> tokens.size() > 3 ? commands.getrange(tokens.get(1), parseRedisLong(tokens.get(2)), parseRedisLong(tokens.get(3))) : null;
        case "type" -> tokens.size() > 1 ? commands.type(tokens.get(1)) : null;
        case "ttl" -> tokens.size() > 1 ? commands.ttl(tokens.get(1)) : null;
        case "exists" -> commands.exists(tokens.subList(1, tokens.size()).toArray(String[]::new));
        default -> throw new IllegalArgumentException("暂不支持 Redis 命令 " + command);
      };
      return redisPayload(command, serialize(raw));
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new IllegalArgumentException(e.getMessage() == null ? "Redis 命令执行失败" : e.getMessage(), e);
    }
  }

  /** GET 未命中等空结果不能用 Map.of，它拒绝 null，异常信息为空，前端只能看到 Internal Server Error。 */
  static Map<String, Object> redisPayload(String command, Object serialized) {
    String summary = "命令 " + command.toUpperCase() + (serialized == null ? " 执行成功，结果为空" : " 执行成功");
    if (serialized instanceof List<?> list) {
      List<Map<String, Object>> rows = new ArrayList<>();
      for (int i = 0; i < list.size(); i++) {
        Object item = list.get(i);
        if (item instanceof Map<?, ?> map) {
          Map<String, Object> row = new LinkedHashMap<>();
          row.put("index", i);
          row.putAll(Jsons.map(map));
          rows.add(row);
        } else {
          rows.add(nullableRow("index", i, "value", item));
        }
      }
      return redisTable(rows.isEmpty() ? List.of("value") : new ArrayList<>(rows.get(0).keySet()), rows, summary);
    }
    if (serialized instanceof Map<?, ?> map) {
      List<Map<String, Object>> rows = new ArrayList<>();
      Jsons.map(map).forEach((key, value) -> rows.add(nullableRow("key", key, "value", value)));
      return redisTable(List.of("key", "value"), rows, summary);
    }
    return redisTable(List.of("value"), List.of(nullableRow("value", serialized)), summary);
  }

  private Map<String, Object> redisScan(RedisCommands<String, String> commands, List<String> tokens) {
    String cursor = tokens.size() > 1 ? tokens.get(1) : "0";
    String match = "*";
    long count = Math.min(50, maxRows);
    for (int i = 2; i < tokens.size(); i++) {
      String flag = tokens.get(i).toLowerCase();
      if ("match".equals(flag) && i + 1 < tokens.size()) {
        match = tokens.get(++i);
      } else if ("count".equals(flag) && i + 1 < tokens.size()) {
        count = parseRedisLong(tokens.get(++i));
      }
    }
    count = Math.min(Math.max(count, 1), maxRows);
    KeyScanCursor<String> scanned = commands.scan(ScanCursor.of(cursor), ScanArgs.Builder.matches(match).limit(count));
    List<Map<String, Object>> rows = new ArrayList<>();
    for (String key : scanned.getKeys()) {
      rows.add(nullableRow("key", key));
    }
    return redisTable(List.of("key"), rows, "SCAN 完成，下一次游标 " + scanned.getCursor() + "，本页 " + rows.size() + " 个 Key");
  }

  private List<String> mget(RedisCommands<String, String> commands, List<String> tokens) {
    if (tokens.size() <= 1) {
      return List.of();
    }
    List<String> values = new ArrayList<>();
    for (io.lettuce.core.KeyValue<String, String> item : commands.mget(tokens.subList(1, tokens.size()).toArray(String[]::new))) {
      values.add(item != null && item.hasValue() ? item.getValue() : null);
    }
    return values;
  }

  private List<String> hmget(RedisCommands<String, String> commands, List<String> tokens) {
    if (tokens.size() <= 2) {
      return List.of();
    }
    List<String> values = new ArrayList<>();
    for (io.lettuce.core.KeyValue<String, String> item : commands.hmget(tokens.get(1), tokens.subList(2, tokens.size()).toArray(String[]::new))) {
      values.add(item != null && item.hasValue() ? item.getValue() : null);
    }
    return values;
  }

  private List<String> zrange(RedisCommands<String, String> commands, List<String> tokens, boolean reverse) {
    if (tokens.size() <= 3) {
      return List.of();
    }
    String key = tokens.get(1);
    long start = parseRedisLong(tokens.get(2));
    long stop = parseRedisLong(tokens.get(3));
    List<String> values = reverse ? commands.zrevrange(key, start, stop) : commands.zrange(key, start, stop);
    return limitRedis(values);
  }

  private List<String> limitRedis(List<String> values) {
    if (values.size() <= maxRows) {
      return values;
    }
    return values.subList(0, maxRows);
  }

  /** 大 hash 与 keys/lrange 同策略截断，避免百万 field 级一次拉回打爆堆。 */
  private Map<String, String> limitRedisMap(Map<String, String> values) {
    if (values.size() <= maxRows) {
      return values;
    }
    Map<String, String> limited = new LinkedHashMap<>();
    int count = 0;
    for (Map.Entry<String, String> entry : values.entrySet()) {
      if (count++ >= maxRows) {
        break;
      }
      limited.put(entry.getKey(), entry.getValue());
    }
    return limited;
  }

  private static long parseRedisLong(String token) {
    try {
      return Long.parseLong(token);
    } catch (NumberFormatException e) {
      throw new IllegalArgumentException("Redis 命令中的数字参数不合法：" + token);
    }
  }

  private static Map<String, Object> redisTable(List<String> columns, List<Map<String, Object>> rows, String summary) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("engine", "redis");
    payload.put("columns", columns);
    payload.put("rows", rows);
    payload.put("summary", summary);
    return payload;
  }

  private static Map<String, Object> nullableRow(Object... entries) {
    Map<String, Object> row = new LinkedHashMap<>();
    for (int i = 0; i < entries.length; i += 2) {
      row.put(String.valueOf(entries[i]), entries[i + 1]);
    }
    return row;
  }

  private Map<String, Object> redisPreview(RedisCommands<String, String> commands, String key) {
    String type = commands.type(key);
    return switch (type) {
      case "string" -> previewPayload("redis", key, "key", List.of(nullableRow("key", key, "value", commands.get(key))), "Redis String");
      case "hash" -> {
        List<Map<String, Object>> rows = new ArrayList<>();
        int count = 0;
        for (Map.Entry<String, String> entry : commands.hgetall(key).entrySet()) {
          if (count++ >= maxRows) {
            break;
          }
          rows.add(nullableRow("field", entry.getKey(), "value", entry.getValue()));
        }
        yield previewPayload("redis", key, "key", rows, "Redis Hash");
      }
      case "list" -> {
        List<Map<String, Object>> rows = new ArrayList<>();
        List<String> values = commands.lrange(key, 0, 99);
        for (int i = 0; i < values.size(); i++) {
          rows.add(nullableRow("index", i, "value", values.get(i)));
        }
        yield previewPayload("redis", key, "key", rows, "Redis List");
      }
      case "set" -> {
        List<Map<String, Object>> rows = new ArrayList<>();
        int count = 0;
        for (String value : commands.smembers(key)) {
          if (count++ >= maxRows) {
            break;
          }
          rows.add(nullableRow("value", value));
        }
        yield previewPayload("redis", key, "key", rows, "Redis Set");
      }
      default -> previewPayload("redis", key, "key", List.of(nullableRow("key", key, "type", type)), "Redis " + type);
    };
  }

  private Map<String, Object> previewPayload(String engine, String name, String category, List<Map<String, Object>> rows, String summary) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("engine", engine);
    payload.put("name", name);
    payload.put("category", category);
    payload.put("columns", rows.isEmpty() ? List.of() : new ArrayList<>(rows.get(0).keySet()));
    payload.put("rows", rows);
    payload.put("summary", summary);
    return payload;
  }

  private DataSource sqlPool(Map<String, Object> instance) {
    return sqlPools.computeIfAbsent(poolKey("sql", instance), ignored -> {
      HikariConfig config = new HikariConfig();
      config.setJdbcUrl(String.valueOf(instance.get("connectionUri")));
      config.setUsername(Values.str(instance.get("username"), ""));
      config.setPassword(Values.str(instance.get("password"), ""));
      config.setMaximumPoolSize(5);
      config.setMinimumIdle(0);
      config.setConnectionTimeout(5000);
      config.setIdleTimeout(60000);
      config.setMaxLifetime(300000);
      config.setPoolName("apiforge-" + instance.get("id"));
      return new HikariDataSource(config);
    });
  }

  private String poolKey(String prefix, Map<String, Object> instance) {
    // 密码参与 key：实例只改密码时强制走新连接池，避免旧池沿用旧密码
    return prefix + "|" + instance.get("id") + "|" + instance.get("connectionUri") + "|"
        + instance.get("username") + "|" + Values.str(instance.get("password"), "");
  }

  /** 实例更新/删除后关闭并移除其连接池，避免池泄漏与旧凭据复用。 */
  public void evict(String instanceId) {
    if (instanceId == null || instanceId.isBlank()) {
      return;
    }
    String marker = "|" + instanceId + "|";
    sqlPools.keySet().removeIf(key -> {
      if (key.contains(marker)) {
        closeQuietly(sqlPools.get(key));
        return true;
      }
      return false;
    });
    mongoClients.keySet().removeIf(key -> {
      if (key.contains(marker)) {
        mongoClients.get(key).close();
        return true;
      }
      return false;
    });
    redisClients.keySet().removeIf(key -> {
      if (key.contains(marker)) {
        redisClients.get(key).shutdown();
        return true;
      }
      return false;
    });
    redisConnections.keySet().removeIf(key -> {
      if (key.contains(marker)) {
        closeQuietly(redisConnections.get(key));
        return true;
      }
      return false;
    });
  }

  private void closeQuietly(AutoCloseable closeable) {
    try {
      closeable.close();
    } catch (Exception ignored) {
      // 关闭失败不阻断 evict 流程
    }
  }

  private <T> T withMongo(Map<String, Object> instance, MongoAction<T> action) {
    String uri = String.valueOf(instance.get("connectionUri"));
    MongoClient client = mongoClients.computeIfAbsent(poolKey("mongo", instance), ignored -> mongoClient(instance, uri));
    String database = mongoDatabase(uri);
    try {
      return action.apply(client.getDatabase(database));
    } catch (com.mongodb.MongoCommandException e) {
      if (e.getErrorCode() == 13) {
        // 凭据缺失/错误：给可读文案而非 500（DEF-14；Mongo 凭据按录入约定写入连接 URI）
        throw ApiException.badRequest("Mongo 认证失败：请在连接 URI 中包含账号密码（mongodb://user:pass@host/db）");
      }
      throw ApiException.badRequest("Mongo 命令失败：" + e.getErrorMessage());
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException(e.getMessage(), e);
    }
  }

  /** 构建 Mongo 客户端：实例单独录入的账号密码必须作为凭据应用（DEF-14：此前仅拼 URI，ping 免鉴权掩盖了未认证，listCollections 直接 500）。 */
  private MongoClient mongoClient(Map<String, Object> instance, String uri) {
    String user = Values.str(instance.get("username"), "");
    String password = Values.str(instance.get("password"), "");
    if (user.isBlank() || password.isBlank()) {
      return MongoClients.create(uri);
    }
    String authDb = mongoDatabase(uri);
    com.mongodb.MongoCredential credential = com.mongodb.MongoCredential.createCredential(
        user, authDb == null || authDb.isBlank() ? "admin" : authDb, password.toCharArray());
    return MongoClients.create(com.mongodb.MongoClientSettings.builder()
        .applyConnectionString(new com.mongodb.ConnectionString(uri))
        .credential(credential)
        .build());
  }

  private <T> T withRedis(Map<String, Object> instance, RedisAction<T> action) {
    String uri = String.valueOf(instance.get("connectionUri"));
    String password = Values.str(instance.get("password"), "");
    RedisURI redisURI = parseRedis(uri, password);
    String poolKey = poolKey("redis", instance);
    RedisClient client = redisClients.computeIfAbsent(poolKey, ignored -> RedisClient.create(redisURI));
    // 复用长连接（Lettuce 默认带自动重连），避免每请求建连开销
    StatefulRedisConnection<String, String> connection = redisConnections.computeIfAbsent(poolKey, ignored -> client.connect());
    try {
      return action.apply(connection.sync());
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException(e.getMessage(), e);
    }
  }

  private RedisURI parseRedis(String uri, String password) {
    if (uri.startsWith("redis://") || uri.startsWith("rediss://")) {
      RedisURI parsed = RedisURI.create(uri);
      if (password != null && !password.isBlank()) {
        parsed.setPassword(password.toCharArray());
      }
      return parsed;
    }
    String[] parts = uri.split(":");
    RedisURI.Builder builder = RedisURI.builder().withHost(parts[0]).withPort(parts.length > 1 ? Integer.parseInt(parts[1]) : 6379);
    if (password != null && !password.isBlank()) {
      builder.withPassword(password.toCharArray());
    }
    return builder.build();
  }

  private String sqlDatabase(String jdbcUrl) {
    try {
      String stripped = jdbcUrl.replaceFirst("^jdbc:", "");
      URI uri = URI.create(stripped);
      String path = uri.getPath() == null ? "" : uri.getPath().replaceFirst("^/+", "");
      int q = path.indexOf('?');
      return q >= 0 ? path.substring(0, q) : path;
    } catch (Exception e) {
      throw new IllegalArgumentException("连接地址中缺少 host、port 或 database 信息");
    }
  }

  private String mongoDatabase(String uri) {
    try {
      URI parsed = URI.create(uri);
      String path = parsed.getPath() == null ? "" : parsed.getPath().replaceFirst("^/+", "");
      return path.isBlank() ? "admin" : path;
    } catch (Exception e) {
      return "admin";
    }
  }

  private String quoteIdentifier(String type, String name) {
    String[] parts = name.split("\\.");
    for (String part : parts) {
      if (!Pattern.compile("^[A-Za-z0-9_]+$").matcher(part).matches()) {
        throw new IllegalArgumentException("表名格式不合法");
      }
    }
    String quote = "mysql".equals(type) ? "`" : "\"";
    StringBuilder builder = new StringBuilder();
    for (int i = 0; i < parts.length; i++) {
      if (i > 0) builder.append('.');
      builder.append(quote).append(parts[i]).append(quote);
    }
    return builder.toString();
  }

  private List<Map<String, Object>> inferMongoColumns(List<Document> docs) {
    Map<String, Set<String>> types = new LinkedHashMap<>();
    Map<String, Object> samples = new LinkedHashMap<>();
    for (Document document : docs) {
      document.forEach((key, value) -> {
        types.computeIfAbsent(key, ignored -> new LinkedHashSet<>()).add(value == null ? "null" : value.getClass().getSimpleName());
        samples.putIfAbsent(key, value);
      });
    }
    List<Map<String, Object>> columns = new ArrayList<>();
    types.forEach((name, typeSet) -> {
      Map<String, Object> column = new LinkedHashMap<>();
      column.put("name", name);
      column.put("type", String.join(" | ", typeSet));
      column.put("nullable", typeSet.contains("null"));
      column.put("defaultValue", null);
      column.put("isPrimary", "_id".equals(name));
      column.put("extra", "");
      column.put("comment", samples.get(name) == null ? "" : "示例：" + serialize(samples.get(name)));
      columns.add(column);
    });
    return columns;
  }

  private Map<String, Object> serializeDocument(Document document) {
    Map<String, Object> row = new LinkedHashMap<>();
    document.forEach((key, value) -> row.put(key, serialize(value)));
    return row;
  }

  private Object serialize(Object value) {
    if (value == null) return null;
    if (value instanceof Date date) return Instant.ofEpochMilli(date.getTime()).toString();
    if (value instanceof byte[] bytes) return Base64.getEncoder().encodeToString(bytes);
    if (value instanceof Document document) return serializeDocument(document);
    if (value instanceof org.bson.types.ObjectId objectId) return objectId.toHexString();
    return value;
  }

  private List<String> tokenizeRedis(String command) {
    List<String> tokens = new ArrayList<>();
    java.util.regex.Matcher matcher = Pattern.compile("\"[^\"]*\"|'[^']*'|\\S+").matcher(command == null ? "" : command);
    while (matcher.find()) {
      String token = matcher.group();
      tokens.add(token.replaceAll("^['\"]|['\"]$", ""));
    }
    return tokens;
  }

  /** 多行共用一个连接、一个事务：避免逐行建连的 N 倍开销；任一行失败整体回滚（upsert 幂等，可安全重试）。 */
  public int upsertRelationalBatch(Map<String, Object> instance, String table, List<String> matchColumns, List<Map<String, Object>> rows) {
    if (rows.isEmpty()) {
      return 0;
    }
    ensureTablesAllowed(instance, List.of(table));
    DataSource dataSource = sqlPool(instance);
    try (Connection connection = dataSource.getConnection()) {
      boolean previousAutoCommit = connection.getAutoCommit();
      connection.setAutoCommit(false);
      try {
        int written = 0;
        for (Map<String, Object> values : rows) {
          upsertOnConnection(connection, instance, table, matchColumns, values);
          written++;
        }
        connection.commit();
        return written;
      } catch (Exception exception) {
        connection.rollback();
        throw exception;
      } finally {
        connection.setAutoCommit(previousAutoCommit);
      }
    } catch (IllegalArgumentException exception) {
      throw exception;
    } catch (Exception exception) {
      throw new IllegalArgumentException(exception.getMessage() == null ? "写入失败" : exception.getMessage(), exception);
    }
  }

  @SuppressWarnings("unchecked")
  private String upsertOnConnection(Connection connection, Map<String, Object> instance, String table, List<String> matchColumns, Map<String, Object> values) throws Exception {
    String engine = String.valueOf(instance.get("type"));
    List<String> columns = new ArrayList<>(values.keySet());
    List<Boolean> matchNulls = new ArrayList<>();
    List<Object> matchValues = new ArrayList<>();
    for (String column : matchColumns) {
      Object value = jdbcValue(values.get(column));
      boolean isNull = value == null;
      matchNulls.add(isNull);
      if (!isNull) {
        matchValues.add(value);
      }
    }
    boolean exists;
    try (PreparedStatement statement = connection.prepareStatement(UpsertSql.exists(engine, table, matchColumns, matchNulls))) {
      statement.setQueryTimeout(timeoutSeconds);
      bind(statement, matchValues, engine);
      try (ResultSet resultSet = statement.executeQuery()) {
        exists = resultSet.next();
      }
    }
    if (exists) {
      List<Object> updateValues = new ArrayList<>();
      for (String column : columns) {
        updateValues.add(jdbcValue(values.get(column)));
      }
      updateValues.addAll(matchValues);
      try (PreparedStatement statement = connection.prepareStatement(UpsertSql.update(engine, table, columns, matchColumns, matchNulls))) {
        statement.setQueryTimeout(timeoutSeconds);
        bind(statement, updateValues, engine);
        statement.executeUpdate();
      }
    } else {
      List<Object> insertValues = new ArrayList<>();
      for (String column : columns) {
        insertValues.add(jdbcValue(values.get(column)));
      }
      try (PreparedStatement statement = connection.prepareStatement(UpsertSql.insert(engine, table, columns))) {
        statement.setQueryTimeout(timeoutSeconds);
        bind(statement, insertValues, engine);
        statement.executeUpdate();
      }
    }
    return exists ? "update" : "insert";
  }

  public String upsertMongo(Map<String, Object> instance, String collection, List<String> matchColumns, Map<String, Object> values) {
    ensureTablesAllowed(instance, List.of(collection));
    return withMongo(instance, database -> {
      Document filter = new Document();
      for (String column : matchColumns) {
        filter.append(column, mongoValue(values.get(column)));
      }
      Document set = new Document();
      values.forEach((key, value) -> set.append(key, mongoValue(value)));
      var result = database.getCollection(collection).updateOne(filter, new Document("$set", set), new UpdateOptions().upsert(true));
      return result.getUpsertedId() != null ? "insert" : "update";
    });
  }

  private void bind(PreparedStatement statement, List<Object> values, String engine) throws Exception {
    for (int i = 0; i < values.size(); i++) {
      Object value = values.get(i);
      if ("mysql".equals(engine) && value instanceof Number) {
        statement.setString(i + 1, value.toString());
      } else {
        statement.setObject(i + 1, value);
      }
    }
  }

  private Object jdbcValue(Object value) {
    if (value == null || value instanceof String || value instanceof Number || value instanceof Boolean) {
      return value;
    }
    return Jsons.write(value);
  }

  private Object mongoValue(Object value) {
    if (value instanceof Map<?, ?> map) {
      Document document = new Document();
      Jsons.map(map).forEach((key, item) -> document.append(key, mongoValue(item)));
      return document;
    }
    if (value instanceof List<?> list) {
      List<Object> copy = new ArrayList<>();
      for (Object item : list) {
        copy.add(mongoValue(item));
      }
      return copy;
    }
    return value;
  }

  @PreDestroy
  public void close() {
    sqlPools.values().forEach(HikariDataSource::close);
    mongoClients.values().forEach(MongoClient::close);
    redisClients.values().forEach(RedisClient::shutdown);
  }

  @FunctionalInterface
  private interface MongoAction<T> {
    T apply(MongoDatabase database) throws Exception;
  }

  @FunctionalInterface
  private interface RedisAction<T> {
    T apply(RedisCommands<String, String> commands) throws Exception;
  }
}
